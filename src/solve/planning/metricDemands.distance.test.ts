import { describe, expect, it } from 'vitest';
import type { Scene } from '../../model/types';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from './structure/metricSourceCapabilities';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { vLenSq, vSub } from '../../math/vec3';
import { factShape } from '../claim/factShape';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { holds, resolvePoint } from '../claim/truth';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { METRIC_RULES } from '../rules/metricRegistry';
import { metricDivisionLength } from '../rules/elementaryMetric';
import { regularChord } from '../rules/regularPolygon';
import type { ClaimPattern, ProofSnapshot } from '../claim/types';

const source = (scene: Scene, selected: readonly string[]) =>
  ordinaryConstructorFrame(declareMetricSourcePlanes(createFigureSnapshot(scene, selected, {}, {}, 'definition-arena-v1')!))!;
function prove(snapshot: ProofSnapshot, root: ClaimPattern) {
  const found = solveOrdinaryFixture({
    snapshot,
    root,
    rules: METRIC_RULES,
    authority: FIGURE_AUTHORITY,
    context: PILOT_PROOF_CONTEXT,
    goal: (claim) => factShape(claim) === factShape(root),
  });
  expect(found.status, JSON.stringify({ root, status: found.status, reason: found.status === 'not-found' ? found.reason : '' })).toBe(
    'proved',
  );
  if (found.status !== 'proved') throw Error(found.status);
  expect(
    replay(found.snapshot, found.candidate, found.store, METRIC_RULES, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
  ).toBe(true);
  expect(holds(found.snapshot, found.value)).toBe(true);
  return found;
}

describe('ordinary shared metric distance arguments', () => {
  it.each(['-1/3', '0', '1/3', '1', '3/2'])('replays reversed same-carrier division pairs at signed or endpoint share %s', (share) => {
    const scene = templateScene('box', { a: '3/2', b: '4', c: '2' });
    scene.points.push(
      { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: share } },
      { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: '1/4' } },
    );
    const snapshot = source(scene, ['P', 'Q']);
    const found = prove(snapshot, { kind: 'length-sq', segment: ['Q', 'P'] });
    expect(found.value.kind === 'length-sq' && found.value.value).toEqual(
      vLenSq(vSub(resolvePoint(found.snapshot, 'P')!, resolvePoint(found.snapshot, 'Q')!)),
    );
    expect(found.proof.applications.some(({ rule }) => rule === 'metric.division-pair')).toBe(true);
  });
  it.each([
    ['0', ['A', 'D'], 'A'],
    ['1', ['B', 'C'], 'B'],
  ] as const)('retains authored endpoint identity in the zero-distance reading at share %s', (share, carrier, endpoint) => {
    const scene = templateScene('cube');
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: share } });
    const snapshot = source(scene, ['P']);
    const found = prove(snapshot, { kind: 'distance-to-line-sq', point: 'P', line: carrier });
    expect(found.value).toEqual({ kind: 'distance-to-line-sq', point: 'P', line: carrier, value: parseExact('0') });
    // Coincidence does not rename P or create a positive segment from P to the endpoint.
    expect(found.proof.points.P).toBeDefined();
    const base = Object.values(snapshot.sources)
      .map(({ claim }) => claim)
      .find((claim) => claim.kind === 'length-sq' && claim.segment.includes('A') && claim.segment.includes('B'))!;
    const result = metricDivisionLength.check(snapshot, { kind: 'metric.division-length', point: 'P', a: 'A', b: 'B' }, [
      { kind: 'division', point: 'P', a: 'A', b: 'B', t: parseExact(share) },
      base,
    ]);
    expect(result).not.toBeNull();
    expect(
      result!.outputs.some((claim) => claim.kind === 'length-sq' && claim.segment.includes('P') && claim.segment.includes(endpoint)),
    ).toBe(false);
  });
  it('accepts either checked endpoint radius in the original regular-polygon chord theorem', () => {
    const snapshot = source(templateScene('prism', { n: '12', a: '2', h: '3' }), ['A', 'C', 'E']);
    const found = prove(snapshot, { kind: 'length-sq', segment: ['A', 'E'] });
    const chord = found.proof.applications.find(
      (app) =>
        app.rule === 'regular.chord' &&
        app.binding.kind === 'regular.chord' &&
        [app.binding.first, app.binding.second].includes('A') &&
        [app.binding.first, app.binding.second].includes('E'),
    );
    expect(chord).toBeDefined();
    if (!chord || chord.binding.kind !== 'regular.chord') throw Error('Expected the checked chord theorem');
    const binding = chord.binding,
      byId = new Map(found.proof.applications.map((app) => [app.id, app]));
    const premises = chord.premises.map((ref) => byId.get(ref.app)!.outputs[ref.output]);
    const radius = premises.find((claim) => claim.kind === 'length-sq' && claim.segment.includes(binding.centre));
    if (!radius || radius.kind !== 'length-sq') throw Error('Expected a checked radius');
    const geometric = premises.filter((claim) => claim !== radius);
    for (const endpoint of ['A', 'E']) {
      const endpointRadius = { ...radius, segment: [binding.centre, endpoint] as const };
      expect(holds(found.snapshot, endpointRadius)).toBe(true);
      const result = regularChord.check(found.snapshot, binding, [...geometric, endpointRadius]);
      expect(result?.outputs[0]).toEqual(found.value);
    }
    expect(regularChord.check(found.snapshot, binding, geometric)).toBeNull();
    const second = prove(snapshot, { kind: 'length-sq', segment: ['A', 'C'] });
    expect(second.value.kind === 'length-sq' && second.value.value).toEqual(
      vLenSq(vSub(resolvePoint(second.snapshot, 'A')!, resolvePoint(second.snapshot, 'C')!)),
    );
  });
});
