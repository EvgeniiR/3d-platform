import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { resolveBodies } from '../model/bodies';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/scene';
import { getTemplate } from '../model/templates';
import { answerShape } from '../solve/answerShape';
import { solve } from '../solve/solvers';
import { answerKey, getTaskSpec, slotIds, type SolutionMethod, type TaskKind } from '../solve/types';
import {
  classVariantsEligibility,
  classVariantsRefusalText,
  classVariantsTierText,
  generateClassVariants,
  MIN_CLASS_VARIANTS,
  solveVariant,
  tierOf,
  variantGivens,
  variantStatementText,
  type ClassVariantsProgress,
  type ClassVariantsRefusal,
  type ClassVariantsTask,
} from './classVariants';
import { LIBRARY, type LibraryTask } from './library';
import { givenPlanes } from './libraryCorpus.testSupport';
import { statementText } from './statement';

afterEach(() => setAppLocale('ru'));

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
function solveAnswer(task: ClassVariantsTask, method: SolutionMethod): { ok: true; answerTex: string; answerText?: string; steps: number } | { ok: false; error: string } {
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
    ? { ok: true, answerTex: result.solution.answerTex, ...(result.solution.answerText !== undefined ? { answerText: result.solution.answerText } : {}), steps: result.solution.steps.length }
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
  ...refuse('too-few', 'a whole multiple of π only when the radius is a multiple of 3, and the cube of the radius outgrows the digit limit after 9', ['sphere-volume']),
  ...refuse('too-few', 'the surface is a whole multiple of π only for a Pythagorean slant height, which few radii and heights give', ['cone-surface-area']),
  ...refuse('too-few', 'a bare root times a whole number only when the edge is a multiple of 3, and the cube of the edge outgrows the digit limit after 6', ['school-octahedron-volume']),
  ...refuse('too-few', 'the cosine is rational (or a table angle) only for special proportions; the others give arccos of a root', [
    'school-prism3-diagonal-base-edge', 'school-prism3-face-diagonal-inclination', 'school-pyramid4-base-dihedral',
  ]),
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

/** The code a task is refused by, from the cheap checks and then from the search; `null` for a task that has variants. */
async function refusalOf(state: AppState, count = MIN_CLASS_VARIANTS): Promise<ClassVariantsRefusal | null> {
  const eligibility = classVariantsEligibility(state);
  if (!eligibility.ok) return eligibility.code;
  const result = await generateClassVariants(state, { count });
  if (result.ok) return null;
  if (result.code === 'aborted') throw new Error('not aborted');
  return result.code;
}

/** Equal lengths stay equal, different ones keep their order, every ratio is within a factor of two, whole numbers stay whole. */
function expectProfileKept(task: LibraryTask, params: Record<string, string>): void {
  const keys = getTemplate(task.template.id)!.params.filter((param) => param.kind === 'expr').map((param) => param.key);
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

describe('class variants over the task book', () => {
  it('names only tasks that exist', () => {
    const ids = new Set(LIBRARY.map((task) => task.id));
    for (const id of Object.keys(REFUSED_BY_ID)) expect(ids.has(id), id).toBe(true);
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
    const result = await generateClassVariants(state, { count: MIN_CLASS_VARIANTS });
    expect(result.ok, result.ok ? '' : `refused by ${result.code} with ${result.found} found`).toBe(true);
    if (!result.ok) return;
    expect(result.tier).toBe('class');
    expect(result.variants).toHaveLength(MIN_CLASS_VARIANTS);

    const primary = task.method ?? 'coordinate';
    const methods = new Set<SolutionMethod>([primary, ...(task.methods ?? [primary])]);
    const original = solveAnswer(state, primary);
    expect(original.ok, original.ok ? '' : original.error).toBe(true);
    if (!original.ok) return;
    const originalShape = answerShape(original.answerTex, original.answerText);
    expect(originalShape.kind, 'the original answer is classified').not.toBe('unknown');

    const template = getTemplate(task.template.id)!;
    const choiceKeys = template.params.filter((param) => param.kind === 'choice').map((param) => param.key);
    const originalStatement = statementText(state);
    const seen = new Set<string>([answerKey({ answerTex: original.answerTex, answerText: original.answerText })]);

    for (const variant of result.variants) {
      // A choice (n-gon side count, angle, coordinate origin) is not a dimension and is never touched (D-004).
      for (const key of choiceKeys) expect(variant.params[key]).toBe(state.scene.template!.params[key] ?? template.params.find((p) => p.key === key)!.default);
      expectProfileKept(task, variant.params);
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
      const key = answerKey({ answerTex: answer.answerTex, answerText: answer.answerText });
      expect(seen.has(key), `answers differ from each other and from the original's: ${answer.answerTex}`).toBe(false);
      seen.add(key);
      // The variant's own record is what an independent solution prints (a plain quantity here).
      expect(variant.answerTex).toBe(answer.answerTex);

      expect(variantStatementText(variant)).not.toBe(originalStatement);
    }
  }, 60000);
});

describe('refusal and tier texts', () => {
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
    expect(classVariantsTierText('class', 30, 30)).toContain('30');
    expect(classVariantsTierText('half', 20, 30)).toContain('20');
    expect(classVariantsTierText('pairs', 5, 30)).toContain('5');
  });

  it('reaches the tier by how much of the class is covered', () => {
    expect(tierOf(30, 30)).toBe('class');
    expect(tierOf(15, 30)).toBe('half');
    expect(tierOf(14, 30)).toBe('pairs');
    expect(tierOf(4, 30)).toBe('pairs');
    expect(tierOf(3, 30)).toBeNull();
    expect(tierOf(0, 30)).toBeNull();
    // A small class is covered whole or not at all below the minimum.
    expect(tierOf(4, 4)).toBe('class');
    expect(tierOf(2, 2)).toBe('class');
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
      onProgress: (progress) => { if (progress.accepted >= MIN_CLASS_VARIANTS) controller.abort(); },
    });
    const full = await generateClassVariants(task(), { count: 30 });
    expect(stopped.ok).toBe(false);
    if (stopped.ok || !full.ok) throw new Error('unexpected outcome');
    expect(stopped.variants).toHaveLength(stopped.found);
    expect(stopped.found).toBeGreaterThanOrEqual(MIN_CLASS_VARIANTS);
    expect(stopped.variants!.map((variant) => variant.params)).toEqual(full.variants.slice(0, stopped.found).map((variant) => variant.params));
  });

  it('does not start when it is aborted already', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await generateClassVariants(task(), { count: 30, signal: controller.signal });
    expect(!result.ok && result.code).toBe('aborted');
    expect(!result.ok && result.found).toBe(0);
  });
});

