import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { radToPlain } from '../math/format';
import { resolveBodies } from '../model/bodies';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/scene';
import { activeParams, getTemplate } from '../model/templates';
import type { SceneBody } from '../model/types';
import { answerShape } from '../solve/answerShape';
import { solve, type SolveInput } from '../solve/solvers';
import { answerKey, getTaskSpec, slotIds, type SolutionMethod, type TaskKind } from '../solve/types';
import {
  checkTeacherVariant,
  classVariantCheckText,
  classVariantFromParams,
  classVariantsBasis,
  classVariantsEligibility,
  classVariantsLengths,
  classVariantsRefusalText,
  generateClassVariants,
  looseAnswerText,
  MIN_VARIANTS,
  STRICT_ONLY_FROM,
  nextClassVariants,
  solveVariant,
  teacherVariantWarningParts,
  teacherVariantWarningText,
  variantGivens,
  variantStatementText,
  variantsCountText,
  variantsFewReasonText,
  type ClassVariantCheckCode,
  type ClassVariantsProgress,
  type ClassVariantsRefusal,
  type ClassVariantsTask,
  type TeacherVariantWarning,
} from './classVariants';
import { LIBRARY, type LibraryTask } from './library';
import { givenPlanes } from './libraryCorpus.testSupport';
import { statementText } from './statement';

/**
 * Two ways to make the engine meet a task that does not build or a method that refuses, which no sweep of
 * ordinary lengths of the book's figures reaches: the real module with a switch in front of it.
 */
const forced = vi.hoisted(() => ({
  failBuild: null as null | ((params: Record<string, string>) => boolean),
  refuse: null as null | ((input: SolveInput) => boolean),
}));
vi.mock('../model/scene', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../model/scene')>();
  return {
    ...actual,
    rebuildFromTemplate: (...args: Parameters<typeof actual.rebuildFromTemplate>) => (forced.failBuild?.(args[2])
      ? { ok: false as const, error: 'forced' }
      : actual.rebuildFromTemplate(...args)),
  };
});
vi.mock('../solve/solvers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../solve/solvers')>();
  return {
    ...actual,
    solve: (...args: Parameters<typeof actual.solve>) => (forced.refuse?.(args[1])
      ? { ok: false as const, error: 'forced' }
      : actual.solve(...args)),
  };
});

afterEach(() => {
  setAppLocale('ru');
  forced.failBuild = null;
  forced.refuse = null;
});

/** The task as the board holds it after the teacher opens it from the task book. */
function boardTask(task: LibraryTask): AppState {
  return reducer(createInitialState(), { type: 'load-library-task', task });
}

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

/**
 * Solves a task with one method from its scene and fields alone, independently of `classVariants.ts`
 * and of `taskSolveInput.ts` — this test must catch a generator that only *thinks* a candidate solves.
 */
function solveAnswer(task: ClassVariantsTask, method: SolutionMethod): { ok: true; answerTex: string; answerText?: string; steps: number; stepLines: { id: string; lines: string[] }[] } | { ok: false; error: string } {
  const resolved = resolveScene(task.scene);
  if (resolved.errors.length > 0) return { ok: false, error: resolved.errors[0].message };
  const geometry = computeFigure(task.scene, resolved);
  const points = toSolvePoints(geometry);
  const { slots, planes, missing } = slotsToPoints(task.slots, points);
  const objectIds = new Set([...task.scene.bodies, ...task.scene.polyhedra].map((object) => object.id));
  const badMissing = missing.filter((id) => !objectIds.has(id));
  if (badMissing.length > 0) return { ok: false, error: `missing ${badMissing.join(', ')}` };

  const targets: Record<string, string> = {};
  for (const slot of getTaskSpec(task.taskKind).slots) {
    const value = slot.target ? slotIds(task.slots[slot.key])[0] : undefined;
    if (value) targets[task.taskKind] = value;
  }
  const result = solve(task.taskKind, {
    slots,
    planes: givenPlanes(planes),
    scene: task.scene,
    method,
    faces: geometry.faces.map((face) => face.positions),
    allPoints: points,
    targets,
    bodies: resolveBodies(task.scene, resolved).flatMap((body) => body.geometry
      ? [{ id: body.id, label: body.kind, geometry: body.geometry }]
      : []),
    polyhedra: polyhedronSolveInputs(task.scene, resolvePolyhedra(task.scene, resolved)),
  });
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
}

function refuse(code: ClassVariantsRefusal, reason: string, ids: readonly string[]): [string, Expected][] {
  return ids.map((id) => [id, { code, reason }]);
}

/**
 * Every library task the generator does not give four variants, with the code it is refused by and why that is
 * the geometry or the rule and not a gap. The corpus loop below fails if any other task is refused, or if one of
 * these turns up with variants.
 */
const REFUSED_BY_ID: Record<string, Expected> = Object.fromEntries([
  // A cube, a regular tetrahedron and a regular octahedron each have exactly one length — their own edge. Changing it
  // only rescales the figure, and an angle or a dihedral angle is invariant to a uniform scale.
  ...refuse('scale-only', 'the only length of the figure is its edge; a uniform rescale cannot change an angle', [
    'cube-diagonals-perpendicular', 'cube-face-diagonals', 'cube-midpoint-angle', 'cube-line-plane', 'cube-planes-angle', 'cube-dihedral-abc1',
    'tetrahedron-dihedral', 'school-tetrahedron-opposite-edge-angle', 'school-tetrahedron-face-median', 'school-octahedron-obtuse-dihedral',
  ]),
  // A ratio of two lengths is invariant to a uniform scale, and these figures have only one length.
  ...refuse('scale-only', 'the only length of the figure is its edge; a uniform rescale cannot change a ratio of lengths', [
    'supplement1-tetrahedron-midline', 'supplement1-tetrahedron-centroids', 'supplement1-cube-diagonals-ratio',
    'supplement1-tetrahedron-pq-parallel-cm', 'supplement1-tetrahedron-pq-parallel-ck', 'supplement1-tetrahedron-heights-meet',
  ]),
  // The name of a section or of a polyhedron on chosen points is a property of shape, and these figures have one length.
  ...refuse('scale-only', 'the only length of the figure is its edge; a uniform rescale cannot change the kind of a section or of a polyhedron', [
    'supplement1-cube-kind-a1bc1', 'supplement1-cube-kind-abc1', 'supplement1-cube-kind-klm', 'supplement1-cube-kind-bdm', 'supplement1-cube-kind-klc1',
    'supplement1-cube-kind-kl-parallel-bd1', 'supplement1-cube-kind-parallel-d1cek', 'supplement1-cube-polyhedron-kind-face-centres',
    'supplement1-tetrahedron-polyhedron-kind-edge-midpoints', 'supplement1-cube-polyhedron-kind-diagonal-tetrahedron',
  ]),
  // Solids with more lengths whose answer is decided by symmetry, parallelism or a theorem for every one of them.
  // Two lengths that were written with the same number may part, and the pyramids and the prism below are still decided by symmetry or parallelism.
  ...refuse('answer-independent', 'the section is symmetric about the plane through the apex and the midpoints of AB and CD for every side and height, so it stays an isosceles trapezoid', ['supplement1-pyramid-kind-abk']),
  ...refuse('answer-independent', 'the parallel sides come from the parallelism conditions and the legs differ for every side and height, so the kind stays a trapezoid', ['supplement1-pyramid-kind-kl-parallel-sc']),
  ...refuse('answer-independent', 'the section is similar to the face SAB, which is isosceles for every side and height', ['supplement1-pyramid-kind-parallel-sab']),
  ...refuse('answer-independent', 'the prism on the midpoints of the sides of both bases stays a regular triangular prism for every side and height', ['supplement1-prism-polyhedron-kind-midpoints']),
  ...refuse('answer-independent', 'both lines lie in the hexagonal base; the angle depends on neither the side nor the height', ['prism6-diagonals']),
  ...refuse('answer-independent', 'the three-perpendiculars theorem fixes this angle at 90° for every side and height', ['school-prism6-three-perpendiculars']),
  ...refuse('answer-independent', 'the section stays a rectangle for every edges; only one special ratio of them makes it a square', [
    'supplement1-box-kind-a1d1k', 'supplement1-prism-kind-parallel-bcc1',
  ]),
  ...refuse('answer-independent', 'the kind of the polyhedron on chosen points is the same for every edges of the box', [
    'supplement1-box-polyhedron-kind-face-centres', 'supplement1-box-polyhedron-kind-pyramid-c1', 'supplement1-box-polyhedron-kind-triangular-prism',
  ]),
  // The figure is given by vertex coordinates: there is no template length to vary.
  ...refuse('no-template', 'the figure is given by vertex coordinates', ['supplement1-pentagonal-pyramid-sac']),
  // The shape of the answer: a variant must have the original's, and for these tasks the original is a special proportion
  // (a table angle, a Pythagorean slant height, a whole multiple of π, a rational cosine) that few other lengths reproduce
  // within one more digit.
  ...refuse('too-few', 'the answer is a table angle (60°) for the original proportions only; the others give arctg(…)', ['pyramid-lateral-edge-angle']),
  ...refuse('too-few', 'the answer is a table angle (60°) for the original proportions only; the others give arccos(…)', ['pyramid-dihedral-base']),
  // The comparison of the solution steps: an integer side of the original (a Pythagorean pair) becomes a root for nearly every
  // other length, and the few Pythagorean pairs within three times the original (5 × 12, 8 × 15) do not make two.
  ...refuse('too-few', 'the face diagonals are whole only for a Pythagorean pair of the side and the height (6, 8 → 10); the others give a root where the original has a whole number', [
    'school-prism3-quarter-edge',
  ]),
  ...refuse('too-few', 'the cosine is rational (or a table angle) only for special proportions; the others give arccos of a root', [
    'school-pyramid4-base-dihedral',
  ]),
]);

