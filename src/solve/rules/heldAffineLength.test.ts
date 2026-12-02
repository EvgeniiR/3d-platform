/** Closed original affine roles precede open alternatives without replacing theorem authority. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radMul, radSquare, radSub } from '../../math/rad';
import { v3int, vLenSq, vScale, vSub } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import { resolvePoint, holds } from '../claim/truth';
import type { Claim, RuleSpec } from '../claim/types';
import { fragmentFixture } from '../templates/dihedralRealization.testSupport';
import { metricAffineLength } from './elementaryMetric';

function fixture(scale: string, t: string, reverse = false) {
  const squared = radSquare(q(scale));
  const snapshot = freezeSnapshot({
    points: {
      A: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
      B: { origin: 'given', definition: { kind: 'fixed', position: vScale(v3int(4, 0, 0), q(scale)) } },
      V: { origin: 'given', definition: { kind: 'fixed', position: vScale(v3int(2, 3, 0), q(scale)) } },
      M: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } },
    },
    sources: {},
    planes: {},
    reservedNames: [],
  });
  const facts: Claim[] = [
    { kind: 'division', point: 'M', a: reverse ? 'B' : 'A', b: reverse ? 'A' : 'B', t: reverse ? radSub(RAD_ONE, q(t)) : q(t) },
    { kind: 'length-sq', segment: ['V', 'A'], value: radMul(q('13'), squared) },
    { kind: 'length-sq', segment: ['V', 'B'], value: radMul(q('13'), squared) },
    { kind: 'length-sq', segment: ['A', 'B'], value: radMul(q('16'), squared) },
  ];
  return {
    snapshot,
    facts,
    view: {
      snapshot,
      goal: { kind: 'length-sq' as const, segment: ['M', 'V'] as const },
      points: Object.keys(snapshot.points),
      facts,
      spend: () => true,
    },
  };
}

it.each(['1/3', '2', 'sqrt(2)'])(
  'retains all four checked affine ports across signed shares and carrier reversals at scale %s',
  (scale) => {
    for (const t of ['-1/4', '1/2', '3/2'])
      for (const reverse of [false, true]) {
        const f = fixture(scale, t, reverse);
        const rows = [...metricAffineLength.backward!({ ...f.view, early: true })];
        expect(rows).toHaveLength(1);
        expect(rows[0].premises).toHaveLength(4);
        expect(rows[0].premises[0]).toEqual(f.facts[0]);
        expect(rows[0].premises.every((claim) => f.facts.includes(claim as Claim))).toBe(true);
        const checked = metricAffineLength.check(f.snapshot, rows[0].binding, rows[0].premises as Claim[])!;
        expect(checked.outputs).toEqual([
          { kind: 'length-sq', segment: ['M', 'V'], value: vLenSq(vSub(resolvePoint(f.snapshot, 'M')!, resolvePoint(f.snapshot, 'V')!)) },
        ]);
        for (let missing = 0; missing < f.facts.length; missing++) {
          const facts = f.facts.filter((_claim, at) => at !== missing);
          expect([...metricAffineLength.backward!({ ...f.view, facts, early: true })]).toEqual([]);
          expect(
            metricAffineLength.check(
              f.snapshot,
              rows[0].binding,
              (rows[0].premises as Claim[]).filter((claim) => claim !== f.facts[missing]),
            ),
          ).toBeNull();
        }
        expect(fragmentFixture(f.snapshot, rows[0].premises as Claim[], rows[0].binding, metricAffineLength).root.outputs).toEqual(
          checked.outputs,
        );
        let ticks = 0;
        expect([...metricAffineLength.backward!({ ...f.view, early: true, spend: () => ++ticks <= 0 })]).toEqual([]);
        expect(ticks).toBe(1);
      }
  },
);

it('keeps unknown foot metrics in the ordinary phase while a late checked source share reopens a closed role', async () => {
  const { createExtensibleInferenceWorkspace } = await import('../claim/inferenceWorkspace');
  const { createIncrementalSearch } = await import('../planning/incrementalSearch');
  const { liveFixtureSupports } = await import('../claim/ordinaryFixture.testSupport');
  const { replay } = await import('../claim/replay');
  const f = fixture('2', '1/2');
  const footSnapshot = freezeSnapshot({
    ...f.snapshot,
    points: {
      ...f.snapshot.points,
      H: { origin: 'given', definition: { kind: 'foot-line', point: 'V', line: ['A', 'B'] } },
      W: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 1, 0) } },
    },
  });
  const footView = { ...f.view, snapshot: footSnapshot, goal: { kind: 'length-sq' as const, segment: ['H', 'W'] as const }, facts: [] };
  expect([...metricAffineLength.backward!({ ...footView, early: true })]).toEqual([]);
  expect([...metricAffineLength.backward!(footView)].some((row) => row.binding.kind === 'metric.affine-length')).toBe(true);
  const snapshot = freezeSnapshot({
    ...f.snapshot,
    sources: Object.fromEntries(
      [...f.facts.slice(1), f.facts[0]].map((claim, at) => [
        `given:${at}`,
        { claim, origin: { kind: 'template' as const, clause: 'isolated-affine-worksheet' } },
      ]),
    ),
  });
  const declared: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: 0,
    print: 'inline',
    *propose() {},
    check(frame, binding, premises) {
      const claim = binding.kind === 'source.admit' ? frame.sources[binding.source]?.claim : undefined;
      return frame.id === snapshot.id && !premises.length && claim && holds(frame, claim) ? { outputs: [claim], introduces: [] } : null;
    },
  };
  const observed: number[] = [];
  const reading: RuleSpec = {
    ...metricAffineLength,
    *backward(view) {
      const rows = [...metricAffineLength.backward!(view)];
      observed.push(rows.length);
      yield* rows;
    },
  };
  const registry = [declared, reading],
    authority = { validate: (frame: typeof snapshot) => frame.id === snapshot.id };
  const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, authority);
  const search = createIncrementalSearch({ workspace, registry, authority, context, roots: [f.view.goal], *discover() {} });
  while (search.state() === 'running') search.resume(16);
  expect(observed).toContain(0);
  expect(observed).toContain(1);
  expect(search.roots()).toHaveLength(1);
  expect(workspace.facts[search.roots()[0]]).toMatchObject({ kind: 'length-sq', value: q('36') });
  const support = [...liveFixtureSupports(workspace, search.roots(), { depth: 16 })][0]!;
  const concrete = workspace.materialize(support);
  expect(replay(snapshot, concrete.candidate, concrete.store, registry, {}, authority, { context }).ok).toBe(true);
  expect(replay(snapshot, concrete.candidate, concrete.store, [declared], {}, authority, { context }).ok).toBe(false);
});
