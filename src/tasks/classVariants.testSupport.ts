import { afterEach, expect } from 'vitest';
import { forced } from './classVariants.forced.testSupport';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { setAppLocale } from '../i18n/locale';

import { slotsToPoints } from '../model/figure';

import { activeParams, getTemplate } from '../model/templates';

import { solve } from '../solve/solvers';
import { type SolutionMethod, type TaskKind } from '../solve/types';
import {
  classVariantsEligibility,
  generateClassVariants as generateVariants,
  nextClassVariants as nextVariants,
  type ClassVariantsRefusal,
  type ClassVariantsTask,
} from './classVariants';
import { retiredLibraryMethod } from './libraryCorpus.testSupport';
import { type LibraryTask } from './library';
import { assembleSolveInput, solveParts } from './taskSolveInput';

// A timed-out test must not leave an asynchronous search consuming the next test's worker.
let testSearch = new AbortController();
export function generateClassVariants(...[task, options]: Parameters<typeof generateVariants>) {
  return generateVariants(
    { ...task, legacyVariants: true },
    {
      ...options,
      signal: options.signal ? AbortSignal.any([options.signal, testSearch.signal]) : testSearch.signal,
    },
  );
}
export function nextClassVariants(...[task, options]: Parameters<typeof nextVariants>) {
  return nextVariants(
    { ...task, legacyVariants: true },
    {
      ...options,
      signal: options.signal ? AbortSignal.any([options.signal, testSearch.signal]) : testSearch.signal,
    },
  );
}

afterEach(() => {
  testSearch.abort();
  testSearch = new AbortController();
  setAppLocale('ru');
  forced.failBuild = null;
  forced.refuse = null;
});

/** Existing automatic-series mechanics stay explicitly covered as the legacy stored-set policy. */
export function authoredBoardTask(task: LibraryTask): AppState & { legacyVariants: true } {
  return { ...reducer(createInitialState(), { type: 'load-library-task', task }), legacyVariants: true };
}

/** Generator mechanics use an explicitly selected active coordinate argument for retired openers. */
export function variantFixture(task: LibraryTask): AppState {
  const state = authoredBoardTask(task);
  return retiredLibraryMethod(task, state.solutionMethod) ? reducer(state, { type: 'set-solution-method', method: 'coordinate' }) : state;
}

/** Determinism of generation is independent of the proof strategy's search cost. */
export function coordinateFixture(task: LibraryTask): AppState {
  return reducer(authoredBoardTask(task), { type: 'set-solution-method', method: 'coordinate' });
}

export function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

/**
 * Solves a task with one method from its scene and fields alone, without `classVariants.ts` —
 * this test must catch a generator that only *thinks* a candidate solves.
 */
export function solveAnswer(
  task: ClassVariantsTask,
  method: SolutionMethod,
):
  | { ok: true; answerTex: string; answerText?: string; steps: number; stepLines: { id: string; lines: string[] }[] }
  | { ok: false; error: string } {
  const parts = solveParts(task.scene);
  if (parts.resolved.errors.length > 0) return { ok: false, error: parts.resolved.errors[0].message };
  const input = assembleSolveInput(task, { parts });
  const objectIds = new Set([...task.scene.bodies, ...task.scene.polyhedra].map((object) => object.id));
  const badMissing = slotsToPoints(task.slots, parts.points).missing.filter((id) => !objectIds.has(id));
  if (badMissing.length > 0) return { ok: false, error: `missing ${badMissing.join(', ')}` };
  const result = solve(task.taskKind, { ...input, method });
  return result.ok
    ? {
        ok: true,
        answerTex: result.solution.answerTex,
        ...(result.solution.answerText !== undefined ? { answerText: result.solution.answerText } : {}),
        steps: result.solution.steps.length,
        stepLines: result.solution.steps.map((step) => ({ id: step.id, lines: step.lines })),
      }
    : { ok: false, error: result.error };
}

interface Expected {
  code: ClassVariantsRefusal;
  reason: string;
  minimumRetained?: number;
}