/**
 * Tasks that have variants, but fewer than the four a sweep over the task book asks for: the search ends with the
 * equally hard ones it has (two or three), which the dialog reports as «found K of N».
 */
const FEWER_THAN_FOUR: Record<string, string> = Object.fromEntries([
  ...['sphere-volume'].map((id) => [id, 'a whole multiple of π only when the radius is a multiple of 3, and the cube of the radius outgrows the digit limit after 9']),
  ...['cone-surface-area'].map((id) => [id, 'the surface is a whole multiple of π only for a Pythagorean slant height, which few radii and heights give']),
  ...['school-octahedron-volume'].map((id) => [id, 'a bare root times a whole number only when the edge is a multiple of 3, and the cube of the edge outgrows the digit limit after 6']),
  ...['school-prism3-skew-diagonals-angle'].map((id) => [id, 'the face diagonals are whole only for a Pythagorean pair of the side and the height']),
  ...['school-prism6-triangle-altitude', 'school-pyramid6-centre-side-face'].map((id) => [id, 'the lateral edge and the slant height are whole only for a Pythagorean pair of the side and the height']),
  ...['school-prism3-diagonal-base-edge', 'school-prism3-face-diagonal-inclination'].map((id) => [id, 'the cosine is rational (or a table angle) only for special proportions']),
]);

/**
 * Kinds whose answer is unchanged by every affine map of the figure — all that a template's lengths do to it and to the
 * points built on it by midpoints, ratios and intersections: parallelism, intersection and the ratio in which a point divides
 * a segment are affine notions. A task of such a kind is refused before anything is solved.
 */
const REFUSED_BY_KIND: Partial<Record<TaskKind, string>> = {
  'segment-plane-ratio': 'the ratio in which a plane divides a segment is invariant under every affine map, and a length parameter acts on the figure as one',
  'lines-position': 'the mutual position of two lines and their common point are affine notions; no length parameter changes them',
  'prove-lines-parallel': 'parallelism is an affine notion; no length parameter turns a true claim into another one',
  'prove-line-plane-parallel': 'parallelism of a line and a plane is an affine notion; no length parameter changes it',
  'prove-planes-parallel': 'parallelism of planes is an affine notion; no length parameter changes it',
  'prove-lines-skew': 'skewness of two lines is an affine notion; no length parameter changes it',
  'prove-segments-concurrent': 'concurrency and the ratios in which segments divide are affine notions; no length parameter changes them',
  'construct-parallel-sections': 'the pair of sections is named by their corners, and a length parameter is an affine map of the figure: which sections exist does not change',
  'construct-parallel-line': 'the answer names the segment cut from the figure and where its ends stand; a length parameter is an affine map, which keeps parallelism, edges and faces',
  'construct-projection': 'the answer names the image and the face it stands in; a length parameter is an affine map, which keeps parallelism and incidence',
  'construct-section': 'the answer names the polygon built, and a length parameter is an affine map of the figure: the number of its corners does not change',
};

/** The number of variants most tests ask for: the bar of the strict-only rule, and a size the sweeps over the task book can afford. */
const SAMPLE_COUNT = STRICT_ONLY_FROM;

/** The code a task is refused by, from the cheap checks and then from the search; `null` for a task that has variants. */
async function refusalOf(state: AppState, count = SAMPLE_COUNT): Promise<ClassVariantsRefusal | null> {
  const eligibility = classVariantsEligibility(state);
  if (!eligibility.ok) return eligibility.code;
  const result = await generateClassVariants(state, { count });
  if (result.ok) return null;
  if (result.code === 'aborted') throw new Error('not aborted');
  return result.code;
}

/** Equal lengths stay equal, different ones keep their order, every ratio is within a factor of two, whole numbers stay whole. */
function expectProfileKept(task: LibraryTask, params: Record<string, string>): void {
  const keys = activeParams(getTemplate(task.template.id)!, task.template.params).filter((param) => param.kind === 'expr').map((param) => param.key);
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
      const shift = (va / vb) / (oa / ob);
      expect(shift).toBeGreaterThanOrEqual(0.5 - 1e-9);
      expect(shift).toBeLessThanOrEqual(2 + 1e-9);
    }
  }
}

