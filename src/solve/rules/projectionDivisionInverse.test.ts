/** Original projection correspondence requests consume checked signed shares, including source carriers written backwards. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { v3int, vScale } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, ProofSnapshot } from '../claim/types';
import type { IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';
import { projectedDivisionLengthRoles, projectionDivisionInverse } from './projectionDivisionInverse';
import { projectionDivision } from './projectionDivision';

function fixture(t: string, identity = false) {
  const snapshot = freezeSnapshot({
    points: {
      O: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
      C: { origin: 'given', definition: { kind: 'fixed', position: v3int(4, 0, 0) } },
      D: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 2, 0) } },
      A: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 0, 3) } },
      B: { origin: 'given', definition: { kind: 'fixed', position: v3int(4, 0, 3) } },
      P: { origin: 'given', definition: { kind: 'division', a: identity ? 'O' : 'A', b: 'B', t: q(t) } },
      Q: { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'P', line: ['O', 'C'] } },
    },
    planes: { base: { triple: ['O', 'C', 'D'] } },
    sources: {},
    reservedNames: [],
  });
  const goal: ClaimPattern = { kind: 'division', point: 'Q', a: 'O', b: 'C', t: q(t) };
  return { snapshot, goal };
}
function rows(snapshot: ProofSnapshot, goal: ClaimPattern, facts: Claim[], spend = () => true) {
  const view: IncrementalGeometryView = {
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    goal,
    facts: () => facts,
    factsOfKinds: (...kinds) => facts.filter((claim) => kinds.includes(claim.kind)),
    spend,
  };
  const cursor = projectionDivisionInverse(view),
    events: IncrementalGeometryEvent[] = [];
  let step = cursor.next();
  while (!step.done) {
    events.push(step.value);
    step = cursor.next(null);
  }
  return events.filter((event): event is Extract<IncrementalGeometryEvent, { kind: 'row' }> => event.kind === 'row');
}
it.each(['-1/4', '0', '1/3', '1/2', '1', '3/2'])(
  'requests all three original projection correspondences for checked source share %s',
  (t) => {
    const f = fixture(t);
    for (const reversed of [false, true]) {
      const division: Claim = {
        kind: 'division',
        point: 'P',
        a: reversed ? 'B' : 'A',
        b: reversed ? 'A' : 'B',
        t: reversed ? radSub(RAD_ONE, q(t)) : q(t),
      };
      let ticks = 0;
      const foot: Claim = { kind: 'foot-plane', point: 'P', foot: 'Q', plane: 'base' };
      const found = rows(f.snapshot, f.goal, [division, foot], () => ++ticks % 2 !== 0);
      expect(found).toEqual(rows(f.snapshot, f.goal, [division, foot]));
      expect(found).toHaveLength(1);
      const row = found[0].obligation,
        premises = row.premises as Claim[];
      expect(premises).toHaveLength(4);
      expect(premises[0]).toEqual(division);
      expect(premises.filter((claim) => claim.kind === 'foot-plane')).toHaveLength(3);
      expect(premises.every((claim) => holds(f.snapshot, claim))).toBe(true);
      const checked = projectionDivision.check(f.snapshot, row.binding, premises);
      const output = checked?.outputs[0];
      expect(output?.kind === 'division' && radEq(output.t, q(t))).toBe(true);
      for (let at = 0; at < premises.length; at++)
        expect(
          projectionDivision.check(
            f.snapshot,
            row.binding,
            premises.filter((_claim, index) => at !== index),
          ),
        ).toBeNull();
    }
  },
);
it('requires the actual source division and preserves an identity foot as membership instead of a zero normal', () => {
  const f = fixture('1/3', true);
  const division: Claim = { kind: 'division', point: 'P', a: 'O', b: 'B', t: q('1/3') };
  expect(rows(f.snapshot, f.goal, [])).toEqual([]);
  expect(rows(f.snapshot, f.goal, [division])).toEqual([]);
  const foot: Claim = { kind: 'foot-plane', point: 'P', foot: 'Q', plane: 'base' };
  const row = rows(f.snapshot, f.goal, [division, foot])[0].obligation;
  expect(row.premises.filter((claim) => claim.kind === 'in-plane')).toEqual([{ kind: 'in-plane', point: 'O', plane: 'base' }]);
  expect(projectionDivision.check(f.snapshot, row.binding, row.premises as Claim[])?.outputs[0]).toEqual(f.goal);
  const arbitrary = freezeSnapshot({
    ...f.snapshot,
    points: { ...f.snapshot.points, Q: { origin: 'given', definition: { kind: 'fixed', position: v3int(2, 0, 0) } } },
  });
  expect(rows(arbitrary, f.goal, [division, foot])).toEqual([]);
  const stated = freezeSnapshot({
    ...f.snapshot,
    points: { ...f.snapshot.points, Q: { origin: 'given', definition: { kind: 'fixed', position: resolvePoint(f.snapshot, 'Q')! } } },
  });
  expect(rows(stated, f.goal, [division])).toEqual([]);
  const given = rows(stated, f.goal, [division, foot]);
  expect(given).toHaveLength(1);
  expect(projectionDivision.check(stated, given[0].obligation.binding, given[0].obligation.premises as Claim[])?.outputs[0]).toEqual(
    f.goal,
  );
});

it('does not subscribe unrelated division goals to source-share changes before a foot role exists', () => {
  const f = fixture('1/3');
  const readKinds: string[][] = [];
  const cursor = projectionDivisionInverse({
    snapshot: () => f.snapshot,
    points: () => Object.keys(f.snapshot.points),
    goal: f.goal,
    spend: () => true,
    factsOfKinds: (...kinds) => {
      readKinds.push([...kinds]);
      return [];
    },
  });
  expect(cursor.next().done).toBe(true);
  expect(readKinds).toEqual([['foot-plane']]);
});

it.each(['-1/4', '1/3', '1/2', '3/2'])(
  'opens projected subsegment metrics from the checked source share %s with original full bundles',
  async (t) => {
    const { metricDivisionLength } = await import('./elementaryMetric');
    const { fragmentFixture } = await import('../templates/dihedralRealization.testSupport');
    for (const scale of ['1/3', '1', 'sqrt(2)'])
      for (const reversed of [false, true]) {
        const unscaled = fixture(t);
        const original = {
          ...unscaled,
          snapshot: freezeSnapshot({
            ...unscaled.snapshot,
            points: Object.fromEntries(
              Object.entries(unscaled.snapshot.points).map(([point, record]) => [
                point,
                record.definition.kind === 'fixed'
                  ? { ...record, definition: { kind: 'fixed' as const, position: vScale(record.definition.position, q(scale)) } }
                  : record,
              ]),
            ),
          }),
        };
        const f = {
          ...original,
          snapshot: freezeSnapshot({
            ...original.snapshot,
            points: {
              ...original.snapshot.points,
              Q: { origin: 'given', definition: { kind: 'fixed', position: resolvePoint(original.snapshot, 'Q')! } },
            },
          }),
        };
        const source: Claim = {
          kind: 'division',
          point: 'P',
          a: reversed ? 'B' : 'A',
          b: reversed ? 'A' : 'B',
          t: reversed ? radSub(RAD_ONE, q(t)) : q(t),
        };
        const anchor: Claim = { kind: 'foot-plane', point: 'P', foot: 'Q', plane: 'base' };
        const collect = (facts: Claim[], pause = false) => {
          let ticks = 0;
          const cursor = projectedDivisionLengthRoles({
            snapshot: () => f.snapshot,
            points: () => Object.keys(f.snapshot.points),
            goal: { kind: 'length-sq', segment: ['Q', 'O'] },
            factsOfKinds: (...kinds) => facts.filter((fact) => kinds.includes(fact.kind)),
            spend: () => !pause || ++ticks % 2 !== 0,
          });
          const rows: Extract<IncrementalGeometryEvent, { kind: 'row' }>[] = [];
          for (let step = cursor.next(); !step.done; step = cursor.next(null)) if (step.value.kind === 'row') rows.push(step.value);
          return rows;
        };
        expect(collect([])).toEqual([]);
        expect(collect([anchor])).toEqual([]);
        expect(collect([source])).toEqual([]);
        const events = collect([source, anchor]);
        expect(collect([source, anchor], true)).toEqual(events);
        expect(events).toHaveLength(1);
        const numeric = events[0].obligation;
        expect(numeric.premises[0].kind).toBe('division');
        const children = rows(f.snapshot, numeric.premises[0], [source, anchor]);
        expect(children).toHaveLength(1);
        const projection = children[0].obligation;
        expect(projection.binding.kind).toBe('projection.division');
        expect(numeric.binding.kind).toBe('metric.division-length');
        const ports = projection.premises as Claim[];
        for (let at = 0; at < ports.length; at++)
          expect(
            projectionDivision.check(
              f.snapshot,
              projection.binding,
              ports.filter((_claim, index) => index !== at),
            ),
          ).toBeNull();
        const projected = fragmentFixture(f.snapshot, ports, projection.binding, projectionDivision).proof;
        expect(projected.applications.at(-1)?.outputs).toHaveLength(1);
        const inputs = numeric.premises.map((claim) =>
          claim.kind === 'length-sq' ? { ...claim, value: radMul(q('16'), radSquare(q(scale))) } : claim,
        ) as Claim[];
        const result = metricDivisionLength.check(f.snapshot, numeric.binding, inputs)!;
        expect(result.outputs).toHaveLength(2);
        for (let at = 0; at < inputs.length; at++)
          expect(
            metricDivisionLength.check(
              f.snapshot,
              numeric.binding,
              inputs.filter((_claim, index) => index !== at),
            ),
          ).toBeNull();
        expect(fragmentFixture(f.snapshot, inputs, numeric.binding, metricDivisionLength).proof.applications.at(-1)?.outputs).toEqual(
          result.outputs,
        );
      }
  },
);

it('reopens the demanded projected length when its checked source share arrives after the foot', async () => {
  const { createExtensibleInferenceWorkspace } = await import('../claim/inferenceWorkspace');
  const { createIncrementalSearch } = await import('../planning/incrementalSearch');
  const { liveFixtureSupports } = await import('../claim/ordinaryFixture.testSupport');
  const { replay } = await import('../claim/replay');
  const { metricDivisionLength } = await import('./elementaryMetric');
  const { incrementalMeasures } = await import('./incrementalMeasures');
  const original = fixture('1/3');
  const inputs: Claim[] = [
    { kind: 'length-sq', segment: ['O', 'C'], value: q('16') },
    { kind: 'foot-plane', point: 'P', foot: 'Q', plane: 'base' },
    { kind: 'foot-plane', point: 'A', foot: 'O', plane: 'base' },
    { kind: 'foot-plane', point: 'B', foot: 'C', plane: 'base' },
    { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('1/3') },
  ];
  const snapshot = freezeSnapshot({
    ...original.snapshot,
    points: {
      ...original.snapshot.points,
      Q: { origin: 'given', definition: { kind: 'fixed', position: resolvePoint(original.snapshot, 'Q')! } },
    },
    sources: Object.fromEntries(
      inputs.map((claim, at) => [`given:${at}`, { claim, origin: { kind: 'template' as const, clause: 'isolated-projected-length' } }]),
    ),
  });
  const declared: import('../claim/types').RuleSpec = {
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
  // Isolate the new demand role; all inference and replay still use the unchanged original checkers.
  const projection = {
    ...projectionDivision,
    theorem: { ...projectionDivision.theorem!, inverse: projectionDivisionInverse, forwardFacts: undefined },
  };
  const registry = [declared, projection, metricDivisionLength];
  const authority = { validate: (frame: ProofSnapshot) => frame.id === snapshot.id };
  const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, authority);
  const sourceSeen: boolean[] = [];
  const search = createIncrementalSearch({
    workspace,
    registry,
    authority,
    context,
    roots: [{ kind: 'length-sq', segment: ['O', 'Q'] }],
    *discover(view) {
      sourceSeen.push((view.factsOfKinds?.('division') ?? []).some((claim) => claim.kind === 'division' && claim.point === 'P'));
      yield* incrementalMeasures(view);
    },
  });
  while (search.state() === 'running') search.resume(16);
  expect(search.state()).toBe('closed');
  expect(sourceSeen).toContain(false);
  expect(sourceSeen).toContain(true);
  expect(search.roots()).toHaveLength(1);
  expect(workspace.facts[search.roots()[0]]).toMatchObject({ kind: 'length-sq', value: q('16/9') });
  const support = [...liveFixtureSupports(workspace, search.roots(), { depth: 16 })][0]!;
  const concrete = workspace.materialize(support);
  expect(replay(snapshot, concrete.candidate, concrete.store, registry, {}, authority, { context }).ok).toBe(true);
  expect(
    replay(
      snapshot,
      concrete.candidate,
      concrete.store,
      registry.filter((rule) => rule.id !== 'projection.division'),
      {},
      authority,
      { context },
    ).ok,
  ).toBe(false);
});
