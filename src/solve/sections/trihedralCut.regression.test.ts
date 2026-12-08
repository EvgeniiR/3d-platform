import { expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { RAD_ZERO, RAD_ONE, radDiv, radEq, radFromInt, radMul } from '../../math/rad';
import { vCross, vEq, vLenSq, vSub } from '../../math/vec3';
import { addPoint } from '../../model/sceneObjects';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { replay } from '../claim/replay';
import type { Claim, Triple } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { solve } from '../solvers';
import { boundaryAreaSq } from './boundary.testSupport';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSectionSource } from './prepare';
import { sectionProofFixture } from './proof.testSupport';
import { SECTION_RULES } from './registry';
import { trihedralCutBoundary } from './trihedralCutBoundary';

const labels = ['A', 'B', 'D', 'C', 'A1', 'B1', 'D1', 'C1'];
const shares = ['1/20', '1/5', '1/3', '2/5', '1/2', '2/3', '4/5', '19/20'];
const boxes = [
  ['3', '4', '12'],
  ['6', '6', '6'],
  ['sqrt(2)', 'sqrt(2)', 'sqrt(2)'],
  ['3/2', '2', '4'],
];
function section(apex: number, share: string, dimensions: string[], given = 'K', byDirections = false) {
  const axes = [1, 2, 4].map((_, i, a) => a[(i + apex) % 3]);
  const reference = axes.map((axis) => labels[apex ^ axis]) as [string, string, string];
  const a = reference[0],
    b = labels[apex ^ axes[0] ^ axes[1]];
  const [width, depth, height] = dimensions;
  const figure = dimensions.every((length) => length === width)
    ? templateScene('cube', { a: width })
    : templateScene('box', { a: width, b: depth, c: height });
  const source = addPoint(figure, {
    name: given,
    role: 'aux',
    def: apex % 2 ? { kind: 'on-line', a: b, b: a, t: `1-(${share})` } : { kind: 'on-line', a, b, t: share },
  });
  const triangle: Triple = apex % 2 ? [reference[2], reference[0], reference[1]] : reference;
  const plane = byDirections
    ? { form: 'parallel-lines' as const, refs: [given, triangle[2], triangle[1], triangle[0], triangle[2]] }
    : { form: 'parallel-plane' as const, refs: [given, ...triangle] };
  return assembleSolveInput({ scene: source.scene, slots: { plane }, taskKind: 'section' });
}

it.each(shares.map((share, apex) => ({ apex, share })))(
  'checks the equal-share section at corner $apex with fraction $share',
  ({ apex, share }) => {
    const dimensions = boxes[apex % boxes.length];
    const byDirections = apex % 4 >= 2;
    const name = apex === 6 ? 't' : apex === 7 ? 'X' : 'K';
    const input = section(apex, share, dimensions, name, byDirections);
    const result = sectionProofFixture(input, apex % 2 ? 'traces' : 'synthetic');
    const [a, b, c] = dimensions.map((s) => `(${s})^2`);
    // The independent coordinate triangle has normal (bc, ac, ab); cutting off the three tips scales its area.
    const ref = q(`(${a}*${b}+${b}*${c}+${c}*${a})/4`);
    const expected = radMul(ref, q(`((1+${share})^2-3*(${share})^2)^2`));
    expect(radEq(result.claim.value, expected)).toBe(true);
    expect(radEq(boundaryAreaSq(result), expected)).toBe(true);
    expect(result.recipe.cycle).toHaveLength(6);
    expect(result.recipe.goalCorners).toHaveLength(5);
    expect(Object.keys(result.recipe.auxiliaries)).toHaveLength(5);
    expect(result.derivation.gaps).toEqual([]);
    if (byDirections) {
      const cut = result.proof.applications.find((app) => app.rule === 'section.parallel-edge-cuts')!;
      const premises = cut.premises.map((port) => result.store[port.app].outputs[port.output]);
      expect(premises.filter((claim) => claim.kind === 'direction-in-plane')).toHaveLength(2);
    }
    if (apex === 6) expect(result.solution.steps.flatMap((step) => step.lines).some((line) => line.startsWith('t_{1}='))).toBe(true);
    const area = result.solution.steps.find((step) => step.definedPoints?.includes('Z'))!;
    const exterior = apex === 7 ? ['X₁', 'Y', 'Z'] : ['X', 'Y', 'Z'];
    for (const name of exterior) {
      expect(area.definedPoints).toContain(name);
      const vertex = area.cues.find((cue) => cue.kind === 'point' && cue.label === name);
      const corner = area.cues.find((cue) => cue.kind === 'polygon' && cue.filled && cue.label?.startsWith(name));
      expect(vertex?.kind === 'point' && corner?.kind === 'polygon' && vEq(vertex.at, corner.points[0])).toBe(true);
    }
    expect(result.recipe.ruleIds).toContain('section.area-three-similar-cuts');
    expect(result.recipe.ruleIds.includes('area.square-face-diagonals')).toBe(dimensions.every((length) => length === dimensions[0]));
    const triangles = result.solution.steps
      .flatMap((step) => step.cues ?? [])
      .filter((cue) => cue.kind === 'polygon' && cue.points.length === 3);
    for (const [filled, factor, count] of [
      [false, `1+${share}`, 1],
      [true, share, 3],
    ] as const) {
      const areaSq = radMul(ref, q(`(${factor})^4`));
      const matches = triangles.filter((cue) => {
        if (cue.kind !== 'polygon' || cue.filled !== filled) return false;
        const [p, r, s] = cue.points;
        return radEq(radDiv(vLenSq(vCross(vSub(r, p), vSub(s, p))), radFromInt(4))!, areaSq);
      });
      expect(matches).toHaveLength(count);
    }
  },
);