/** No two lengths of a variant are further apart than 6, unless that pair already was in the original. */
function expectAspectCapped(task: LibraryTask, params: Record<string, string>): void {
  const keys = activeParams(getTemplate(task.template.id)!, task.template.params).filter((param) => param.kind === 'expr').map((param) => param.key);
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
function expectWholeValuesStayRational(original: { id: string; lines: string[] }[], variant: { id: string; lines: string[] }[], where: string): number {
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

describe('problem variants over the task book', () => {
  it('names only tasks that exist', () => {
    const ids = new Set(LIBRARY.map((task) => task.id));
    for (const id of [...Object.keys(REFUSED_BY_ID), ...Object.keys(FEWER_THAN_FOUR)]) expect(ids.has(id), id).toBe(true);
  });

  it.each(LIBRARY.map((task) => [task.id, task] as const))('%s', async (id, task) => {
    const state = boardTask(task);
    const expected = REFUSED_BY_ID[id] ?? (REFUSED_BY_KIND[task.kind] ? { code: 'answer-independent' as const, reason: REFUSED_BY_KIND[task.kind]! } : undefined);
    const eligibility = classVariantsEligibility(state);

    if (expected !== undefined) {
      expect(await refusalOf(state), expected.reason).toBe(expected.code);
      return;
    }
    expect(eligibility.ok, eligibility.ok ? '' : `refused by ${eligibility.code}`).toBe(true);
    const result = await generateClassVariants(state, { count: SAMPLE_COUNT });
    expect(result.ok, result.ok ? '' : `refused by ${result.code} with ${result.found} found`).toBe(true);
    if (!result.ok) return;
    expect(result.requested).toBe(SAMPLE_COUNT);
    const short = FEWER_THAN_FOUR[id];
    if (short !== undefined) {
      expect(result.variants.length, short).toBeGreaterThanOrEqual(MIN_VARIANTS);
      expect(result.variants.length, short).toBeLessThan(SAMPLE_COUNT);
    } else {
      expect(result.variants).toHaveLength(SAMPLE_COUNT);
    }

    const primary = task.method ?? 'coordinate';
    const methods = new Set<SolutionMethod>([primary, ...(task.methods ?? [primary])]);
    const original = solveAnswer(state, primary);
    expect(original.ok, original.ok ? '' : original.error).toBe(true);
    if (!original.ok) return;
    const originalShape = answerShape(original.answerTex, original.answerText);
    expect(originalShape.kind, 'the original answer is classified').not.toBe('unknown');

    const template = getTemplate(task.template.id)!;
    const choiceKeys = activeParams(template, state.scene.template!.params).filter((param) => param.kind === 'choice').map((param) => param.key);
    const originalStatement = statementText(state);
    const seen = new Set<string>([answerKey({ answerTex: original.answerTex, answerText: original.answerText })]);

    for (const variant of result.variants) {
      // A choice (n-gon side count, angle, coordinate origin) is not a dimension and is never touched (D-004).
      for (const key of choiceKeys) expect(variant.params[key]).toBe(state.scene.template!.params[key] ?? template.params.find((p) => p.key === key)!.default);
      expectProfileKept(task, variant.params);
      expectAspectCapped(task, variant.params);
      expect(['strict', 'loose']).toContain(variant.balance);
      expect(variant.task.taskKind).toBe(task.kind);
      expect(variant.task.slots).toEqual(state.slots);

      for (const method of methods) {
        const outcome = solveAnswer(variant.task, method);
        expect(outcome.ok, outcome.ok ? '' : `${id} ${JSON.stringify(variant.lengths)} / ${method}: ${outcome.error}`).toBe(true);
      }
      const answer = solveAnswer(variant.task, primary);
      expect(answer.ok).toBe(true);
      if (!answer.ok) continue;

      const shape = answerShape(answer.answerTex, answer.answerText);
      expect(shape.kind, 'same shape of the answer').toBe(originalShape.kind);
      expect(shape.height, 'numbers no more than a digit longer').toBeLessThanOrEqual(originalShape.height + 1);
      expect(answer.steps, 'a solution as long as the original').toBe(original.steps);
      expectWholeValuesStayRational(original.stepLines, answer.stepLines, `${id} ${JSON.stringify(variant.lengths)}`);
      const key = answerKey({ answerTex: answer.answerTex, answerText: answer.answerText });
      expect(seen.has(key), `answers differ from each other and from the original's: ${answer.answerTex}`).toBe(false);
      seen.add(key);
      // The variant's own record is what an independent solution prints (a plain quantity here).
      expect(variant.answerTex).toBe(answer.answerTex);

      expect(variantStatementText(variant)).not.toBe(originalStatement);
    }
  }, 60000);
});

const WARNING_FIXTURES: TeacherVariantWarning[] = (() => {
  const answer = { tex: '\\dfrac{845}{3}' };
  const original = { tex: '48' };
  return [
    { kind: 'heavier-answer', answer, original },
    { kind: 'other-answer-kind', answer, original, fine: { variant: 'fraction', original: 'integer' } },
    { kind: 'other-answer-kind', answer, original, fine: { variant: 'pi', original: 'pi' } },
    { kind: 'more-steps', steps: 6, original: 4 },
    { kind: 'heavier-value', reason: 'rational-became-irrational', fact: 'AC_1 = 5\\sqrt{5}', original: '13' },
    { kind: 'heavier-value', reason: 'longer-number', fact: 'S = 12345', original: '12' },
    { kind: 'outside-profile', problem: null },
    { kind: 'outside-profile', problem: { kind: 'range', length: 'AB', value: '40', original: '5', ratio: 8 } },
    { kind: 'outside-profile', problem: { kind: 'whole', length: 'AB', value: '5/2', original: '3' } },
    { kind: 'outside-profile', problem: { kind: 'order', first: 'AB', second: 'AD', firstValue: '5', secondValue: '4', was: '<', now: '>' } },
    { kind: 'outside-profile', problem: { kind: 'ratio', first: 'AB', second: 'AD', was: 0.75, now: 2.5 } },
    { kind: 'outside-profile', problem: { kind: 'aspect', first: 'AB', second: 'AD', firstValue: '40', secondValue: '4' } },
    { kind: 'same-answer-as-original' },
    { kind: 'same-answer-as-other' },
  ];
})();

describe('refusal and count texts', () => {
  const codes: ClassVariantsRefusal[] = ['no-template', 'no-length', 'plain-statement', 'literal-points', 'no-stated-lengths', 'answer-independent', 'scale-only', 'not-solved', 'unrecognised-answer', 'too-few'];

  it('has a sentence for every code, and another one in English', () => {
    for (const code of codes) {
      const ru = classVariantsRefusalText(code);
      expect(ru).not.toBe('');
      setAppLocale('en');
      const en = classVariantsRefusalText(code);
      setAppLocale('ru');
      expect(en, code).not.toBe(ru);
    }
  });

  it('says how many variants were found, and how many of the requested when fewer', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      expect(variantsCountText(12, 12)).toContain('12');
      const fewer = variantsCountText(7, 12);
      expect(fewer).toContain('7');
      expect(fewer).toContain('12');
      expect(fewer).not.toBe(variantsCountText(12, 12));
      expect(variantsFewReasonText()).not.toBe('');
    }
    setAppLocale('ru');
    expect(variantsCountText(12, 12)).toBe('Подобрано вариантов: 12.');
    expect(variantsCountText(7, 12)).toBe('Равноценных вариантов нашлось 7 из 12.');
  });

  it('never speaks of a class, students or desks', () => {
    const sentences = (): string[] => [
      ...codes.map(classVariantsRefusalText),
      ...(['invalid-number', 'does-not-build', 'not-solved', 'duplicate', 'no-variants'] as const).map((code) => classVariantCheckText(code)),
      ...WARNING_FIXTURES.map(teacherVariantWarningText),
      variantsCountText(3, 3),
      variantsCountText(2, 3),
      variantsFewReasonText(),
    ];
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const text of sentences()) expect(text, text).not.toMatch(/класс|ученик|учени|парт|student|class\b|desk|pupil/i);
    }
    setAppLocale('ru');
  });
});

/** A sample across the figures and kinds: the search is deterministic and does not depend on the language. */
const SAMPLE = [
  'cube-distance-point-plane', 'cube-tetra-volume', 'school-box-diagonal-edge', 'school-prism6-long-diagonal-section',
  'school-pyramid4-opposite-lateral-lines', 'school-cylinder-axial-section', 'school-cone-volume', 'school-sphere-great-section',
  'supplement1-box-polyhedron-volume-face-centres', 'supplement1-parallelepiped-a1d1-midpoint', 'supplement1-prism-klm', 'cube-plane-equation',
];

function paramsOf(result: Awaited<ReturnType<typeof generateClassVariants>>): Record<string, string>[] {
  expect(result.ok).toBe(true);
  return result.ok ? result.variants.map((variant) => variant.params) : [];
}

describe('determinism', () => {
  it('a freshly loaded module finds the same variants', async () => {
    const before = new Map<string, Record<string, string>[]>();
    for (const id of SAMPLE) before.set(id, paramsOf(await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === id)!), { count: 8 })));
    vi.resetModules();
    const fresh = await import('./classVariants');
    const freshLibrary = (await import('./library')).LIBRARY;
    const freshStore = await import('../app/store');
    for (const id of SAMPLE) {
      const state = freshStore.reducer(freshStore.createInitialState(), { type: 'load-library-task', task: freshLibrary.find((t) => t.id === id)! });
      expect(paramsOf(await fresh.generateClassVariants(state, { count: 8 })), id).toEqual(before.get(id));
    }
  }, 120000);

  it('does not depend on the interface language', async () => {
    for (const id of SAMPLE) {
      const task = LIBRARY.find((t) => t.id === id)!;
      setAppLocale('ru');
      const ru = paramsOf(await generateClassVariants(boardTask(task), { count: 8 }));
      setAppLocale('en');
      const en = paramsOf(await generateClassVariants(boardTask(task), { count: 8 }));
      setAppLocale('ru');
      expect(en, id).toEqual(ru);
    }
  }, 120000);

  it('asking for more only extends the list', async () => {
    const state = boardTask(LIBRARY.find((t) => t.id === 'school-cone-volume')!);
    const few = paramsOf(await generateClassVariants(state, { count: 4 }));
    const many = paramsOf(await generateClassVariants(state, { count: 10 }));
    expect(many.slice(0, few.length)).toEqual(few);
  });
});

describe('a search in progress', () => {
  const task = () => boardTask(LIBRARY.find((t) => t.id === 'school-prism12-volume')!);

  it('reports monotone progress and ends on the count found', async () => {
    const events: ClassVariantsProgress[] = [];
    const result = await generateClassVariants(task(), { count: 30, onProgress: (progress) => events.push(progress) });
    expect(events.length).toBeGreaterThan(1);
    for (let index = 1; index < events.length; index += 1) {
      expect(events[index].accepted).toBeGreaterThanOrEqual(events[index - 1].accepted);
      expect(events[index].tried).toBeGreaterThanOrEqual(events[index - 1].tried);
      expect(events[index].target).toBe(30);
    }
    expect(events[0]).toEqual({ accepted: 0, target: 30, tried: 0 });
    expect(result.ok && result.variants.length).toBe(events.at(-1)!.accepted);
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    let seen = 0;
    const result = await generateClassVariants(task(), {
      count: 30,
      signal: controller.signal,
      onProgress: (progress) => {
        seen = progress.accepted;
        if (progress.accepted >= 2) controller.abort();
      },
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.code).toBe('aborted');
    expect(seen).toBeGreaterThanOrEqual(2);
    expect(!result.ok && result.found).toBeLessThan(30);
  });

  it('keeps the variants accepted before an abort, the prefix of a full search', async () => {
    const controller = new AbortController();
    const stopped = await generateClassVariants(task(), {
      count: 30,
      signal: controller.signal,
      onProgress: (progress) => { if (progress.accepted >= SAMPLE_COUNT) controller.abort(); },
    });
    const full = await generateClassVariants(task(), { count: 30 });
    expect(stopped.ok).toBe(false);
    if (stopped.ok || !full.ok) throw new Error('unexpected outcome');
    expect(stopped.variants).toHaveLength(stopped.found);
    expect(stopped.found).toBeGreaterThanOrEqual(SAMPLE_COUNT);
    expect(stopped.variants!.map((variant) => variant.params)).toEqual(full.variants.slice(0, stopped.found).map((variant) => variant.params));
    // Two searches of thirty variants: about five seconds alone, which is the default limit, so a loaded machine needs room.
  }, 60000);

  it('does not start when it is aborted already', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await generateClassVariants(task(), { count: 30, signal: controller.signal });
    expect(!result.ok && result.code).toBe('aborted');
    expect(!result.ok && result.found).toBe(0);
  });
});

