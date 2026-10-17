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
import { solve } from '../solve/solvers';
import type { Solution, SolutionMethod, SolveInput } from '../solve/types';
import { appLocale } from '../i18n/locale';
import { LIBRARY, loadLibraryTask, type LibraryTask } from './library';
import { BOOK } from './libraryTier.testSupport';
import { assembleSolveInput, solveParts } from './taskSolveInput';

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

const solved = new Map<string, LibraryCase[]>();

/**
 * Every library entry solved by every method it advertises; a refusal is a broken fixture.
 *
 * Solving the book is the cost of every file that sweeps it, and the unit suite lets a worker
 * keep its modules between files, so the result is kept per language and handed out again; a
 * test reads it and does not change it. The fast tier takes a sample of the book (`BOOK`); a
 * test that needs particular entries names them in `only` and gets those, in either tier.
 */
export function librarySolutions(only?: ReadonlySet<string>): LibraryCase[] {
  const key = appLocale();
  const known = only ? undefined : solved.get(key);
  if (known) return known;
  const cases = (only ? LIBRARY.filter((task) => only.has(task.id)) : BOOK).flatMap((task) => {
    const prepared = libraryInput(task);
    return (task.methods ?? ['coordinate' as const]).map((method) => {
      const outcome = solve(task.kind, { ...prepared.input, method });
      if (!outcome.ok) throw new Error(`${task.id} / ${method}: ${outcome.error}`);
      return { task, method, ...prepared, solution: outcome.solution };
    });
  });
  if (!only) solved.set(key, cases);
  return cases;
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
