import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radMul, radSquare } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { DISTANCE_READING_RULES, distanceToLine, projectionFootLine } from './distanceReadings';
import { incidenceDefinition, orthogonal } from './pilotIncidence';

const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
const source: RuleSpec = {
  id: 'source.admit',
  revision: 1,
  cost: 0,
  family: 'definition',
  chapter: 'foundations',
  print: 'inline',
  *propose(view) {
    for (const source of Object.keys(view.snapshot.sources).sort()) {
      if (!view.spend()) return;
      yield { binding: { kind: 'source.admit', source }, premises: [] };
    }
  },
  check(snapshot, binding, premises) {
    if (binding.kind !== 'source.admit' || premises.length) return null;
    const entry = snapshot.sources[binding.source];
    return entry && holds(snapshot, entry.claim) ? { outputs: [entry.claim], introduces: [] } : null;
  },
};
function fixture(t = '1/2', height = '2', scale = '1', reverse = false) {
  const l = q(scale),
    x = radMul(l, q(t)),
    y = radMul(l, q(height));
  const fixed = (x: ReturnType<typeof q>, y: ReturnType<typeof q>): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: v3(x, y, q('0')) },
  });
  const carrier = (reverse ? ['B', 'A'] : ['A', 'B']) as readonly [string, string];
  const member: Claim = { kind: 'on-line', point: 'H', line: carrier };
  const normal = orthogonal(['P', 'H'], carrier);
  const length: Claim = { kind: 'length-sq', segment: ['H', 'P'], value: radSquare(y) };
  const foot: Claim = { kind: 'foot-line', point: 'P', line: carrier, foot: 'H' };
  const snapshot = freezeSnapshot({
    points: { A: fixed(q('0'), q('0')), B: fixed(l, q('0')), P: fixed(x, y), H: fixed(x, q('0')) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  return { snapshot, carrier, member, normal, length, foot };
}
function assertObligations(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const checked = rule.check(snapshot, binding, premises);
  expect(checked).not.toBeNull();
  expect(checked!.introduces).toEqual([]);
  checked!.outputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
  premises.forEach((_, at) =>
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
    ).toBeNull(),
  );
  return checked!.outputs;
}
function seeded(snapshot: ProofSnapshot, premises: readonly Claim[]) {
  return freezeSnapshot({
    ...snapshot,
    sources: Object.fromEntries(
      premises.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'test-stated-premise' } }]),
    ),
  });
}