/** A box 3 × 4 × `c` (6 unless told) and the length of its space diagonal, built from the board's own actions. */
function ownTask(c = '6'): AppState {
  let state = run(createInitialState(),
    { type: 'set-template', id: 'box' },
    { type: 'set-template-param', key: 'a', value: '3' },
    { type: 'set-template-param', key: 'b', value: '4' },
    { type: 'set-template-param', key: 'c', value: c },
    { type: 'set-task-kind', kind: 'segment-length' },
  );
  const named = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
  state = run(state,
    { type: 'slot-add-point', key: 'segment', id: named('A') },
    { type: 'slot-add-point', key: 'segment', id: named('C1') },
  );
  return state;
}

describe("a teacher's own task", () => {
  it('gets variants whose statement says the new numbers', async () => {
    const state = ownTask();
    expect(state.provenance.libraryTaskId).toBeNull();
    expect(state.statement.mode).toBe('scene');
    const eligibility = classVariantsEligibility(state);
    expect(eligibility.ok).toBe(true);
    const result = await generateClassVariants(state, { count: 6 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variants).toHaveLength(6);
    const original = statementText(state);
    for (const variant of result.variants) {
      expect(variantStatementText(variant)).not.toBe(original);
      const outcome = solveAnswer(variant.task, 'coordinate');
      expect(outcome.ok && outcome.answerTex).toBe(variant.answerTex);
      expect(solveVariant(variant)?.answerTex).toBe(variant.answerTex);
      expect(variantGivens(variant).length).toBeGreaterThan(0);
    }
  });

  it('keeps the quantity of the document: the answer of a variant carries the unit', async () => {
    const state = run(ownTask(), { type: 'set-scale', scale: { kind: 'unit', unit: 'cm' } });
    const result = await generateClassVariants(state, { count: 4 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variants.every((variant) => variant.answerTex.includes('cm') || variant.answerTex.includes('см'))).toBe(true);
    expect(variantGivens(result.variants[0])[0].text).toMatch(/cm|см/);
  });

  it('refuses a statement typed as plain text', async () => {
    const state = run(ownTask(), { type: 'set-statement-mode', mode: 'plain' });
    expect(state.statement.mode).toBe('plain');
    expect(await refusalOf(state)).toBe('plain-statement');
  });

  it('refuses a point set by literal coordinates', async () => {
    const state = run(ownTask(), { type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '1', z: '1' }, name: 'P' });
    expect(state.scene.points.some((point) => point.def.kind === 'coords' && point.role === 'aux')).toBe(true);
    expect(await refusalOf(state)).toBe('literal-points');
  });

  it('follows a point built relative to the figure', async () => {
    const state = run(ownTask(), { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' }, name: 'P' });
    expect(await refusalOf(state)).toBeNull();
  });

  it('takes a document whose negative coordinates were rewritten with the plain minus sign', () => {
    // The template writes −3, a document that went through a draft, a file or a link holds -3: the same figure.
    const state = boardTask(LIBRARY.find((task) => task.id === 'pyramid4-volume')!);
    expect(JSON.stringify(state.scene.points)).toContain('\u2212');
    const plain = {
      ...state,
      scene: {
        ...state.scene,
        points: state.scene.points.map((point) => point.def.kind === 'coords'
          ? { ...point, def: { ...point.def, x: point.def.x.replace('−', '-'), y: point.def.y.replace('−', '-'), z: point.def.z.replace('−', '-') } }
          : point),
      },
    };
    expect(plain.scene.points.some((point) => point.def.kind === 'coords' && point.def.x.includes('-'))).toBe(true);
    expect(JSON.stringify(plain.scene.points)).not.toContain('−');
    expect(classVariantsEligibility(plain).ok).toBe(true);
  });

  it('refuses a vertex the teacher retyped', async () => {
    const base = ownTask();
    const vertex = base.scene.points.find((point) => point.name === 'B')!;
    const state = run(base, { type: 'set-point-coord', id: vertex.id, axis: 'x', value: '5' });
    expect(state.scene.points.find((point) => point.id === vertex.id)!.def).not.toEqual(vertex.def);
    expect(await refusalOf(state)).toBe('literal-points');
  });

  it('refuses a figure with no length, and a figure that is no template\'s', async () => {
    expect(await refusalOf(run(ownTask(), { type: 'set-template', id: 'empty' }))).toBe('no-length');
    const base = ownTask();
    expect(await refusalOf(run(base, { type: 'load-scene', scene: { ...base.scene, template: null } }))).toBe('no-template');
  });

  it('warns about digits typed into the statement, and only then', () => {
    const state = ownTask();
    const plain = classVariantsEligibility(state);
    expect(plain.ok && plain.manualNumbers).toBe(false);
    if (state.statement.mode !== 'scene') throw new Error('scene statement expected');
    const typed: AppState = { ...state, statement: { ...state.statement, nodes: [...state.statement.nodes, { id: 'typed', kind: 'text', text: ' Угол равен 30°.' }] } };
    const warned = classVariantsEligibility(typed);
    expect(warned.ok && warned.manualNumbers).toBe(true);
  });
});

describe('balance of the answers', () => {
  const fineOf = (variant: { answerTex: string; answerText?: string }) => answerShape(variant.answerTex, variant.answerText).fine;

  it('gives a task with a whole answer whole answers only, though a fraction is the same merged class', async () => {
    const task = boardTask(LIBRARY.find((t) => t.id === 'pyramid4-volume')!);
    const original = solveAnswer(task, task.solutionMethod);
    if (!original.ok) throw new Error(original.error);
    expect(answerShape(original.answerTex).fine).toBe('integer');
    const result = await generateClassVariants(task, { count: 30 });
    expect(result.ok && result.variants.length === result.requested).toBe(true);
    if (!result.ok) return;
    expect(result.variants).toHaveLength(30);
    expect(new Set(result.variants.map(fineOf))).toEqual(new Set(['integer']));
  });

  it('keeps a fraction a fraction, and prefers fewer variants of one kind to the requested number of mixed ones', async () => {
    const task = boardTask(LIBRARY.find((t) => t.id === 'cube-tetra-volume')!);
    const result = await generateClassVariants(task, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variants.length).toBeGreaterThanOrEqual(STRICT_ONLY_FROM);
    expect(result.variants.length).toBeLessThan(30);
    expect(new Set(result.variants.map(fineOf))).toEqual(new Set(['fraction']));
  });

  it('falls back to the mixed set when fewer than four answers are of the original\'s own class', async () => {
    const task = boardTask(LIBRARY.find((t) => t.id === 'school-pyramid4-apothem-distance')!);
    const original = solveAnswer(task, task.solutionMethod);
    if (!original.ok) throw new Error(original.error);
    const result = await generateClassVariants(task, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const own = answerShape(original.answerTex).fine;
    const classes = result.variants.map(fineOf);
    expect(result.variants.length).toBeGreaterThanOrEqual(STRICT_ONLY_FROM);
    expect(classes.filter((fine) => fine === own).length).toBeLessThan(STRICT_ONLY_FROM);
    expect(new Set(classes).size).toBeGreaterThan(1);
    // The flag says which are which: strict ones are of the original's own class, loose ones only of the merged class.
    expect(result.variants.map((variant) => variant.balance === 'strict')).toEqual(classes.map((fine) => fine === own));
    expect(result.variants.some((variant) => variant.balance === 'loose')).toBe(true);
    // A loose variant says in words what differs: its answer's class and the original's.
    for (const variant of result.variants.filter((candidate) => candidate.balance === 'loose')) {
      expect(variant.answerFine.variant).not.toBe(variant.answerFine.original);
      expect(looseAnswerText(variant), JSON.stringify(variant.answerFine)).toMatch(/^ответ — .+, в исходной задаче — .+$/);
      setAppLocale('en');
      expect(looseAnswerText(variant)).toMatch(/^the answer is .+, in the original problem .+$/);
      setAppLocale('ru');
    }
    expect(looseAnswerText({ answerFine: { variant: 'ratio', original: 'pi' } })).toBe('другой вид ответа');
  });

  it('judges the balance by the count asked for when that is below four, and keeps the prefix', async () => {
    // A fraction answer: strict variants are plentiful. Whatever the count, the set is strict alone and a front of the longer one.
    const task = boardTask(LIBRARY.find((t) => t.id === 'cube-tetra-volume')!);
    const two = await generateClassVariants(task, { count: 2 });
    const three = await generateClassVariants(task, { count: 3 });
    const six = await generateClassVariants(task, { count: 6 });
    if (!two.ok || !three.ok || !six.ok) throw new Error('no variants');
    expect(two.variants.every((variant) => variant.balance === 'strict')).toBe(true);
    expect(three.variants.map((variant) => variant.params)).toEqual(six.variants.slice(0, 3).map((variant) => variant.params));
    expect(two.variants.map((variant) => variant.params)).toEqual(six.variants.slice(0, 2).map((variant) => variant.params));
  });

  it('is strict alone as soon as a request for fewer than four has that many strict variants, mixed otherwise', async () => {
    const task = boardTask(LIBRARY.find((t) => t.id === 'school-pyramid4-apothem-distance')!);
    for (const count of [2, 3, 4]) {
      const result = await generateClassVariants(task, { count });
      if (!result.ok) throw new Error('no variants');
      const strict = result.variants.filter((variant) => variant.balance === 'strict').length;
      // Either the set is all strict (the bar was reached) or it holds loose ones because fewer strict than the bar exist.
      if (strict < Math.min(count, STRICT_ONLY_FROM)) expect(result.variants.some((variant) => variant.balance === 'loose') || result.variants.length < count).toBe(true);
      else expect(result.variants.every((variant) => variant.balance === 'strict')).toBe(true);
    }
  });

  it('marks every variant of a set of one kind strict', async () => {
    const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'pyramid4-volume')!), { count: 12 });
    expect(result.ok && result.variants.every((variant) => variant.balance === 'strict')).toBe(true);
  });

  it('numbers the variants from 1 in the order of acceptance, whichever are dropped', async () => {
    const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'cube-tetra-volume')!), { count: 30 });
    expect(result.ok && result.variants.map((variant) => variant.number)).toEqual(result.ok ? result.variants.map((_, index) => index + 1) : []);
  });
});

