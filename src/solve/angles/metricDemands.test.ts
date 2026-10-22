import { describe, expect, it } from 'vitest';
import { boundConstructedPlans } from '../planning/sourceGoalGeneration';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { vLenSq, vSub } from '../../math/vec3';
import { factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { search } from '../claim/search';
import { replay } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import type { Claim, ProofSnapshot, RuleRegistry } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { regularCentralAngle, regularChord } from '../rules/regularPolygon';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { TRANSLATION_RULES } from '../rules/translation';
import { AngleMetricSpine, metricLine } from './metricDemands';
import { focusAngleRules } from './demands';

const rules: RuleRegistry = [
  ...new Map(
    [
      ...POINT_PLANE_RULES,
      ...ELEMENTARY_METRIC_RULES,
      definitionOctahedron,
      regularCentralAngle,
      regularChord,
      ...ANGLE_METRIC_RULES,
      ...TRANSLATION_RULES,
    ].map((rule) => [rule.id, rule]),
  ).values(),
];
function solveMetric(spine: AngleMetricSpine, a: string, b: string) {
  expect(spine.ensureLength(a, b), `${spine.base.figure?.kind} ${a}-${b}`).toBe(true);
  const recipe = spine.finish('metric.fixture')!;
  expect(recipe).not.toBeNull();
  const snapshot = createFigureSnapshot(spine.base.admission!.scene, spine.base.admission!.selected, recipe.planes, recipe.auxiliaries)!;
  expect(snapshot).not.toBeNull();
  const found = search({
    snapshot,
    rules: focusAngleRules({ snapshot, recipe }, rules),
    authority: FIGURE_AUTHORITY,
    context: PILOT_PROOF_CONTEXT,
    goal: (claim) => claim.kind === 'length-sq' && factKey({ ...claim, segment: metricLine(a, b) }) === factKey(claim),
  });
  expect(
    found.status,
    `${spine.base.figure?.kind} ${JSON.stringify(found.stats)} ${Object.values(found.store)
      .map((app) => app.rule)
      .join(',')}`,
  ).toBe('proved');
  if (found.status !== 'proved') throw new Error(found.reason);
  const checked = replay(snapshot, found.candidate, found.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT });
  expect(checked.ok).toBe(true);
  const root = found.store[found.candidate.root.app].outputs[found.candidate.root.output];
  expect(root.kind === 'length-sq' && root.value).toEqual(vLenSq(vSub(resolvePoint(snapshot, a)!, resolvePoint(snapshot, b)!)));
  return { found, snapshot };
}
describe('shared finite angle metric demands', () => {
  it('derives the octahedral pole diagonal from a central square and two literal edges', () => {
    const scene = templateScene('octahedron', { a: 'sqrt(2)' }),
      base = createFigureSnapshot(scene, ['S', 'S1'], {}, {})!;
    const source = base.figure as Extract<NonNullable<ProofSnapshot['figure']>, { kind: 'regular-octahedron' }>;
    const spine = new AngleMetricSpine(base),
      [a, b] = source.poles;
    const { found } = solveMetric(spine, a, b);
    expect(Object.keys(spine.auxiliaries)).toHaveLength(0);
    expect(found.proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(true);
    expect(found.proof.applications.some((app) => app.rule === 'pyramid.stated-height' || app.rule === 'regular.radius')).toBe(false);
    expect(found.proof.applications.filter((app) => app.rule === 'source.admit')).toHaveLength(2);
  });
  it('replays native box, regular prism and pyramid metric spines from literal sources', () => {
    for (const [template, params, a, b] of [
      ['box', { a: '3/2', b: '4', c: 'sqrt(2)' }, 'A', 'C1'],
      ['prism', { n: '6', a: '2', h: '3' }, 'A', 'C1'],
      ['pyramid', { n: '4', a: '6', h: '4' }, 'S', 'A'],
    ] as const) {
      const scene = templateScene(template, params),
        base = createFigureSnapshot(scene, [a, b], {}, {})!;
      solveMetric(new AngleMetricSpine(base), a, b);
    }
  });
  it('retains authored ratio provenance and rejects coincident coordinate substitutes', () => {
    const scene = templateScene('tetrahedron', { a: '6' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } });
    const base = createFigureSnapshot(scene, ['A', 'M'], {}, {})!;
    const { found } = solveMetric(new AngleMetricSpine(base), 'A', 'M');
    expect(found.proof.applications.some((app) => app.binding.kind === 'source.admit' && app.binding.source === 'definition.M')).toBe(true);
    const alien = new AngleMetricSpine({
      ...base,
      points: { ...base.points, X: { origin: 'given', definition: { kind: 'fixed', position: resolvePoint(base, 'M')! } } },
    });
    expect(alien.ensureLength('A', 'X')).toBe(false);
    expect(alien.demands.some((entry) => entry.binding.kind === 'source.admit' && entry.binding.source.includes('X'))).toBe(false);
  });
  it('reuses a requested triangular side midpoint and fails closed beyond three auxiliaries', () => {
    const scene = templateScene('pyramid', { n: '3', a: '6', h: '4' }),
      base = createFigureSnapshot(scene, ['A', 'S'], {}, {})!;
    const spine = new AngleMetricSpine(base),
      midpoint = spine.addAux({ kind: 'midpoint', a: 'A', b: 'B' }, 'M');
    const centre = spine.centre((base.figure as Extract<NonNullable<ProofSnapshot['figure']>, { kind: 'regular-pyramid' }>).base);
    expect(spine.division(centre)?.b).toBe(midpoint);
    expect(Object.keys(spine.auxiliaries)).toHaveLength(2);
    for (const t of ['1/5', '2/5']) spine.addAux({ kind: 'division', a: 'A', b: 'S', t: parseExact(t) });
    const recipe = spine.finish('over-budget')!;
    expect(Object.keys(recipe.auxiliaries)).toHaveLength(4);
    expect(boundConstructedPlans([recipe]).plans).toEqual([]);
  });
  it('replays the corrected median-derived translated length without importing a coordinate metric', () => {
    const scene = templateScene('tetrahedron', { a: '6' }),
      base = createFigureSnapshot(scene, ['A', 'B', 'C', 'D'], {}, {})!;
    const spine = new AngleMetricSpine(base),
      point = spine.addAux({ kind: 'translation', origin: 'A', from: 'C', to: 'D' }, 'X');
    const midpoint = spine.addAux({ kind: 'midpoint', a: 'A', b: 'D' }, 'M');
    expect(spine.construct(point) && spine.construct(midpoint)).toBe(true);
    for (const [a, b] of [
      ['B', midpoint],
      ['B', 'C'],
      ['C', midpoint],
    ])
      expect(spine.ensureLength(a, b)).toBe(true);
    spine.add({ kind: 'metric.translation-length', point, origin: 'A', from: 'C', to: 'D', vertex: 'B', midpoint }, [
      { kind: 'equal-directed-segments', first: ['A', point], second: ['C', 'D'] },
      spine.division(midpoint)!,
      { kind: 'length-sq', segment: metricLine('B', midpoint) },
      { kind: 'length-sq', segment: metricLine('B', 'C') },
      { kind: 'length-sq', segment: metricLine('C', midpoint) },
    ]);
    const recipe = spine.finish('translation.fixture')!,
      snapshot = createFigureSnapshot(scene, ['A', 'B', 'C', 'D'], recipe.planes, recipe.auxiliaries)!;
    const found = search({
      snapshot,
      rules: focusAngleRules({ snapshot, recipe }, rules),
      authority: FIGURE_AUTHORITY,
      context: PILOT_PROOF_CONTEXT,
      goal: (claim: Claim) => claim.kind === 'length-sq' && claim.segment.includes(point) && claim.segment.includes('B'),
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') throw new Error(found.reason);
    expect(replay(snapshot, found.candidate, found.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
      true,
    );
    expect(found.proof.applications.some((app) => app.rule === 'metric.translation-length')).toBe(true);
  });
});