function refuse(code: ClassVariantsRefusal, reason: string, ids: readonly string[], minimumRetained?: number): [string, Expected][] {
  return ids.map((id) => [id, { code, reason, ...(minimumRetained !== undefined ? { minimumRetained } : {}) }]);
}

/**
 * Every library task the generator does not give four variants, with the code it is refused by and why that is
 * the geometry or the rule and not a gap. The corpus loop below fails if any other task is refused, or if one of
 * these unexpectedly produces a complete set.
 */
export const REFUSED_BY_ID: Record<string, Expected> = Object.fromEntries([
  // A cube, a regular tetrahedron and a regular octahedron each have exactly one length — their own edge. Changing it
  // only rescales the figure, and an angle or a dihedral angle is invariant to a uniform scale.
  ...refuse('scale-only', 'the only length of the figure is its edge; a uniform rescale cannot change an angle', [
    'cube-diagonals-perpendicular',
    'cube-face-diagonals',
    'cube-midpoint-angle',
    'cube-line-plane',
    'cube-planes-angle',
    'cube-dihedral-abc1',
    'tetrahedron-dihedral',
    'school-tetrahedron-opposite-edge-angle',
    'school-tetrahedron-face-median',
    'school-octahedron-obtuse-dihedral',
  ]),
  // A ratio of two lengths is invariant to a uniform scale, and these figures have only one length.
  ...refuse('scale-only', 'the only length of the figure is its edge; a uniform rescale cannot change a ratio of lengths', [
    'supplement1-tetrahedron-midline',
    'supplement1-tetrahedron-centroids',
    'supplement1-cube-diagonals-ratio',
    'supplement1-tetrahedron-pq-parallel-cm',
    'supplement1-tetrahedron-pq-parallel-ck',
    'supplement1-tetrahedron-heights-meet',
  ]),
  // The name of a section or of a polyhedron on chosen points is a property of shape, and these figures have one length.
  ...refuse(
    'scale-only',
    'the only length of the figure is its edge; a uniform rescale cannot change the kind of a section or of a polyhedron',
    [
      'supplement1-cube-kind-a1bc1',
      'supplement1-cube-kind-abc1',
      'supplement1-cube-kind-klm',
      'supplement1-cube-kind-bdm',
      'supplement1-cube-kind-klc1',
      'supplement1-cube-kind-kl-parallel-bd1',
      'supplement1-cube-kind-parallel-d1cek',
      'supplement1-cube-polyhedron-kind-face-centres',
      'supplement1-tetrahedron-polyhedron-kind-edge-midpoints',
      'supplement1-cube-polyhedron-kind-diagonal-tetrahedron',
    ],
  ),
  // Solids with more lengths whose answer is decided by symmetry, parallelism or a theorem for every one of them.
  // Two lengths that were written with the same number may part, and the pyramids and the prism below are still decided by symmetry or parallelism.
  ...refuse(
    'answer-independent',
    'the section is symmetric about the plane through the apex and the midpoints of AB and CD for every side and height, so it stays an isosceles trapezoid',
    ['supplement1-pyramid-kind-abk'],
  ),
  ...refuse(
    'answer-independent',
    'the parallel sides come from the parallelism conditions and the legs differ for every side and height, so the kind stays a trapezoid',
    ['supplement1-pyramid-kind-kl-parallel-sc'],
  ),
  ...refuse('answer-independent', 'the section is similar to the face SAB, which is isosceles for every side and height', [
    'supplement1-pyramid-kind-parallel-sab',
  ]),
  ...refuse(
    'answer-independent',
    'the prism on the midpoints of the sides of both bases stays a regular triangular prism for every side and height',
    ['supplement1-prism-polyhedron-kind-midpoints'],
  ),
  ...refuse('answer-independent', 'both lines lie in the hexagonal base; the angle depends on neither the side nor the height', [
    'prism6-diagonals',
  ]),
  ...refuse('answer-independent', 'the three-perpendiculars theorem fixes this angle at 90° for every side and height', [
    'school-prism6-three-perpendiculars',
  ]),
  ...refuse(
    'answer-independent',
    'the base of a regular pyramid is a square and its height stands over the centre: the claim holds for every side and height',
    [
      'school-pyramid4-diagonals-perpendicular',
      'school-pyramid4-diagonal-plane-perpendicular',
      'school-pyramid4-axial-plane-perpendicular',
    ],
  ),
  ...refuse('scale-only', 'the only length of the figure is its edge; a uniform rescale cannot change a ratio of volumes', [
    'school-cube-corner-volume-ratio',
  ]),
  ...refuse('answer-independent', 'the section stays a rectangle for every edges; only one special ratio of them makes it a square', [
    'supplement1-box-kind-a1d1k',
    'supplement1-prism-kind-parallel-bcc1',
  ]),
  ...refuse('answer-independent', 'the kind of the polyhedron on chosen points is the same for every edges of the box', [
    'supplement1-box-polyhedron-kind-face-centres',
    'supplement1-box-polyhedron-kind-pyramid-c1',
    'supplement1-box-polyhedron-kind-triangular-prism',
  ]),
  // The figure is given by vertex coordinates: there is no template length to vary.
  ...refuse('no-template', 'the figure is given by vertex coordinates', ['supplement1-pentagonal-pyramid-sac']),
  // The shape of the answer: a variant must have the original's, and for these tasks the original is a special proportion
  // (a table angle, a Pythagorean slant height, a whole multiple of π, a rational cosine) that few other lengths reproduce
  // within one more digit.
  ...refuse(
    'too-few',
    'a rational tangent and the original rational cosine require both box diagonals to be whole; the profile permits only one new angle',
    ['school-box-diagonal-base'],
    1,
  ),
  ...refuse(
    'too-few',
    'a rational cosine requires a Pythagorean height and half-side; the profile permits only the original tangent 4/3 and the new tangent 3/4',
    ['school-pyramid4-base-dihedral'],
    1,
  ),
  ...refuse('too-few', 'the answer is a table angle (60°) for the original proportions only; the others give arctg(…)', [
    'pyramid-lateral-edge-angle',
  ]),
  ...refuse('too-few', 'the answer is a table angle (60°) for the original proportions only; the others give arccos(…)', [
    'pyramid-dihedral-base',
  ]),
]);