describe('the range of the lengths', () => {
  it('lets a figure with one stated length take any whole edge from 2 to 30', async () => {
    const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'cube-plane-equation')!), { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const edges = result.variants.map((variant) => Number(variant.params.a));
    expect(edges.every((edge) => Number.isInteger(edge) && edge >= 2 && edge <= 30)).toBe(true);
    expect(Math.max(...edges)).toBeGreaterThan(10);
    // Nearest to the original first.
    expect(Math.abs(Math.log(edges[0] / 4))).toBeLessThanOrEqual(Math.abs(Math.log(edges.at(-1)! / 4)));
  });

  it('lets two lengths that were written with the same number part', async () => {
    const task = LIBRARY.find((t) => t.id === 'school-pyramid3-base-dihedral')!;
    expect(task.template.params.a).toBe(task.template.params.h);
    const result = await generateClassVariants(boardTask(task), { count: 8 });
    expect(result.ok && result.variants.some((variant) => variant.params.a !== variant.params.h)).toBe(true);
  });
});

/** The tasks of the audit whose original sides are a Pythagorean set, so that nearly every other length turns a whole side into a root. */
const PYTHAGOREAN = [
  'school-box-altitude-space-triangle', 'school-prism3-skew-diagonals-angle', 'school-prism3-oblique-plane-distance', 'school-prism3-triangle-two-top-vertices',
  'school-prism3-quarter-edge', 'school-prism6-triangle-altitude', 'school-pyramid6-centre-side-face', 'school-box-triangular-section',
  'school-box-distance-intercepts', 'school-prism3-point-face-diagonal',
];

describe('the difficulty of the solution, not only of the answer', () => {
  it.each(PYTHAGOREAN)('%s keeps its whole intermediate values whole in every variant', async (id) => {
    const task = LIBRARY.find((t) => t.id === id)!;
    const state = boardTask(task);
    const original = solveAnswer(state, state.solutionMethod);
    if (!original.ok) throw new Error(original.error);
    const result = await generateClassVariants(state, { count: 30 });
    const variants = result.ok ? result.variants : (result.variants ?? []);
    let checked = 0;
    for (const variant of variants) {
      const outcome = solveAnswer(variant.task, state.solutionMethod);
      if (!outcome.ok) throw new Error(outcome.error);
      checked += expectWholeValuesStayRational(original.stepLines, outcome.stepLines, `${id} ${JSON.stringify(variant.lengths)}`);
    }
    // There is something to compare: the original has whole values on its lines.
    if (variants.length > 0) expect(checked).toBeGreaterThan(0);
  }, 60000);

  it('gives a 3 × 4 × 12 box a whole space diagonal in every variant', async () => {
    const state = boardTask(LIBRARY.find((t) => t.id === 'school-box-altitude-space-triangle')!);
    const result = await generateClassVariants(state, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const sides = result.variants.map((variant) => ['a', 'b', 'c'].map((key) => Number(variant.params[key])));
    for (const [a, b, c] of sides) expect(Number.isInteger(Math.sqrt(a * a + b * b + c * c)), `${a}, ${b}, ${c}`).toBe(true);
  });

  it('looks beyond the first sweep for a figure with several lengths, and only then', async () => {
    const state = boardTask(LIBRARY.find((t) => t.id === 'school-box-altitude-space-triangle')!);
    const result = await generateClassVariants(state, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.stats.secondSweepTried).toBeGreaterThan(0);
    // Whole numbers go up to 20 in the first sweep and to 30 in the second.
    expect(Math.max(...result.variants.map((variant) => Number(variant.params.c)))).toBeGreaterThan(20);
    // A figure whose first sweep covers the requested number does not search again.
    const cone = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'school-cone-volume')!), { count: 4 });
    expect(cone.stats.secondSweepTried).toBe(0);
    // The sequence is one: a smaller count takes the front of it.
    const few = await generateClassVariants(state, { count: 6 });
    const params = (r: typeof few) => (r.ok ? r.variants : r.variants ?? []).map((variant) => variant.params);
    expect(params(result).slice(0, params(few).length)).toEqual(params(few));
  });

  it('does not search a second time for a figure with one stated length', async () => {
    const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'cube-distance-point-plane')!), { count: 30 });
    expect(result.stats.secondSweepTried).toBe(0);
  });

  it('shows how much of the solutions it looked at', async () => {
    let compared = 0;
    let skipped = 0;
    for (const id of SAMPLE) {
      const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === id)!), { count: 8 });
      compared += result.stats.stepValuesCompared;
      skipped += result.stats.stepValuesSkipped;
    }
    expect(compared).toBeGreaterThan(0);
    // Lines it cannot align or read are counted, never judged: they stay a small part of what is looked at.
    expect(skipped / (compared + skipped)).toBeLessThan(0.3);
    const altitude = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'school-box-altitude-space-triangle')!), { count: 30 });
    expect(altitude.stats.rejectedByStepGate).toBeGreaterThan(0);
  });
});

describe('the lengths of the figure keep their aspect', () => {
  it('lets no two lengths of a box 3 × 4 × 12 drift further than 6 : 1', async () => {
    const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'school-box-triangular-section')!), { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const variant of result.variants) {
      const sides = ['a', 'b', 'c'].map((key) => Number(variant.params[key]));
      expect(Math.max(...sides) / Math.min(...sides), JSON.stringify(variant.lengths)).toBeLessThanOrEqual(6 + 1e-9);
    }
  });

  it('keeps the original ratio of a pair when it is above 6 already', async () => {
    const state = run(ownTask(), { type: 'set-template-param', key: 'a', value: '2' }, { type: 'set-template-param', key: 'c', value: '14' });
    const result = await generateClassVariants(state, { count: 8 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const variant of result.variants) {
      const a = Number(variant.params.a);
      const c = Number(variant.params.c);
      expect(c / a, JSON.stringify(variant.lengths)).toBeLessThanOrEqual(7 + 1e-9);
    }
  });
});

describe('too few variants', () => {
  it('carries the variants that were found when there is one, with their numbers and answers', async () => {
    const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'school-prism3-quarter-edge')!), { count: 30 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('too-few');
    expect(result.variants).toBeDefined();
    expect(result.variants!.length).toBe(result.found);
    expect(result.found).toBe(1);
    expect(result.found).toBeLessThan(MIN_VARIANTS);
    expect(result.variants!.map((variant) => variant.number)).toEqual(result.variants!.map((_, index) => index + 1));
    for (const variant of result.variants!) expect(variant.answerTex).not.toBe('');
  });

  it('carries an empty list when nothing was found', async () => {
    const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'pyramid-lateral-edge-angle')!), { count: 30 });
    expect(!result.ok && result.code).toBe('too-few');
    expect(!result.ok && result.variants).toEqual([]);
  });

  it('is a result, not a refusal, from two variants: fewer than asked for, with the count that was asked', async () => {
    const result = await generateClassVariants(boardTask(LIBRARY.find((t) => t.id === 'cone-surface-area')!), { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.requested).toBe(30);
    expect(result.variants.length).toBeGreaterThanOrEqual(MIN_VARIANTS);
    expect(result.variants.length).toBeLessThan(30);
  });
});