describe('distance readings', () => {
  it('reads reused feet with signed positions and line reversal only from both geometric premises', () => {
    for (const t of ['-2', '0', '1/3', '1', '2'])
      for (const scale of ['1/3', 'sqrt(2)'])
        for (const reverse of [false, true]) {
          const f = fixture(t, '3/2', scale, reverse);
          expect(
            assertObligations(projectionFootLine, f.snapshot, { kind: 'projection.foot-line', point: 'P', line: f.carrier, foot: 'H' }, [
              f.member,
              f.normal,
            ]),
          ).toEqual([f.foot]);
          expect(
            assertObligations(distanceToLine, f.snapshot, { kind: 'distance.to-line', point: 'P', line: f.carrier, foot: 'H' }, [
              f.foot,
              f.length,
            ]),
          ).toEqual([{ kind: 'distance-to-line-sq', point: 'P', line: f.carrier, value: f.length.value }]);
        }
  });
  it('requires both target memberships to read a perpendicular on the same supporting line', () => {
    const f = fixture('-1/2', '3'),
      snapshot = freezeSnapshot({
        ...f.snapshot,
        points: {
          ...f.snapshot.points,
          K: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
        },
      });
    const line = ['A', 'K'] as const;
    const binding = { kind: 'distance.to-line' as const, point: 'P', foot: 'H', line };
    const ends = line.map((point): Claim => ({ kind: 'on-line', point, line: f.carrier }));
    const premises = [f.foot, f.length, ...ends];
    expect(assertObligations(distanceToLine, snapshot, binding, premises)).toEqual([
      { kind: 'distance-to-line-sq', point: 'P', line, value: q('9') },
    ]);
    expect(
      distanceToLine.check(snapshot, { ...binding, line: ['P', 'K'] }, [
        f.foot,
        f.length,
        { kind: 'on-line', point: 'P', line: f.carrier },
        ends[1],
      ]),
    ).toBeNull();
  });
  it('requires actual incidence and the same semantic point in the zero branch', () => {
    for (const t of ['-1/2', '0', '1/3', '1', '3/2']) {
      const f = fixture(t, '0');
      const member: Claim = { kind: 'on-line', point: 'P', line: f.carrier };
      expect(
        assertObligations(distanceToLine, f.snapshot, { kind: 'distance.to-line', point: 'P', line: f.carrier, foot: 'P' }, [member]),
      ).toEqual([{ kind: 'distance-to-line-sq', point: 'P', line: f.carrier, value: q('0') }]);
      expect(distanceToLine.check(f.snapshot, { kind: 'distance.to-line', point: 'P', line: f.carrier, foot: 'H' }, [member])).toBeNull();
      expect(
        distanceToLine.check(f.snapshot, { kind: 'distance.to-line', point: 'P', line: f.carrier, foot: 'H' }, [f.foot, f.length]),
      ).toBeNull();
      expect(
        projectionFootLine.check(f.snapshot, { kind: 'projection.foot-line', point: 'P', line: f.carrier, foot: 'H' }, [
          f.member,
          f.normal,
        ]),
      ).toBeNull();
    }
  });
  it('fails closed on degenerate carriers, wrong foot identities and false measurements', () => {
    const f = fixture();
    for (const carrier of [
      ['A', 'A'],
      ['P', 'H'],
    ] as const) {
      expect(
        distanceToLine.check(f.snapshot, { kind: 'distance.to-line', point: 'P', line: carrier, foot: 'H' }, [f.foot, f.length]),
      ).toBeNull();
    }
    for (const value of ['0', '-1', '5'])
      expect(
        distanceToLine.check(f.snapshot, { kind: 'distance.to-line', point: 'P', line: f.carrier, foot: 'H' }, [
          f.foot,
          { ...f.length, value: q(value) },
        ]),
      ).toBeNull();
    const coincident = freezeSnapshot({ ...f.snapshot, points: { ...f.snapshot.points, B: f.snapshot.points.A } });
    expect(
      distanceToLine.check(coincident, { kind: 'distance.to-line', point: 'A', line: ['A', 'B'], foot: 'A' }, [
        { kind: 'on-line', point: 'A', line: ['A', 'B'] },
      ]),
    ).toBeNull();
    expect(
      projectionFootLine.check(f.snapshot, { kind: 'projection.foot-line', point: 'P', line: f.carrier, foot: 'A' }, [f.member, f.normal]),
    ).toBeNull();
  });
  it('finds and independently replays a complete positive reading; every producer is necessary', () => {
    const f = fixture('-1/2', '2', 'sqrt(2)');
    const snapshot = seeded(f.snapshot, [f.member, f.normal, f.length]);
    const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
    const rules = [source, ...DISTANCE_READING_RULES];
    const found = solveOrdinaryFixture({
      snapshot,
      rules,
      authority,
      context,
      root: { kind: 'distance-to-line-sq', point: 'P', line: f.carrier },
      goal: (claim) => claim.kind === 'distance-to-line-sq' && claim.point === 'P',
    });
    expect(
      found.status,
      JSON.stringify(found, (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
    ).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.cost).toBe(0);
    expect(found.proof.applications.map((app) => app.rule)).toContain('projection.foot-line');
    expect(replay(snapshot, found.candidate, found.store, rules, undefined, authority, { context }).ok).toBe(true);
    for (const app of found.proof.applications.filter((app) => app.rule === 'source.admit'))
      expect(
        replay(
          snapshot,
          { ...found.candidate, applications: found.candidate.applications.filter((id) => id !== app.id) },
          found.store,
          rules,
          undefined,
          authority,
          { context },
        ).ok,
      ).toBe(false);
    for (let missing = 0; missing < 3; missing++) {
      const incomplete = seeded(
        f.snapshot,
        [f.member, f.normal, f.length].filter((_, at) => at !== missing),
      );
      expect(
        solveOrdinaryFixture({
          snapshot: incomplete,
          rules,
          authority: { validate: (s) => s.id === incomplete.id },
          context,
          root: { kind: 'distance-to-line-sq', point: 'P', line: f.carrier },
          goal: (claim) => claim.kind === 'distance-to-line-sq' && claim.point === 'P',
        }).status,
      ).not.toBe('proved');
    }
  });
  it('replays endpoint zero from defining incidence without any zero ray and still validates source authority', () => {
    const f = fixture();
    const binding: RuleBinding = { kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'B'] } };
    const incidence = application(f.snapshot, binding, [], [{ kind: 'on-line', point: 'A', line: ['A', 'B'] }]);
    const root = application(
      f.snapshot,
      { kind: 'distance.to-line', point: 'A', line: ['B', 'A'], foot: 'A' },
      [ref(incidence)],
      [{ kind: 'distance-to-line-sq', point: 'A', line: ['B', 'A'], value: q('0') }],
    );
    const submitted = candidate([incidence, root]);
    const rules = [incidenceDefinition, distanceToLine];
    expect(
      replay(f.snapshot, submitted.candidate, submitted.store, rules, undefined, { validate: (s) => s.id === f.snapshot.id }, { context })
        .ok,
    ).toBe(true);
    expect(replay(f.snapshot, submitted.candidate, submitted.store, rules, undefined, { validate: () => false }, { context }).ok).toBe(
      false,
    );
    expect(root.outputs.map(factKey)).toHaveLength(1);
  });
  it('charges enumeration joins and stops as soon as the proposal budget expires', () => {
    const f = fixture();
    const facts = [f.member, f.normal, f.foot, f.length].map((claim) => ({ claim, key: factKey(claim) }));
    for (const rule of DISTANCE_READING_RULES) {
      expect(rule).toMatchObject({ cost: 0, family: 'definition', chapter: 'perpendicularity', print: 'inline' });
      expect([...rule.propose({ snapshot: f.snapshot, facts, spend: () => true })].length).toBeGreaterThan(0);
      for (const budget of [0, 1, 3, 8]) {
        let spent = 0;
        [...rule.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= budget })];
        expect(spent).toBeLessThanOrEqual(budget + 1);
      }
    }
  });
});