/**
 * Tasks that have variants, but fewer than the four a sweep over the task book asks for: the search ends with the
 * equally hard ones it has (two or three), which the dialog reports as «found K of N».
 */
export const FEWER_THAN_FOUR: Record<string, string> = Object.fromEntries([
  ...['school-box-distance-intercepts'].map((id) => [
    id,
    'the rationalized distance and squared face area exceed the original intermediate digit limits for most proportions; the bounded second sweep retains three checked answers',
  ]),
  ...['school-prism6-triangle-altitude'].map((id) => [
    id,
    'the original lateral diagonal is whole; the profile permits only the original 3-4-5 pair and the three new pairs 6-8-10, 5-12-13 and 9-12-15',
  ]),
  ...['school-pyramid4-centre-face-distance'].map((id) => [
    id,
    'a rational altitude requires a Pythagorean height and half-side; other proportions add a proof paragraph or exceed the intermediate digit limit',
  ]),
  ...['school-pyramid6-parallel-section'].map((id) => [
    id,
    'the section area and intermediate vector lengths must keep the original digit limits; only three distinct areas survive the profile and arithmetic gates',
  ]),
  ...['supplement1-cube-km'].map((id) => [
    id,
    'only edges 2 and 4 retain the original three proof paragraphs; every other candidate edge in 2..30 needs four or five paragraphs',
  ]),
  ...['sphere-volume'].map((id) => [
    id,
    'a whole multiple of π only when the radius is a multiple of 3, and the cube of the radius outgrows the digit limit after 9',
  ]),
  ...['cone-surface-area'].map((id) => [
    id,
    'the surface is a whole multiple of π only for a Pythagorean slant height, which few radii and heights give',
  ]),
  ...['school-octahedron-volume'].map((id) => [
    id,
    'a bare root times a whole number only when the edge is a multiple of 3, and the cube of the edge outgrows the digit limit after 6',
  ]),
  ...['school-prism3-skew-diagonals-angle'].map((id) => [
    id,
    'the face diagonals are whole only for a Pythagorean pair of the side and the height',
  ]),
  ...['school-prism3-triangle-two-top-vertices'].map((id) => [
    id,
    'the lateral diagonals AB₁ and AC₁ are printed as whole numbers, which they are only for a Pythagorean pair of the side and the height',
  ]),
  ...['school-prism3-diagonal-base-edge', 'school-prism3-face-diagonal-inclination'].map((id) => [
    id,
    'the cosine is rational (or a table angle) only for special proportions',
  ]),
]);