describe('editing a set', () => {
  const cone = () => boardTask(LIBRARY.find((t) => t.id === 'school-cone-volume')!);
  const paramsOf = (variants: { params: Record<string, string> }[]) => variants.map((variant) => variant.params);

  it('continues the same sequence without the variants excluded', async () => {
    const full = await generateClassVariants(cone(), { count: 12 });
    if (!full.ok) throw new Error('no variants');
    const next = await nextClassVariants(cone(), { count: 3, setSize: 12, exclude: paramsOf(full.variants.slice(0, 3)) });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(paramsOf(next.variants)).toEqual(paramsOf(full.variants.slice(3, 6)));
    expect(next.variants.map((variant) => variant.number)).toEqual([1, 2, 3]);
    expect(next.exhausted).toBe(false);
  });

  it('replaces one variant by the next of the sequence', async () => {
    const full = await generateClassVariants(cone(), { count: 12 });
    if (!full.ok) throw new Error('no variants');
    // The set holds the first five (the teacher removed none of them but asks for a replacement of the second):
    // the replacement is the sixth, never the second again, since the removed one stays excluded.
    const held = full.variants.slice(0, 5);
    const next = await nextClassVariants(cone(), { count: 1, setSize: 12, exclude: paramsOf(held) });
    expect(next.ok && paramsOf(next.variants)).toEqual([full.variants[5].params]);
    const again = await nextClassVariants(cone(), { count: 1, setSize: 12, exclude: paramsOf([...held, full.variants[5]]) });
    expect(again.ok && paramsOf(again.variants)).toEqual([full.variants[6].params]);
  });

  it('excludes nothing by default: the front of the sequence', async () => {
    const full = await generateClassVariants(cone(), { count: 6 });
    const next = await nextClassVariants(cone(), { count: 6, setSize: 6, exclude: [] });
    expect(full.ok && next.ok && paramsOf(next.variants)).toEqual(full.ok ? paramsOf(full.variants) : []);
  });

  it('keeps the rule of the mixed set: an excluded variant still counts towards the balance', async () => {
    const task = boardTask(LIBRARY.find((t) => t.id === 'school-pyramid4-apothem-distance')!);
    const full = await generateClassVariants(task, { count: 30 });
    if (!full.ok) throw new Error('no variants');
    const next = await nextClassVariants(task, { count: 1, setSize: 30, exclude: paramsOf(full.variants.slice(0, 1)) });
    expect(next.ok && paramsOf(next.variants)).toEqual([full.variants[1].params]);
  });

  it('returns what is left, and says the candidates ran out', async () => {
    const full = await generateClassVariants(cone(), { count: 200 });
    if (!full.ok) throw new Error('no variants');
    const held = full.variants.slice(0, full.variants.length - 2);
    const next = await nextClassVariants(cone(), { count: 10, setSize: 200, exclude: paramsOf(held) });
    expect(next.ok && next.exhausted).toBe(true);
    expect(next.ok && paramsOf(next.variants)).toEqual(paramsOf(full.variants.slice(-2)));
  });

  it('does not give the answer of a variant the teacher holds to another one', async () => {
    const full = await generateClassVariants(cone(), { count: 12 });
    if (!full.ok) throw new Error('no variants');
    const taken = full.variants[0];
    const next = await nextClassVariants(cone(), { count: 12, setSize: 12, exclude: [taken.params] });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.variants.map((variant) => variant.answerTex)).not.toContain(taken.answerTex);
  });

  it('judges the balance by the size of the whole set, not by how many more are asked for', async () => {
    const task = boardTask(LIBRARY.find((t) => t.id === 'school-pyramid4-apothem-distance')!);
    const full = await generateClassVariants(task, { count: 6 });
    if (!full.ok) throw new Error('no variants');
    const one = await nextClassVariants(task, { count: 1, setSize: 6, exclude: paramsOf(full.variants.slice(0, 2)) });
    expect(one.ok && paramsOf(one.variants)).toEqual([full.variants[2].params]);
  });

  it('refuses a task that cannot have variants, with the code of the checks', async () => {
    const result = await nextClassVariants(boardTask(LIBRARY.find((t) => t.id === 'cube-diagonals-perpendicular')!), { count: 1, setSize: 4, exclude: [] });
    expect(!result.ok && result.code).toBe('scale-only');
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await nextClassVariants(cone(), { count: 3, setSize: 3, exclude: [], signal: controller.signal });
    expect(!result.ok && result.code).toBe('aborted');
  });
});

