import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radMul, radSquare, radSub } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { factKey, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { metricDivisionPair } from './divisionPair';

const context = { chapter: 'planimetry', method: 'synthetic', allowBeyondSyllabus: false } as const;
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
function fixture(t = '-1/2', u = '3/2', reverse = false, first = 'E', second = 'F', scale = '2') {
  const l = q(scale);
  const fixed = (x: ReturnType<typeof q>): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: v3(x, q('0'), q('0')) },
  });
  const points = {
    A: fixed(q('0')),
    B: fixed(l),
    E: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } } as PointRecord,
    F: { origin: 'given', definition: { kind: 'division', a: 'B', b: 'A', t: radSub(q('1'), q(u)) } } as PointRecord,
  };
  const located = (point: string): Claim =>
    point === 'A' || point === 'B'
      ? { kind: 'on-line', point, line: ['B', 'A'] }
      : point === 'E'
        ? { kind: 'division', point, a: 'A', b: 'B', t: q(t) }
        : { kind: 'division', point, a: 'B', b: 'A', t: radSub(q('1'), q(u)) };
  const base: Claim = { kind: 'length-sq', segment: ['B', 'A'], value: radSquare(l) };
  const premises = [located(first), located(second), base];
  const snapshot = freezeSnapshot({ points, planes: {}, reservedNames: [], sources: {} });
  const binding: RuleBinding = { kind: 'metric.division-pair', first, second, a: reverse ? 'B' : 'A', b: reverse ? 'A' : 'B' };
  return { snapshot, binding, premises, l };
}

describe('same-carrier division pair', () => {
  it('measures signed, exterior and endpoint shares in either carrier orientation', () => {
    for (const t of ['-2', '0', '1/3', '1', '2', 'sqrt(2)'])
      for (const u of ['-1/2', '0', '1', '3/2'])
        for (const reverse of [false, true]) {
          const f = fixture(t, u, reverse, 'E', 'F', 'sqrt(2)/3');
          const result = metricDivisionPair.check(f.snapshot, f.binding, f.premises);
          if (t === u) {
            expect(result).toBeNull();
            continue;
          }
          expect(result?.outputs).toEqual([{ kind: 'length-sq', segment: ['E', 'F'], value: radSquare(radMul(radSub(q(t), q(u)), f.l)) }]);
          expect(result!.introduces).toEqual([]);
          f.premises.forEach((_, at) =>
            expect(
              metricDivisionPair.check(
                f.snapshot,
                f.binding,
                f.premises.filter((_, i) => i !== at),
              ),
            ).toBeNull(),
          );
        }
  });
  it('uses defining membership for literal endpoints instead of requiring fake divisions', () => {
    for (const [first, second] of [
      ['A', 'F'],
      ['E', 'B'],
      ['A', 'B'],
    ])
      for (const reverse of [false, true]) {
        const f = fixture('-1/2', '3/2', reverse, first, second);
        const result = metricDivisionPair.check(f.snapshot, f.binding, f.premises);
        expect(result).not.toBeNull();
        result!.outputs.forEach((claim) => expect(holds(f.snapshot, claim)).toBe(true));
        const fake = f.premises.map((claim): Claim =>
          claim.kind === 'on-line'
            ? { kind: 'division', point: claim.point, a: 'A', b: 'B', t: q(claim.point === 'A' ? '0' : '1') }
            : claim,
        );
        expect(metricDivisionPair.check(f.snapshot, f.binding, fake)).toBeNull();
      }
  });
  it('rejects numeric collinearity without share evidence, equal-share aliases and malformed lengths', () => {
    const f = fixture();
    const incidenceOnly = f.premises.map((claim): Claim =>
      claim.kind === 'division' ? { kind: 'on-line', point: claim.point, line: ['A', 'B'] } : claim,
    );
    expect(metricDivisionPair.check(f.snapshot, f.binding, incidenceOnly)).toBeNull();
    const collapsed = fixture('1/3', '1/3');
    expect(metricDivisionPair.check(collapsed.snapshot, collapsed.binding, collapsed.premises)).toBeNull();
    for (const value of ['0', '-4', '5'])
      expect(
        metricDivisionPair.check(
          f.snapshot,
          f.binding,
          f.premises.map((claim) => (claim.kind === 'length-sq' ? { ...claim, value: q(value) } : claim)),
        ),
      ).toBeNull();
    expect(metricDivisionPair.check(f.snapshot, { ...f.binding, a: 'A', b: 'A' }, f.premises)).toBeNull();
    const coincident = freezeSnapshot({ ...f.snapshot, points: { ...f.snapshot.points, B: f.snapshot.points.A } });
    expect(metricDivisionPair.check(coincident, f.binding, f.premises)).toBeNull();
    const wrongCarrier = f.premises.map((claim): Claim =>
      claim.kind === 'division' && claim.point === 'F' ? { ...claim, a: 'A', b: 'E' } : claim,
    );
    expect(metricDivisionPair.check(f.snapshot, f.binding, wrongCarrier)).toBeNull();
  });
  it('replays real pair derivations with necessary producers and charges bounded proposal joins', () => {
    for (const [first, second] of [
      ['E', 'F'],
      ['A', 'F'],
    ]) {
      const f = fixture('-1/2', '3/2', true, first, second);
      const snapshot = freezeSnapshot({
        ...f.snapshot,
        sources: Object.fromEntries(
          f.premises.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'test-stated-premise' } }]),
        ),
      });
      const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
      const rules = [source, metricDivisionPair];
      const wanted = factKey(metricDivisionPair.check(snapshot, f.binding, f.premises)!.outputs[0]);
      const found = solveOrdinaryFixture({
        snapshot,
        rules,
        authority,
        context,
        root: { kind: 'length-sq', segment: [first, second] },
        goal: (claim) => factKey(claim) === wanted,
      });
      expect(found.status, JSON.stringify({ first, second, stats: found.stats })).toBe('proved');
      if (found.status !== 'proved') continue;
      expect(found.proof.cost).toBe(1);
      expect(replay(snapshot, found.candidate, found.store, rules, undefined, authority, { context }).ok).toBe(true);
      for (const producer of found.proof.applications.filter((app) => app.rule === 'source.admit'))
        expect(
          replay(
            snapshot,
            { ...found.candidate, applications: found.candidate.applications.filter((id) => id !== producer.id) },
            found.store,
            rules,
            undefined,
            authority,
            { context },
          ).ok,
        ).toBe(false);
      const facts = f.premises.map((claim) => ({ claim, key: factKey(claim) }));
      expect([...metricDivisionPair.propose({ snapshot, facts, spend: () => true })]).toHaveLength(1);
      for (const budget of [0, 1, 3, 6]) {
        let spent = 0;
        [...metricDivisionPair.propose({ snapshot, facts, spend: () => ++spent <= budget })];
        expect(spent).toBeLessThanOrEqual(budget + 1);
      }
    }
  });
});