/**
 * Kinds whose answer is unchanged by every affine map of the figure — all that a template's lengths do to it and to the
 * points built on it by midpoints, ratios and intersections: parallelism, intersection and the ratio in which a point divides
 * a segment are affine notions. A task of such a kind is refused before anything is solved.
 */
export const REFUSED_BY_KIND: Partial<Record<TaskKind, string>> = {
  'segment-plane-ratio':
    'the ratio in which a plane divides a segment is invariant under every affine map, and a length parameter acts on the figure as one',
  'lines-position': 'the mutual position of two lines and their common point are affine notions; no length parameter changes them',
  'prove-lines-parallel': 'parallelism is an affine notion; no length parameter turns a true claim into another one',
  'prove-line-plane-parallel': 'parallelism of a line and a plane is an affine notion; no length parameter changes it',
  'prove-planes-parallel': 'parallelism of planes is an affine notion; no length parameter changes it',
  'prove-lines-skew': 'skewness of two lines is an affine notion; no length parameter changes it',
  'prove-segments-concurrent': 'concurrency and the ratios in which segments divide are affine notions; no length parameter changes them',
  'construct-parallel-sections':
    'the pair of sections is named by their corners, and a length parameter is an affine map of the figure: which sections exist does not change',
  'construct-parallel-line':
    'the answer names the segment cut from the figure and where its ends stand; a length parameter is an affine map, which keeps parallelism, edges and faces',
  'construct-projection':
    'the answer names the image and the face it stands in; a length parameter is an affine map, which keeps parallelism and incidence',
  'construct-section':
    'the answer names the polygon built, and a length parameter is an affine map of the figure: the number of its corners does not change',
};

/** A small deterministic sample the sweeps over the task book can afford. */
export const SAMPLE_COUNT = 4;

/** The code a task is refused by, from the cheap checks and then from the search; `null` for a task that has variants. */
export async function refusalOf(state: AppState, count = SAMPLE_COUNT): Promise<ClassVariantsRefusal | null> {
  const eligibility = classVariantsEligibility(state);
  if (!eligibility.ok) return eligibility.code;
  const result = await generateClassVariants(state, { count });
  if (result.ok) return null;
  if (result.code === 'aborted') throw new Error('not aborted');
  return result.code;
}

/** Equal lengths stay equal, different ones keep their order, every ratio is within a factor of two, whole numbers stay whole. */
export function expectProfileKept(task: LibraryTask, params: Record<string, string>): void {
  const keys = activeParams(getTemplate(task.template.id)!, task.template.params)
    .filter((param) => param.kind === 'expr')
    .map((param) => param.key);
  const value = (raw: string): number => (raw.includes('/') ? Number(raw.split('/')[0]) / Number(raw.split('/')[1]) : Number(raw));
  for (const key of keys) {
    const original = task.template.params[key];
    if (Number.isInteger(value(original))) expect(Number.isInteger(value(params[key])), `${key} stays whole`).toBe(true);
  }
  for (let i = 0; i < keys.length; i += 1) {
    for (let j = i + 1; j < keys.length; j += 1) {
      const oa = value(task.template.params[keys[i]]);
      const ob = value(task.template.params[keys[j]]);
      const va = value(params[keys[i]]);
      const vb = value(params[keys[j]]);
      if (![oa, ob, va, vb].every(Number.isFinite)) continue;
      // Two lengths that were equal are a coincidence of the numbers: only a real order is kept.
      if (oa !== ob) expect(Math.sign(oa - ob), `${keys[i]} against ${keys[j]}: order`).toBe(Math.sign(va - vb));
      const shift = va / vb / (oa / ob);
      expect(shift).toBeGreaterThanOrEqual(0.5 - 1e-9);
      expect(shift).toBeLessThanOrEqual(2 + 1e-9);
    }
  }
}