describe("a teacher's own numbers", () => {
  const check = (params: Record<string, string>, existing: Record<string, string>[] = [], state: AppState = ownTask()) => checkTeacherVariant(state, params, existing);
  const rawWarnings = (params: Record<string, string>, state: AppState = ownTask()) => {
    const result = check(params, [], state);
    if (!result.ok) throw new Error(`refused by ${result.code}`);
    return result.warnings;
  };
  const warningsOf = (params: Record<string, string>) => rawWarnings(params).map((warning) => warning.kind);
  const textsOf = (params: Record<string, string>, state: AppState = ownTask()) => rawWarnings(params, state).map(teacherVariantWarningText);

  it('names renamed native vertices consistently in input labels, warnings and printed givens', () => {
    const original = ownTask();
    const state = reducer(original, { type: 'rename-point', id: original.scene.points[0].id, name: 'X' });
    expect(classVariantsLengths(state).map(length => length.label)).toEqual(['XB', 'XD', 'XA₁']);
    const warning = rawWarnings({ a: '3', b: '4', c: '100' }, state).find(item => item.kind === 'outside-profile');
    expect(warning).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'range', length: 'XA₁' }) });
    const result = classVariantFromParams(state, { a: '4', b: '5', c: '7' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(variantGivens(result.variant).map(given => given.label)).toEqual(['XB', 'XD', 'XA₁']);
    expect(variantStatementText(result.variant)).toContain('XB = 4');
    expect(variantStatementText(result.variant)).not.toContain('AB =');
  });

  it.each(['ru', 'en'] as const)('preserves mixed-case names in input, warnings and printed givens (%s)', (locale) => {
    setAppLocale(locale);
    const original = ownTask();
    const state = run(original,
      { type: 'rename-point', id: 'A', name: 'Alpha' },
      { type: 'rename-point', id: 'B', name: 'Beta' },
    );
    expect(classVariantsLengths(state).map(length => length.label)).toEqual(['AlphaBeta', 'AlphaD', 'AlphaA₁']);
    const warning = rawWarnings({ a: '3', b: '4', c: '100' }, state).find(item => item.kind === 'outside-profile');
    expect(warning).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'range', length: 'AlphaA₁' }) });
    const result = classVariantFromParams(state, { a: '4', b: '5', c: '7' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(variantGivens(result.variant).map(given => given.label)).toEqual(['AlphaBeta', 'AlphaD', 'AlphaA₁']);
    expect(variantStatementText(result.variant)).toContain('AlphaBeta = 4');
    expect(variantStatementText(result.variant)).not.toContain('alphaBeta');
  });

  it("takes numbers inside the generator's range without a word", () => {
    const result = check({ a: '4', b: '5', c: '7' });
    expect(result.ok && result.warnings).toEqual([]);
    expect(result.ok && result.variant.lengths).toEqual({ a: '4', b: '5', c: '7' });
    expect(result.ok && result.variant.task.scene.template?.params).toMatchObject({ a: '4', b: '5', c: '7' });
    expect(result.ok && result.variant.answerTex).not.toBe('');
  });

  it('reads a decimal and a fraction, and writes them as fractions', () => {
    const result = check({ a: '2.5', b: '9/2', c: '7' });
    expect(result.ok && result.variant.params).toMatchObject({ a: '5/2', b: '9/2', c: '7' });
  });

  it('keeps the lengths it was not told', () => {
    const result = check({ a: '5' });
    expect(result.ok && result.variant.lengths).toEqual({ a: '5', b: '4', c: '6' });
  });

  it.each([
    ['an empty field', ''],
    ['a word', 'abc'],
    ['zero', '0'],
    ['a negative number', '-3'],
    ['a root, which is no length of ours', '√2'],
  ])('refuses %s as a number', (_, value) => {
    expect(check({ a: value, b: '4', c: '6' })).toEqual({ ok: false, code: 'invalid-number' });
  });

  it('warns about an answer of another kind: a whole diagonal where the original has a root', () => {
    expect(warningsOf({ a: '3', b: '4', c: '12' })).toContain('other-answer-kind');
  });

  it('warns about longer numbers in the answer', () => {
    expect(warningsOf({ a: '123', b: '456', c: '789' })).toEqual(expect.arrayContaining(['heavier-answer', 'outside-profile']));
  });

  it('warns about lengths outside what the generator tries', () => {
    expect(warningsOf({ a: '3', b: '4', c: '100' })).toContain('outside-profile');
    // The order of the lengths was a < b < c.
    expect(warningsOf({ a: '5', b: '4', c: '6' })).toContain('outside-profile');
  });

  it('names both answers when the kind of the answer differs', () => {
    // The diagonal of 3 × 4 × 6 is √61; of 3 × 4 × 12 it is 13.
    const texts = textsOf({ a: '3', b: '4', c: '12' });
    expect(texts).toContain('Ответ AC₁ = 13 — целое число, в исходной задаче AC₁ = √61 ≈ 7,8102 — число с корнем.');
    setAppLocale('en');
    expect(textsOf({ a: '3', b: '4', c: '12' })).toContain('Answer AC₁ = 13 is a whole number, in the original problem AC₁ = √61 ≈ 7.8102 is a number with a root.');
  });

  it('hands the answers over as formulas, with the words of an answer in words before them', () => {
    const warning = rawWarnings({ a: '3', b: '4', c: '12' }).find((candidate) => candidate.kind === 'other-answer-kind');
    if (!warning) throw new Error('a warning about the kind');
    const parts = teacherVariantWarningParts(warning);
    expect(parts.filter((part) => typeof part !== 'string')).toEqual([{ tex: expect.stringContaining('13') }, { tex: expect.stringContaining('\\sqrt') }]);
    expect(parts.filter((part) => typeof part === 'string').join('')).not.toMatch(/\u0001/);
  });

  it('names the first step that is harder than the original and what stood there', () => {
    // The diagonal of 3 × 4 × 12 is a whole 13; a box 3 × 4 × 10 has 5√5 from the first line on.
    const warnings = rawWarnings({ a: '3', b: '4', c: '10' }, ownTask('12'));
    const step = warnings.find((warning) => warning.kind === 'heavier-value');
    expect(step, JSON.stringify(warnings)).toBeDefined();
    if (step?.kind !== 'heavier-value') return;
    expect(step.reason).toBe('rational-became-irrational');
    expect(step.original).toMatch(/13/);
    expect(step.fact).toMatch(/\\sqrt/);
    const text = teacherVariantWarningText(step);
    expect(text).toContain('13');
    expect(text).toMatch(/корень/);
  });

  it('says which length leaves the range, and by how much', () => {
    const [range] = rawWarnings({ a: '3', b: '4', c: '100' }).filter((warning) => warning.kind === 'outside-profile');
    expect(range).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'range', length: 'AA₁', value: '100', original: '6' }) });
    expect(teacherVariantWarningText(range)).toBe('AA₁ = 100: это ×17 к значению 6 в исходной задаче.');
  });

  it('says that two lengths changed places', () => {
    const [order] = rawWarnings({ a: '5', b: '4', c: '6' }).filter((warning) => warning.kind === 'outside-profile');
    expect(order).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'order', first: 'AB', second: 'AD', was: '<', now: '>' }) });
    expect(teacherVariantWarningText(order)).toBe('Теперь AB = 5 > AD = 4, а в исходной задаче AB < AD.');
  });

  it('says that a whole length became a fraction, and that a ratio moved more than twice', () => {
    const whole = rawWarnings({ a: '5/2', b: '4', c: '6' }).find((warning) => warning.kind === 'outside-profile');
    expect(whole).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'whole', length: 'AB', value: '5/2', original: '3' }) });
    const ratio = rawWarnings({ a: '3', b: '4', c: '18' }).find((warning) => warning.kind === 'outside-profile');
    expect(ratio).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'ratio', first: 'AB', second: 'AA₁' }) });
    expect(teacherVariantWarningText(ratio!)).toMatch(/изменилось больше чем вдвое/);
  });

  it("warns about an answer that is the original's own", () => {
    expect(warningsOf({ a: '6', b: '3', c: '4' })).toContain('same-answer-as-original');
  });

  it('warns about an answer another variant of the set already has, and only then', () => {
    // Two lengths exchanged: the figure is the same box turned, and the answer is the same number.
    const withNeighbour = check({ a: '5', b: '4', c: '7' }, [{ a: '4', b: '5', c: '7' }]);
    expect(withNeighbour.ok && withNeighbour.warnings.map((warning) => warning.kind)).toContain('same-answer-as-other');
    const alone = check({ a: '5', b: '4', c: '7' });
    expect(alone.ok && alone.warnings.map((warning) => warning.kind)).not.toContain('same-answer-as-other');
    const other = check({ a: '4', b: '5', c: '8' }, [{ a: '4', b: '5', c: '7' }]);
    expect(other.ok && other.warnings.map((warning) => warning.kind)).not.toContain('same-answer-as-other');
  });

  it('compares with the answers it is handed instead of solving the set again', () => {
    const neighbour = check({ a: '4', b: '5', c: '7' });
    if (!neighbour.ok) throw new Error('the neighbour is a variant');
    const turned = { a: '5', b: '4', c: '7' };
    const same = checkTeacherVariant(ownTask(), turned, [{ a: '4', b: '5', c: '7' }], [neighbour.variant]);
    expect(same.ok && same.warnings.map((warning) => warning.kind)).toContain('same-answer-as-other');
    // Only the answers decide: numbers of the set whose answer is another one give no warning, and an answer that
    // is handed over without its numbers still does.
    const other = checkTeacherVariant(ownTask(), turned, [{ a: '4', b: '5', c: '7' }], [{ answerTex: 'AC_1 = 1' }]);
    expect(other.ok && other.warnings.map((warning) => warning.kind)).not.toContain('same-answer-as-other');
    const bare = checkTeacherVariant(ownTask(), turned, [], [neighbour.variant]);
    expect(bare.ok && bare.warnings.map((warning) => warning.kind)).toContain('same-answer-as-other');
    // Nothing handed over: the set is solved again, with the same outcome.
    const solved = checkTeacherVariant(ownTask(), turned, [{ a: '4', b: '5', c: '7' }]);
    expect(solved.ok && solved.warnings.map((warning) => warning.kind)).toContain('same-answer-as-other');
  });

  it('warns about a heavier solution: a root where the original has a whole number', () => {
    const state = boardTask(LIBRARY.find((t) => t.id === 'school-box-altitude-space-triangle')!);
    const result = check({ a: '3', b: '4', c: '10' }, [], state);
    expect(result.ok && result.warnings.map((warning) => warning.kind)).toContain('heavier-value');
    const same = check({ a: '4', b: '6', c: '12' }, [], state);
    expect(same.ok && same.warnings.map((warning) => warning.kind)).not.toContain('heavier-value');
  });

  it("refuses the lengths of the set, and the original's own", () => {
    expect(check({ a: '4', b: '5', c: '7' }, [{ a: '4', b: '5', c: '7' }])).toEqual({ ok: false, code: 'duplicate' });
    // The same numbers written otherwise are the same lengths.
    expect(check({ a: '4', b: '5', c: '7' }, [{ a: '8/2', b: '5.0', c: '7' }])).toEqual({ ok: false, code: 'duplicate' });
    expect(check({ a: '3', b: '4', c: '6' })).toEqual({ ok: false, code: 'duplicate' });
    expect(check({ a: '4', b: '5', c: '8' }, [{ a: '4', b: '5', c: '7' }]).ok).toBe(true);
  });

  it('refuses a figure that does not build', () => {
    forced.failBuild = (params) => params.a === '7';
    expect(check({ a: '7', b: '8', c: '9' })).toEqual({ ok: false, code: 'does-not-build' });
    expect(check({ a: '5', b: '8', c: '9' }).ok).toBe(true);
  });

  it('refuses numbers that a method of the board does not solve (D-069)', () => {
    forced.refuse = (input) => input.scene?.template?.params.a === '7';
    expect(check({ a: '7', b: '8', c: '9' })).toEqual({ ok: false, code: 'not-solved' });
    forced.refuse = null;
    expect(check({ a: '5', b: '8', c: '9' }).ok).toBe(true);
  });

  it('refuses a task that cannot have variants, and says which check', () => {
    const plain = run(ownTask(), { type: 'set-statement-mode', mode: 'plain' });
    expect(check({ a: '4', b: '5', c: '7' }, [], plain)).toEqual({ ok: false, code: 'no-variants', reason: 'plain-statement' });
    const independent = boardTask(LIBRARY.find((t) => t.id === 'prism6-diagonals')!);
    expect(check({ a: '4' }, [], independent)).toMatchObject({ ok: false, code: 'no-variants', reason: 'answer-independent' });
  });
});