it('rejects missing mathematical premises, altered corners, unequal shares and endpoint cuts', () => {
  const input = section(1, '2/3', boxes[1]);
  const result = sectionProofFixture(input);
  const replayOptions = { context: result.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.context) };
  expect(
    replay(
      result.snapshot,
      result.candidate,
      result.store,
      SECTION_RULES,
      { auxiliaries: 0, goalCorners: 5 },
      SECTION_AUTHORITY,
      replayOptions,
    ).ok,
  ).toBe(true);
  for (const app of result.proof.applications.filter((app) =>
    ['section.parallel-edge-cuts', 'section.area-three-similar-cuts', 'area.square-face-diagonals'].includes(app.rule),
  )) {
    const rule = SECTION_RULES.find((rule) => rule.id === app.rule)!;
    const premises = app.premises.map((port) => result.store[port.app].outputs[port.output]);
    for (const [i] of premises.entries())
      expect(
        rule.check(
          result.snapshot,
          app.binding,
          premises.filter((_, at) => at !== i),
        ),
      ).toBeNull();
    if (app.binding.kind === 'area.square-face-diagonals') {
      expect(rule.check(result.snapshot, { ...app.binding, apex: app.binding.opposite[0] }, premises)).toBeNull();
      continue;
    }
    if (app.binding.kind !== 'section.parallel-edge-cuts' && app.binding.kind !== 'section.area-three-similar-cuts')
      throw Error('Unexpected cut rule');
    const cut = app.binding;
    if (cut.kind === 'section.parallel-edge-cuts') {
      const direction = premises.find((c) => c.kind === 'direction-in-plane')!;
      const repeated = premises.map((c) => (c.kind === 'direction-in-plane' ? direction : c));
      expect(rule.check(result.snapshot, cut, repeated)).toBeNull();
    }
    const changed = (value: typeof RAD_ZERO): Claim[] =>
      premises.map((claim) => (claim.kind === 'division' && claim.point === cut.cycle[1] ? { ...claim, t: value } : claim));
    expect(rule.check(result.snapshot, cut, changed(q('3/4')))).toBeNull();
    for (const endpoint of [RAD_ZERO, RAD_ONE]) {
      const allEndpoints = premises.map((claim) => {
        if (claim.kind !== 'division') return claim;
        const at = cut.cycle.indexOf(claim.point);
        const start = cut.reference[Math.floor((at + 1) / 2) % 3];
        return { ...claim, t: claim.a === start ? endpoint : radEq(endpoint, RAD_ONE) ? RAD_ZERO : RAD_ONE };
      });
      expect(rule.check(result.snapshot, cut, allEndpoints)).toBeNull();
    }
    const cycle = [...cut.cycle];
    [cycle[1], cycle[2]] = [cycle[2], cycle[1]];
    expect(rule.check(result.snapshot, { ...cut, cycle }, premises)).toBeNull();
    const store = { ...result.store, [app.id]: { ...app, premises: app.premises.slice(1) } };
    expect(
      replay(result.snapshot, result.candidate, store, SECTION_RULES, { auxiliaries: 0, goalCorners: 5 }, SECTION_AUTHORITY, replayOptions)
        .ok,
    ).toBe(false);
  }
  const sourceAt = (t: string) => prepareSectionSource({ ...section(0, t, boxes[0]), method: 'synthetic' }, 'section');
  expect(sourceAt('0').status).toBe('invalid-input'); // The proposed parallel plane coincides with its reference.
  const far = sourceAt('1');
  if (far.status !== 'ready') throw Error(far.status);
  expect(far.inventory.slots).toHaveLength(3);
  expect(trihedralCutBoundary(far, far.inventory)).toBeNull();
});

it.each([
  ['4', '6', '59488/81'],
  ['6', '6', '2028'],
])('uses the stated square base of a right prism of side %s and height %s', (a, h, areaSq) => {
  const scene = addPoint(templateScene('prism', { n: '4', a, h }), {
    name: 'K',
    role: 'aux',
    def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' },
  }).scene;
  const source = assembleSolveInput({
    scene,
    slots: { plane: { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] } },
    taskKind: 'section',
  });
  const result = sectionProofFixture(source);
  const cut = result.recipe.demands.find((demand) => demand.binding.kind === 'section.area-three-similar-cuts')!;
  const square = cut.facts.find((fact) => fact.kind === 'square');
  expect(square?.kind === 'square' && new Set(square.cycle)).toEqual(new Set(['A1', 'B1', 'C1', 'D1']));
  expect(radEq(result.claim.value, q(areaSq))).toBe(true);
  expect(radEq(boundaryAreaSq(result), result.claim.value)).toBe(true);
});

