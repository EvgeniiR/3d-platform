/**
 * The task library as the tests sweep it: every entry, every method it advertises, solved
 * from the same input the workspace builds, with the figure ready for the flat drawings.
 *
 * Test support only. A sweep over the whole corpus is how the checks of a solution's
 * drawing avoid confirming the one example their author happened to pick.
 */
import type { ProjectionInput } from '../geometry/project';
import type { Vec } from '../geometry/vec';
import { radToNumber } from '../math/rad';
import { vApprox, type V3 } from '../math/vec3';
import { solidOfBody } from '../model/bodies';
import { faceBoundaryEdges, type FigureGeometry } from '../model/figure';
import { collectCorpus, type CorpusSnapshot } from '../solve/bench/corpus';
import refusalsJson from '../solve/bench/bench-refusals.json' with { type: 'json' };
import { parseRefusals } from '../solve/bench/refusals';
import { solve } from '../solve/solvers';
import type { Solution, SolutionMethod, SolveInput, SolveOutcome } from '../solve/types';
import { appLocale } from '../i18n/locale';
import { LIBRARY, loadLibraryTask, type LibraryTask } from './library';
import { assembleSolveInput, solveParts } from './taskSolveInput';
import { DEEP } from '../test/deep.testSupport';

export interface LibraryCase {
  task: LibraryTask;
  method: SolutionMethod;
  input: SolveInput;
  geometry: FigureGeometry;
  /** The figure's faces in the exact coordinates the solver was given. */
  faces: V3[][];
  /** The figure as the orthographic drawing takes it. */
  drawing: ProjectionInput;
  solution: Solution;
}

type Prepared = Omit<LibraryCase, 'method' | 'solution' | 'task'>;
const prepared = new WeakMap<LibraryTask, Map<string, Prepared>>();

/**
 * The solver input and the drawing input of one library entry, built once per entry and language.
 *
 * The solver keeps what it solved with the input it was asked about (`solveMemo.ts`), so a file that
 * asks for the same entry again, or another file of the same worker, finds the solutions already
 * there. That holds only while the input is the same object, which is why this hands it out again;
 * a test reads it and copies it to choose a method (`{ ...input, method }`) and does not change it.
 * An entry changed by a test (`{ ...task, slots }`) is another object and is built afresh.
 */
export function libraryInput(task: LibraryTask): Prepared {
  const key = appLocale();
  const known = prepared.get(task)?.get(key);
  if (known) return known;
  const built = buildLibraryInput(task);
  prepared.set(task, (prepared.get(task) ?? new Map()).set(key, built));
  return built;
}

function buildLibraryInput(task: LibraryTask): Prepared {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(`${task.id}: ${loaded.error}`);
  const { scene } = loaded.loaded;
  const parts = solveParts(scene);
  const { geometry } = parts;
  const input = assembleSolveInput(
    {
      scene,
      taskKind: task.kind,
      slots: loaded.loaded.slots,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    },
    { parts },
  );
  const at = new Map(geometry.points.map((point) => [point.id, vApprox(point.position) as Vec]));
  const drawing: ProjectionInput = {
    points: geometry.points.map((point) => ({ id: point.id, name: point.name, role: point.role, xyz: at.get(point.id)! })),
    segments: faceBoundaryEdges(geometry.faces).map(([a, b]) => ({
      id: `topology-${a}|${b}`,
      aId: a,
      bId: b,
      kind: 'edge' as const,
      a: at.get(a)!,
      b: at.get(b)!,
    })),
    faces: geometry.faces.map((face) => ({ ids: [...face.ids], corners: face.positions.map((position) => vApprox(position) as Vec) })),
    circles: [],
    sections: [],
    bodies: parts.bodies.flatMap((body) =>
      body.geometry ? [{ id: body.id, solid: solidOfBody(body.geometry, radToNumber(body.geometry.radiusSq)) }] : [],
    ),
  };
  return { geometry, faces: input.faces!, drawing, input };
}

/**
 * One solve of a library entry by one method, as the workspace asks for it: the entry's own input
 * (`libraryInput`, so its chapter is the entry's) with the method, and the few fields a test may
 * vary (`chapter`, `scale`, `route`). The solver keeps the answer with that input, the method, the
 * route, the chapter, the scale kind and the interface language (`solveMemo.ts`), so every file of a
 * worker that asks for the same solve gets the one already made; a test reads the outcome and does
 * not change it. A test that needs another input (an edited statement, a transformed scene,
 * another figure) builds its own and solves it without this.
 */
export function librarySolve(
  task: LibraryTask,
  method: SolutionMethod,
  vary: Partial<Pick<SolveInput, 'chapter' | 'scale' | 'route'>> = {},
): SolveOutcome {
  return solve(task.kind, { ...libraryInput(task).input, ...vary, method });
}

/**
 * The benchmark corpus (`collectCorpus`, all four methods) of library entries, built on the shared
 * `libraryInput` of each entry instead of an input of its own, so the solves it makes are the ones
 * the other sweeps of the worker made or will ask for.
 */
