/**
 * “Different values”: deterministic dimension variants of a library task.
 *
 * A variant is the same figure template, the same points, extras and question — only the
 * template's own numeric parameters change. Nothing here is random: candidate values come
 * from a fixed pool, tried in a fixed order, so pressing the button always cycles through
 * the same list and a test can rely on that order (see `docs/architecture.md`, "Public
 * task book and discussion" / task-book section).
 *
 * A candidate becomes a variant only if it clears every one of D-069's gates:
 *  - the template accepts the parameters and the scene resolves (no coincident points, no
 *    invalid coordinates — the same checks `loadLibraryTask` already makes);
 *  - the task's own method AND every method it advertises solve it without refusal, using
 *    the exact `SolveInput` assembly the corpus test in `src/tasks/library.test.ts` uses;
 *  - the resulting answer differs from the original's. A single shared parameter (a cube's
 *    or a regular tetrahedron's or octahedron's sole edge `a`) only rescales the figure, so
 *    every angle or dihedral task built on it is invariant to it and has no honest variant —
 *    that is not a bug in the generator, it is the geometry (see the exceptions listed in
 *    `src/tasks/taskVariants.test.ts`).
 *
 * Only `ParamDef.kind === 'expr'` parameters (a length: `a`, `b`, `c`, `h`, `r`) are varied.
 * A `'choice'` parameter (the polygon's side count, the coordinate origin) is not a
 * dimension and is left exactly as the task wrote it: changing it would change which
 * vertices exist, not "other numbers" for the same ones (D-004 — no second parameter is
 * introduced, and the shared scale `a`, when a task uses it, is never touched here — the
 * library always opens with `PLAIN_SCALE`, so this only ever varies plain coefficients).
 *
 * Solving every candidate with every method is fine on demand (a teacher looks at one task
 * at a time); it is never done for the whole library at start-up. Results are cached per
 * task id for the life of the page.
 */

import { resolveBodies } from '../model/bodies';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/scene';
import { getTemplate } from '../model/templates';
import { solve } from '../solve/solvers';
import { answerKey, getTaskSpec, slotIds, type SolutionMethod } from '../solve/types';
import { loadLibraryTask, type LibraryTask } from './library';

/**
 * Small positive integers and simple halves/thirds, in a fixed order. The same pool
 * serves every numeric parameter; which candidate a given attempt assigns to a given
 * parameter is offset by the parameter's position, so two parameters never move by the
 * same factor and a genuinely different shape — not just a bigger one — is tried early.
 */
const CANDIDATE_VALUES: readonly string[] = [
  '2', '3', '5', '6', '7', '8', '9', '10', '11',
  '3/2', '5/2', '7/2', '9/2', '11/2', '13/2',
  '4/3', '5/3', '7/3', '8/3', '10/3',
];

/** “Variant 2” … “Variant 5”: enough for a homework sheet without an unreadable menu. */
const MAX_VARIANTS = 4;

const cache = new Map<string, LibraryTask[]>();

/** The template's own length parameters, in the template's declared order. */
function lengthParamKeys(templateId: string): string[] {
  const template = getTemplate(templateId);
  if (!template) return [];
  return template.params.filter((param) => param.kind === 'expr').map((param) => param.key);
}

function candidateParams(base: Record<string, string>, keys: readonly string[], attempt: number): Record<string, string> {
  const params = { ...base };
  keys.forEach((key, index) => {
    params[key] = CANDIDATE_VALUES[(attempt + index) % CANDIDATE_VALUES.length];
  });
  return params;
}

/** A signature over only the varied keys, to skip an attempt that repeats the original. */
function paramSignature(params: Record<string, string>, keys: readonly string[]): string {
  return keys.map((key) => params[key] ?? '').join('|');
}

/**
 * Solves one task with one method through the same pipeline the app and the library
 * corpus test use: build the scene, resolve it, fill the slots, and hand the solver its
 * full input (faces, all points, round-body geometry, and the target for a body slot).
 */