/** No two lengths of a variant are further apart than 6, unless that pair already was in the original. */
export function expectAspectCapped(task: LibraryTask, params: Record<string, string>): void {
  const keys = activeParams(getTemplate(task.template.id)!, task.template.params)
    .filter((param) => param.kind === 'expr')
    .map((param) => param.key);
  const value = (raw: string): number => (raw.includes('/') ? Number(raw.split('/')[0]) / Number(raw.split('/')[1]) : Number(raw));
  const spread = (a: number, b: number) => Math.max(a / b, b / a);
  for (let i = 0; i < keys.length; i += 1) {
    for (let j = i + 1; j < keys.length; j += 1) {
      const original = spread(value(task.template.params[keys[i]]), value(task.template.params[keys[j]]));
      const candidate = spread(value(params[keys[i]]), value(params[keys[j]]));
      if (![original, candidate].every(Number.isFinite)) continue;
      expect(candidate, `${keys[i]} against ${keys[j]}`).toBeLessThanOrEqual(Math.max(6, original) + 1e-9);
    }
  }
}

/**
 * The text after the last equals sign outside braces of a one-row formula line, without spacing: the value the line
 * arrives at. Written apart from the engine's grammar on purpose.
 */
function lineValue(line: string): string | undefined {
  if (/\\begin|\\\\/.test(line)) return undefined;
  let depth = 0;
  let at = -1;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '{') depth += 1;
    else if (line[index] === '}') depth -= 1;
    else if (line[index] === '=' && depth === 0) at = index;
  }
  return at < 0 ? undefined : line.slice(at + 1).replace(/\\left|\\right|\s/g, '');
}

/**
 * Where a line of the original solution arrives at a whole number, the same line of the variant does not arrive at a
 * root or a multiple of π: `AC₁ = 13` may become a fraction, but not `5√5`. Returns how many lines were checked.
 */
export function expectWholeValuesStayRational(
  original: { id: string; lines: string[] }[],
  variant: { id: string; lines: string[] }[],
  where: string,
): number {
  let checked = 0;
  for (const step of original) {
    const other = variant.find((candidate) => candidate.id === step.id);
    if (!other || other.lines.length !== step.lines.length) continue;
    step.lines.forEach((line, index) => {
      const before = lineValue(line);
      const after = lineValue(other.lines[index]);
      if (before === undefined || after === undefined || !/^-?\d+$/.test(before)) return;
      checked += 1;
      expect(after, `${where}: ${step.id} line ${index}: «${line}» against «${other.lines[index]}»`).not.toMatch(/\\sqrt|\\pi/);
    });
  }
  return checked;
}

/** A box 3 × 4 × `c` (6 unless told) and the length of its space diagonal, built from the board's own actions. */
export function ownTask(c = '6'): AppState & { legacyVariants: true } {
  let state = run(
    createInitialState(),
    { type: 'set-template', id: 'box' },
    { type: 'set-template-param', key: 'a', value: '3' },
    { type: 'set-template-param', key: 'b', value: '4' },
    { type: 'set-template-param', key: 'c', value: c },
    { type: 'set-task-kind', kind: 'segment-length' },
  );
  const named = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
  state = run(
    state,
    { type: 'slot-add-point', key: 'segment', id: named('A') },
    { type: 'slot-add-point', key: 'segment', id: named('C1') },
  );
  return { ...state, legacyVariants: true };
}