it('retains an independently constructed boundary when the common-cut theorem is unavailable', () => {
  const input = section(1, '2/3', boxes[1]);
  const rules = SECTION_RULES.filter((rule) => rule.id !== 'section.parallel-edge-cuts');
  const result = sectionProofFixture(input, 'synthetic', rules);
  expect(result.recipe.ruleIds).not.toContain('section.parallel-edge-cuts');
  expect(radEq(result.claim.value, q('2028'))).toBe(true);
});

it('explains the equilateral face diagonals as a standalone triangle-area question', () => {
  const scene = templateScene('cube', { a: '6' });
  const source = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['B', 'C1', 'A1'] } });
  const result = solve('triangle-area', { ...source, method: 'synthetic' });
  if (!result.ok) throw Error(result.error);
  expect(result.solution.steps).toHaveLength(1);
  expect(result.solution.steps[0].lines[0]).toContain('=72');
  expect(result.solution.steps[0].lines.at(-1)).toContain('18\\sqrt{3}');
});

it.each([
  { m: '1', n: '2', givenShare: '1/3', clipShare: '2/3', exact: '26\\sqrt{3}' },
  { m: '2', n: '3', givenShare: '2/5', clipShare: '3/5', exact: '\\dfrac{666\\sqrt{3}}{25}' },
])('shows the three clipped corner scales for the cube with share $clipShare', ({ m, n, givenShare, clipShare, exact }) => {
  const loaded = loadLibraryTask(findLibraryTask('supplement1-cube-parallel-a1bc1')!);
  if (!loaded.ok) throw Error(loaded.error);
  expect(loaded.loaded.method).toBe('synthetic');
  const { scene, slots, method } = loaded.loaded;
  const variant = {
    ...scene,
    points: scene.points.map((point) =>
      point.name === 'K' && point.def.kind === 'ratio' ? { ...point, def: { ...point.def, m, n } } : point,
    ),
  };
  const input = assembleSolveInput({ scene: variant, slots, taskKind: 'section' });
  const previous = appLocale();
  try {
    for (const locale of ['en', 'ru'] as const) {
      setAppLocale(locale);
      const result = solve('section', { ...input, method });
      if (!result.ok) throw Error(result.error);
      expect(result.solution.answerTex.split(' \\approx ')[0]).toBe(`S = ${exact}`);
      const steps = result.solution.steps;
      expect(steps).toHaveLength(4);
      expect(steps[0].note).toContain(`AK/AA₁ = ${givenShare}`);
      expect(steps[0].note).toContain(`A₁K/A₁A = ${clipShare}`);
      expect(steps[1].note).toContain(locale === 'en' ? 'intercept theorem' : 'теореме Фалеса');
      expect(steps[1].note).toContain('KP₂ ∥ A₁B');
      expect(steps[1].note).toContain(locale === 'en' ? 'lie in the cutting plane' : 'лежат в секущей плоскости');
      expect(steps[1].lines.some((row) => row.includes('\\cap (K \\parallel A_{1}BC_{1})='))).toBe(true);
      expect(steps[1].cues.flatMap((cue) => (cue.kind === 'segment' ? [cue.label] : []))).toEqual(expect.arrayContaining(['KP₂', 'A₁B']));
      expect(steps[2].note).toContain(locale === 'en' ? 'equilateral' : 'равносторонний');

      const area = steps[3];
      const [numerator, denominator] = clipShare.split('/');
      expect(area.note).toContain('XA₁K');
      expect(area.note).toContain('A₁B₁B');
      expect(area.note).toContain(locale === 'en' ? 'rays B₁A₁, B₁B, B₁C₁' : 'лучами B₁A₁, B₁B, B₁C₁');
      expect(area.note).toContain('2t < 1 + t');
      expect(area.lines).toContain(
        `t=\\dfrac{A_{1}K}{A_{1}A}=\\dfrac{XA_{1}}{B_{1}A_{1}}=\\dfrac{XK}{A_{1}B}=\\dfrac{${numerator}}{${denominator}}`,
      );
      expect(area.lines).toContain('\\dfrac{B_{1}X}{B_{1}A_{1}}=1+t,\\quad S_{XYZ}=(1+t)^2S_{A_{1}BC_{1}}');
      expect(area.lines).toContain('S_{XP_{3}K}=S_{YP_{2}P_{1}}=S_{ZP_{5}P_{4}}=t^2S_{A_{1}BC_{1}}');
      expect(area.definedPoints).toEqual(['X', 'Y', 'Z']);
      const corners = area.cues.flatMap((cue) => (cue.kind === 'polygon' && cue.filled && cue.points.length === 3 ? [cue.label] : []));
      expect(corners).toEqual(['XP₃K', 'YP₂P₁', 'ZP₅P₄']);
    }
  } finally {
    setAppLocale(previous);
  }
});
