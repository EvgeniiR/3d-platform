import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { vLenSq, vSub } from '../../math/vec3';
import { factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { search } from '../claim/search';
import { replay } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { DIVISION_PAIR_RULES } from '../rules/divisionPair';
import { DISTANCE_READING_RULES } from '../rules/distanceReadings';
import { regularCentralAngle, regularChord } from '../rules/regularPolygon';
import { MetricSpine, lengthDemand, metricLine } from './metricDemands';
import { focusRules } from './focus';
import type { Claim } from '../claim/types';

const registry = [
  ...new Map(
    [
      ...POINT_PLANE_RULES,
      ...ELEMENTARY_METRIC_RULES,
      ...DIVISION_PAIR_RULES,
      ...DISTANCE_READING_RULES,
      regularCentralAngle,
      regularChord,
    ].map((rule) => [rule.id, rule]),
  ).values(),
];
function prove(spine: MetricSpine, goal: (claim: Claim) => boolean) {
  const recipe = spine.finish('metric.fixture')!;
  expect(recipe).not.toBeNull();
  const snapshot = createFigureSnapshot(spine.base.admission!.scene, spine.base.admission!.selected, recipe.planes, recipe.auxiliaries)!;
  const found = search({
    snapshot,
    rules: focusRules(snapshot, recipe.demands, registry),
    context: PILOT_PROOF_CONTEXT,
    authority: FIGURE_AUTHORITY,
    goal,
  });
  expect(found.status, JSON.stringify(found.stats)).toBe('proved');
  if (found.status !== 'proved') throw new Error(found.reason);
  expect(replay(snapshot, found.candidate, found.store, registry, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
    true,
  );
  return { found, snapshot, root: found.store[found.candidate.root.app].outputs[found.candidate.root.output] };
}
describe('shared metric demands for finite distance recipes', () => {
  it('replays same-carrier division pairs with reversed carriers and signed or endpoint shares', () => {
    for (const share of ['-1/3', '0', '1/3', '1', '3/2']) {
      const scene = templateScene('box', { a: '3/2', b: '4', c: '2' });
      scene.points.push(
        { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: share } },
        { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: '1/4' } },
      );
      const base = createFigureSnapshot(scene, ['P', 'Q'], {}, {})!,
        spine = new MetricSpine(base);
      expect(spine.ensureLength('Q', 'P')).toBe(true);
      const { found, root, snapshot } = prove(
        spine,
        (claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: ['P', 'Q'] }),
      );
      expect(root.kind === 'length-sq' && root.value).toEqual(vLenSq(vSub(resolvePoint(snapshot, 'P')!, resolvePoint(snapshot, 'Q')!)));
      expect(found.proof.applications.some((app) => app.rule === 'metric.division-pair')).toBe(true);
    }
  });
  it('requests only the applicable endpoint construction while retaining explicit point identity', () => {
    for (const [share, carrier] of [
      ['0', ['A', 'D']],
      ['1', ['B', 'C']],
    ] as const) {
      const scene = templateScene('cube');
      scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: share } });
      const base = createFigureSnapshot(scene, ['P'], {}, {})!,
        spine = new MetricSpine(base);
      expect(spine.onLine('P', carrier)).toBe(true);
      expect(spine.membership('P', { kind: 'line', line: carrier })).toBe(true);
      spine.add({ kind: 'distance.to-line', point: 'P', line: carrier, foot: 'P' }, [{ kind: 'on-line', point: 'P', line: carrier }]);
      const { root } = prove(spine, (claim) => claim.kind === 'distance-to-line-sq' && claim.point === 'P');
      expect(root).toEqual({ kind: 'distance-to-line-sq', point: 'P', line: carrier, value: parseExact('0') });
      expect(spine.ensureLength('P', share === '0' ? 'A' : 'B')).toBe(false);
    }
  });
  it('allows either already proved endpoint radius in a shared multi-chord proposal', () => {
    const base = createFigureSnapshot(templateScene('prism', { n: '12', a: '2', h: '3' }), ['A', 'C', 'E'], {}, {})!;
    const spine = new MetricSpine(base);
    expect(spine.ensureLength('E', 'A')).toBe(true);
    expect(spine.ensureLength('A', 'C')).toBe(true);
    const demand = spine.demands.find(
      (entry) => entry.binding.kind === 'regular.chord' && entry.binding.first === 'A' && entry.binding.second === 'E',
    )!;
    if (demand.binding.kind !== 'regular.chord') throw new Error('Expected chord demand');
    expect(demand.facts).toEqual(
      expect.arrayContaining([lengthDemand(demand.binding.centre, 'A'), lengthDemand(demand.binding.centre, 'E')]),
    );
    prove(spine, (claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: metricLine('A', 'E') }));
  });
});