function solveWithMethod(task: LibraryTask, method: SolutionMethod): { ok: true; answer: string } | { ok: false } {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) return { ok: false };

  const resolved = resolveScene(loaded.loaded.scene);
  if (resolved.errors.length > 0) return { ok: false };

  const geometry = computeFigure(loaded.loaded.scene, resolved);
  const points = toSolvePoints(geometry);
  const { slots, planes, missing } = slotsToPoints(loaded.loaded.slots, points);
  const bodyIds = new Set([...loaded.loaded.scene.bodies, ...loaded.loaded.scene.polyhedra].map((object) => object.id));
  if (missing.some((id) => !bodyIds.has(id))) return { ok: false };

  const spec = getTaskSpec(task.kind);
  const targets: Record<string, string> = {};
  for (const slot of spec.slots) {
    if (!slot.target) continue;
    const value = slotIds(loaded.loaded.slots[slot.key])[0];
    if (value) targets[task.kind] = value;
  }

  const result = solve(task.kind, {
    slots,
    planes,
    scene: loaded.loaded.scene,
    method,
    faces: geometry.faces.map((face) => face.positions),
    allPoints: points,
    targets,
    bodies: resolveBodies(loaded.loaded.scene, resolved).flatMap((body) => body.geometry
      ? [{ id: body.id, label: body.kind, geometry: body.geometry }]
      : []),
    polyhedra: polyhedronSolveInputs(loaded.loaded.scene, resolvePolyhedra(loaded.loaded.scene, resolved)),
  });
  return result.ok ? { ok: true, answer: answerKey(result.solution) } : { ok: false };
}

/**
 * The task's own method and every method it advertises all solve it, and none disagree
 * about whether it can be solved at all: returns the primary method's answer (the value a
 * variant candidate is compared against), or `null` if any method refuses.
 */
function solvedEverywhere(task: LibraryTask): string | null {
  const primary = task.method ?? 'coordinate';
  const advertised = task.methods && task.methods.length > 0 ? task.methods : [primary];
  const methods = new Set<SolutionMethod>([primary, ...advertised]);
  let primaryAnswer: string | null = null;
  for (const method of methods) {
    const outcome = solveWithMethod(task, method);
    if (!outcome.ok) return null;
    if (method === primary) primaryAnswer = outcome.answer;
  }
  return primaryAnswer;
}

/**
 * The deterministic list of accepted dimension variants for a library task, most
 * preferred first. Empty when the template has no length parameter, or when no honest
 * candidate both resolves and changes the answer (a single shared parameter that only
 * rescales the figure — see the module doc). Cached per task id.
 */
export function variantsOf(task: LibraryTask): LibraryTask[] {
  const cached = cache.get(task.id);
  if (cached) return cached;

  const keys = lengthParamKeys(task.template.id);
  const variants: LibraryTask[] = [];
  const finish = (): LibraryTask[] => {
    cache.set(task.id, variants);
    return variants;
  };
  if (keys.length === 0) return finish();

  const originalAnswer = solvedEverywhere(task);
  if (originalAnswer === null) return finish();

  const tried = new Set<string>([paramSignature(task.template.params, keys)]);
  for (let attempt = 0; attempt < CANDIDATE_VALUES.length && variants.length < MAX_VARIANTS; attempt += 1) {
    const params = candidateParams(task.template.params, keys, attempt);
    const signature = paramSignature(params, keys);
    if (tried.has(signature)) continue;
    tried.add(signature);

    const candidate: LibraryTask = { ...task, template: { id: task.template.id, params } };
    // Every method prints the same answer key, so the coordinate one — the cheapest, where the
    // school arguments search — rejects an unchanged answer (a cube's `a` under a ratio) before
    // the others run. Selecting such a task in the task book computes this list at once.
    if (candidate.methods?.includes('coordinate') && task.method !== 'coordinate') {
      const quick = solveWithMethod(candidate, 'coordinate');
      if (!quick.ok || quick.answer === originalAnswer) continue;
    }
    const answer = solvedEverywhere(candidate);
    if (answer === null || answer === originalAnswer) continue;
    variants.push(candidate);
  }
  return finish();
}