describe('a stored variant', () => {
  const ids = ['cube-distance-point-plane', 'school-cone-volume', 'school-box-altitude-space-triangle', 'school-prism6-long-diagonal-section', 'cylinder-volume'];

  it.each(ids)('%s: the numbers of every generated variant give it back', async (id) => {
    const state = boardTask(LIBRARY.find((t) => t.id === id)!);
    const result = await generateClassVariants(state, { count: 6 });
    const variants = result.ok ? result.variants : (result.variants ?? []);
    expect(variants.length).toBeGreaterThan(0);
    for (const variant of variants) {
      const again = classVariantFromParams(state, variant.params);
      expect(again.ok, JSON.stringify(variant.params)).toBe(true);
      if (!again.ok) continue;
      expect(again.variant.params).toEqual(variant.params);
      expect(again.variant.lengths).toEqual(variant.lengths);
      expect(again.variant.answerTex).toBe(variant.answerTex);
      expect(again.variant.balance).toBe(variant.balance);
      expect(variantStatementText(again.variant)).toBe(variantStatementText(variant));
      // Only the stated lengths are needed.
      const lengths = classVariantFromParams(state, variant.lengths);
      expect(lengths.ok && lengths.variant.answerTex).toBe(variant.answerTex);
    }
  });

  it("opens a variant a teacher made, outside the generator's balance", () => {
    const result = classVariantFromParams(ownTask(), { a: '3', b: '4', c: '12' });
    expect(result.ok && result.variant.answerTex).toContain('13');
  });

  it('refuses what no longer builds, solves or is a number', () => {
    expect(classVariantFromParams(ownTask(), { a: 'x', b: '4', c: '6' })).toEqual({ ok: false, code: 'invalid-number' });
    forced.failBuild = (params) => params.a === '7';
    expect(classVariantFromParams(ownTask(), { a: '7', b: '8', c: '9' })).toEqual({ ok: false, code: 'does-not-build' });
    forced.failBuild = null;
    forced.refuse = (input) => input.scene?.template?.params.a === '7';
    expect(classVariantFromParams(ownTask(), { a: '7', b: '8', c: '9' })).toEqual({ ok: false, code: 'not-solved' });
  });

  it('refuses a task that has changed so that it has no variants', () => {
    const plain = run(ownTask(), { type: 'set-statement-mode', mode: 'plain' });
    expect(classVariantFromParams(plain, { a: '4', b: '5', c: '7' })).toMatchObject({ ok: false, code: 'no-variants', reason: 'plain-statement' });
  });
});

describe('native round bodies and imported body order', () => {
  const cylinder = () => boardTask(LIBRARY.find((task) => task.id === 'cylinder-volume')!);
  const extraSphere = (state: AppState): SceneBody => ({
    id: 'extra-sphere', kind: 'sphere', center: state.scene.points[0].id,
    radius: { kind: 'to-point', from: state.scene.points[0].id, to: state.scene.points[1].id },
  });

  it('recognizes native bodies by identity and preserves relative extras in either array order', () => {
    const state = cylinder();
    const native = state.scene.bodies[0];
    const extra = extraSphere(state);
    const normal = { ...state, scene: { ...state.scene, bodies: [native, extra] } };
    const imported = { ...state, scene: { ...state.scene, bodies: [extra, native] } };
    expect(classVariantsEligibility(normal).ok).toBe(true);
    expect(classVariantsEligibility(imported)).toEqual(classVariantsEligibility(normal));
    expect(classVariantsBasis(imported)).toBe(classVariantsBasis(normal));
    for (const task of [normal, imported]) {
      const result = classVariantFromParams(task, { r: '4', h: '7' });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('relative extra must follow the template');
      expect(result.variant.task.scene.bodies.map((body) => body.id).sort()).toEqual(['body-1', 'extra-sphere']);
      expect(result.variant.task.scene.bodies.find((body) => body.id === 'extra-sphere')).toEqual(extra);
      const resolved = resolveBodies(result.variant.task.scene, resolveScene(result.variant.task.scene));
      const sphere = resolved.find((body) => body.id === 'extra-sphere');
      expect(sphere?.error).toBeNull();
      expect(sphere?.geometry ? radToPlain(sphere.geometry.radiusSq) : null).toBe('49');
    }
  });

  it('does not hide a literal extra or an edited extra from validation and the stored question basis', () => {
    const state = cylinder();
    const native = state.scene.bodies[0];
    const extra = extraSphere(state);
    const imported = { ...state, scene: { ...state.scene, bodies: [extra, native] } };
    const literal = { ...extra, radius: { kind: 'expr' as const, value: '2' } };
    for (const bodies of [[literal, native], [native, literal]]) {
      const task = { ...state, scene: { ...state.scene, bodies } };
      expect(classVariantsEligibility(task)).toEqual({ ok: false, code: 'literal-points' });
      expect(classVariantsBasis(task)).not.toBe(classVariantsBasis(imported));
    }
    const changed = { ...state, scene: { ...state.scene, bodies: [{ ...extra, center: state.scene.points[1].id }, native] } };
    expect(classVariantsBasis(changed)).not.toBe(classVariantsBasis(imported));
  });
});

describe('the basis of a set', () => {
  const library = (id: string) => boardTask(LIBRARY.find((t) => t.id === id)!);

  it('is the same for the same question, in either language, and for every length of the figure', async () => {
    const state = library('school-box-altitude-space-triangle');
    const basis = classVariantsBasis(state);
    expect(basis).toMatch(/^cv1:[0-9a-f]{14}$/);
    expect(classVariantsBasis(state)).toBe(basis);
    setAppLocale('en');
    expect(classVariantsBasis(library('school-box-altitude-space-triangle'))).toBe(basis);
    expect(classVariantsBasis(state)).toBe(basis);
    setAppLocale('ru');
    const result = await generateClassVariants(state, { count: 6 });
    if (!result.ok) throw new Error('no variants');
    for (const variant of result.variants) expect(classVariantsBasis(variant.task), JSON.stringify(variant.lengths)).toBe(basis);
    // A length changed on the board.
    expect(classVariantsBasis(run(state, { type: 'set-template-param', key: 'c', value: '9' }))).toBe(basis);
    // The same for a task of the teacher's own.
    const own = ownTask();
    expect(classVariantsBasis(run(own, { type: 'set-template-param', key: 'b', value: '5' }))).toBe(classVariantsBasis(own));
  });

  it('differs between tasks, and when the template, the kind, the points or the method change', () => {
    const seen = new Map<string, string>();
    for (const task of LIBRARY) {
      const basis = classVariantsBasis(boardTask(task));
      expect(seen.has(basis) ? `${task.id} = ${seen.get(basis)}` : '').toBe('');
      seen.set(basis, task.id);
    }
    const own = ownTask();
    const basis = classVariantsBasis(own);
    const named = (name: string) => own.scene.points.find((point) => point.name === name)!.id;
    // The kind of task.
    expect(classVariantsBasis(run(own, { type: 'set-task-kind', kind: 'distance-point-line' }))).not.toBe(basis);
    // A field, by the names of its points.
    expect(classVariantsBasis(run(own, { type: 'slot-remove-point', key: 'segment', index: 1 }, { type: 'slot-add-point', key: 'segment', id: named('B1') }))).not.toBe(basis);
    // The template.
    expect(classVariantsBasis(run(own, { type: 'set-template', id: 'cube' }))).not.toBe(basis);
    // A point built on the figure.
    expect(classVariantsBasis(run(own, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' }, name: 'P' }))).not.toBe(basis);
    // The method of the solution.
    expect(classVariantsBasis({ ...own, solutionMethod: 'synthetic' })).not.toBe(basis);
  });

  it('differs when a parameter that is not a length changes', () => {
    const state = library('school-prism3-skew-diagonals-angle');
    expect(state.scene.template?.params.n).toBe('3');
    const changed = run(state, { type: 'set-template-param', key: 'n', value: '4' });
    expect(classVariantsBasis(changed)).not.toBe(classVariantsBasis(state));
    const origin = run(state, { type: 'set-template-param', key: 'origin', value: 'center' });
    expect(classVariantsBasis(origin)).not.toBe(classVariantsBasis(state));
  });

  it('differs when the statement is edited, and not with the interface language under an edited one', () => {
    const own = ownTask();
    if (own.statement.mode !== 'scene') throw new Error('scene statement expected');
    const edited: AppState = { ...own, statement: { ...own.statement, edited: true, nodes: [...own.statement.nodes, { id: 'typed', kind: 'text', text: ' Ответ округлите.' }] } };
    const basis = classVariantsBasis(edited);
    expect(basis).not.toBe(classVariantsBasis(own));
    setAppLocale('en');
    expect(classVariantsBasis(edited)).toBe(basis);
  });
});

describe('words for the editing of a set', () => {
  const checkCodes: ClassVariantCheckCode[] = ['invalid-number', 'does-not-build', 'not-solved', 'duplicate', 'no-variants'];
  const warnings = WARNING_FIXTURES;

  it('has a sentence in each language for every code and every warning', () => {
    const texts = (locale: 'ru' | 'en') => {
      setAppLocale(locale);
      const result = [
        ...checkCodes.map((code) => classVariantCheckText(code, 'plain-statement')),
        ...warnings.map(teacherVariantWarningText),
      ];
      setAppLocale('ru');
      return result;
    };
    const ru = texts('ru');
    const en = texts('en');
    ru.forEach((text, index) => {
      expect(text).not.toBe('');
      expect(en[index]).not.toBe(text);
      expect(en[index]).not.toMatch(/[А-Яа-яЁё]/);
    });
    expect(new Set(ru).size).toBe(ru.length);
    // A task that cannot have variants says which check refused it.
    expect(classVariantCheckText('no-variants', 'plain-statement')).toBe(classVariantsRefusalText('plain-statement'));
  });
});