export function collectLibraryCorpus(tasks: readonly LibraryTask[] = LIBRARY): CorpusSnapshot {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return collectCorpus(tasks, {
    input: ({ statement }) => {
      const generator = statement?.mode === 'scene' ? statement.generator : undefined;
      const task = generator?.kind === 'library' ? byId.get(generator.taskId) : undefined;
      return task ? libraryInput(task).input : null;
    },
  });
}

const solved = new Map<string, LibraryCase[]>();
const retiredMethods = new Map(
  parseRefusals(refusalsJson)
    .filter((entry) => entry.tag === 'engine-retired')
    .map((entry) => [`${entry.task}/${entry.method}`, entry.reason]),
);

/** A named support loss, not permission to skip an unexpected refusal. */
export function retiredLibraryMethod(task: Pick<LibraryTask, 'id'>, method: SolutionMethod): string | undefined {
  return retiredMethods.get(`${task.id}/${method}`);
}

/** Supported methods of a source entry; varied clones retain their base pair's explicit retirement boundary. */
export function supportedLibraryMethods(task: LibraryTask): SolutionMethod[] {
  const base = LIBRARY.find((entry) => entry.id === task.id);
  if (!base) throw new Error(`Unknown library source: ${task.id}`);
  return (task.methods ?? ['coordinate']).filter((method) => {
    if (!retiredLibraryMethod(base, method)) return true;
    const outcome = solve(base.kind, { ...libraryInput(base).input, method });
    if (outcome.ok) throw new Error(`${base.id} / ${method}: remove the obsolete retirement declaration`);
    if (!outcome.error.trim()) throw new Error(`${base.id} / ${method}: refusal needs an explanation`);
    return false;
  });
}

/**
 * Every supported advertised pair; only explicitly recorded engine-retirement refusals are omitted.
 *
 * Solving the book is the cost of every file that sweeps it, and the test projects let a worker
 * keep its modules between files, so the result is kept per language and handed out again; a
 * test reads it and does not change it. A test that needs particular entries names them in `only`.
 */
export function librarySolutions(only?: ReadonlySet<string>): LibraryCase[] {
  const key = appLocale();
  const known = only ? undefined : solved.get(key);
  if (known) return known;
  const cases = (only ? LIBRARY.filter((task) => only.has(task.id)) : LIBRARY).flatMap((task) =>
    (task.methods ?? ['coordinate' as const]).flatMap((method) => solvedCase(task, method)),
  );
  if (!only) solved.set(key, cases);
  return cases;
}

/** The solved case of one advertised pair; a recorded engine retirement yields none, an unexpected refusal throws. */
function solvedCase(task: LibraryTask, method: SolutionMethod): LibraryCase[] {
  const prepared = libraryInput(task);
  const outcome = solve(task.kind, { ...prepared.input, method });
  if (retiredLibraryMethod(task, method)) {
    if (outcome.ok) throw new Error(`${task.id} / ${method}: remove the obsolete retirement declaration`);
    if (!outcome.error.trim()) throw new Error(`${task.id} / ${method}: refusal needs an explanation`);
    return [];
  }
  if (!outcome.ok) throw new Error(`${task.id} / ${method}: ${outcome.error}`);
  return [{ task, method, ...prepared, solution: outcome.solution }];
}

/**
 * The advertised pairs a default-tier sweep of the book solves; `DEEP=1` keeps every pair.
 *
 * The book holds a few hundred pairs and the search ones cost seconds each, so a sweep of the whole book is
 * minutes. Every cell (task kind, method, body of the figure) keeps its first and its last entry in book order:
 * all kinds, methods and bodies stay represented, and only the entries between them are left to the deep tier.
 * `keep` names the entries a test addresses by id; they are always included.
 */
export function sampledLibraryPairs(keep: Iterable<string> = []): { task: LibraryTask; method: SolutionMethod }[] {
  const named = new Set(keep);
  const cells = new Map<string, { task: LibraryTask; method: SolutionMethod }[]>();
  for (const task of LIBRARY)
    for (const method of task.methods ?? ['coordinate' as const]) {
      const cell = `${task.kind}/${method}/${task.template.id}`;
      cells.set(cell, [...(cells.get(cell) ?? []), { task, method }]);
    }
  return [...cells.values()].flatMap((pairs) =>
    pairs.filter(({ task }, at) => DEEP || at === 0 || at === pairs.length - 1 || named.has(task.id)),
  );
}

/** `librarySolutions` over `sampledLibraryPairs`: the solutions a default-tier sweep of the book reads. */
export function sampledLibrarySolutions(keep: Iterable<string> = []): LibraryCase[] {
  return sampledLibraryPairs(keep).flatMap(({ task, method }) => solvedCase(task, method));
}

/** An angle is the same written from either arm: `\\angle ABC` and `\\angle CBA` are one claim, and the methods differ in which they print. */
export function armsAlike(tex: string): string {
  // A rectangle has four right angles: each method names the one its argument proves.
  const right = tex.replace(/\\angle (?:[A-Z](?:_\{\d+\})?){3}=90\^\\circ/g, '\\angle RIGHT=90^\\circ');
  return right.replace(/\\angle ((?:[A-Z](?:_\{\d+\})?){3})/g, (_whole, points: string) => {
    const [first, vertex, last] = points.match(/[A-Z](?:_\{\d+\})?/g)!;
    return `\\angle ${[first, last].sort().join('')}|${vertex}`;
  });
}