describe("a teacher's own task", () => {
  /** A box 3 × 4 × 6 and the length of its space diagonal, built from the board's own actions. */
  function ownTask(): AppState {
    let state = run(createInitialState(),
      { type: 'set-template', id: 'box' },
      { type: 'set-template-param', key: 'a', value: '3' },
      { type: 'set-template-param', key: 'b', value: '4' },
      { type: 'set-template-param', key: 'c', value: '6' },
      { type: 'set-task-kind', kind: 'segment-length' },
    );
    const named = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
    state = run(state,
      { type: 'slot-add-point', key: 'segment', id: named('A') },
      { type: 'slot-add-point', key: 'segment', id: named('C1') },
    );
    return state;
  }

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
    expect(result.ok && result.tier).toBe('class');
    if (!result.ok) return;
    expect(result.variants).toHaveLength(30);
    expect(new Set(result.variants.map(fineOf))).toEqual(new Set(['integer']));
  });

  it('keeps a fraction a fraction, and prefers a half class of one kind to a whole class of mixed ones', async () => {
    const task = boardTask(LIBRARY.find((t) => t.id === 'cube-tetra-volume')!);
    const result = await generateClassVariants(task, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variants.length).toBeGreaterThanOrEqual(MIN_CLASS_VARIANTS);
    expect(result.variants.length).toBeLessThan(30);
    expect(new Set(result.variants.map(fineOf))).toEqual(new Set(['fraction']));
  });

  it('falls back to the mixed set when fewer than four answers are of the original\'s own class', async () => {
    const task = boardTask(LIBRARY.find((t) => t.id === 'school-pyramid4-centre-face-distance')!);
    const original = solveAnswer(task, task.solutionMethod);
    if (!original.ok) throw new Error(original.error);
    const result = await generateClassVariants(task, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const own = answerShape(original.answerTex).fine;
    const classes = result.variants.map(fineOf);
    expect(result.variants.length).toBeGreaterThanOrEqual(MIN_CLASS_VARIANTS);
    expect(classes.filter((fine) => fine === own).length).toBeLessThan(MIN_CLASS_VARIANTS);
    expect(new Set(classes).size).toBeGreaterThan(1);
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
