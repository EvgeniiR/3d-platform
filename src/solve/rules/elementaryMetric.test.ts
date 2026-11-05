import { describe, expect, it } from 'vitest';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact as q } from '../../math/parse';
import { radAdd, radEq, radMul, radSquare, radSub, type Rad } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { line, orthogonal } from './pilotIncidence';
import { metricPythagoras } from './pilotMetric';
import { incrementalPerpendicular, isoscelesMedianRoles } from './perpendicularInverse';
import { factShape } from '../claim/factShape';
import {
  ELEMENTARY_METRIC_RULES,
  metricDivisionLength,
  metricAffineLength,
  metricPythagorasConverse,
  metricIsoscelesAltitude,
  metricFootLineLengths,
} from './elementaryMetric';

const scales = ['1/7', '2', 'sqrt(2)', '1+sqrt(3)'];
const shares = ['-2', '-1/2', '0', '1/3', '1/2', '1', '2', 'sqrt(2)'];
const length = (a: string, b: string, value: Rad): Claim => ({ kind: 'length-sq', segment: line(a, b), value });
function fixture(scale: string, offset: string, height: string, t = '1/2') {
  const l = q(scale),
    x = radMul(l, q(offset)),
    y = radMul(l, q(height));
  const fixed = (x: Rad, y: Rad): PointRecord => ({ origin: 'given', definition: { kind: 'fixed', position: v3(x, y, q('0')) } });
  const snapshot = freezeSnapshot({
    points: {
      A: fixed(q('0'), q('0')),
      B: fixed(l, q('0')),
      V: fixed(x, y),
      P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } },
      H: { origin: 'given', definition: { kind: 'foot-line', point: 'V', line: line('A', 'B') } },
    },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const base = length('A', 'B', radSquare(l));
  const first = length('V', 'A', radAdd(radSquare(x), radSquare(y)));
  const second = length('V', 'B', radAdd(radSquare(radSub(x, l)), radSquare(y)));
  const division: Claim = { kind: 'division', point: 'P', a: 'A', b: 'B', t: q(t) };
  const foot: Claim = { kind: 'foot-line', point: 'V', line: line('A', 'B'), foot: 'H' };
  return { snapshot, base, first, second, division, foot, l, x, y };
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  for (const output of result!.outputs) expect(holds(snapshot, output), binding.kind).toBe(true);
  for (let at = 0; at < premises.length; at++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
      `${binding.kind} missing ${at}`,
    ).toBeNull();
  return result!.outputs;
}
function expectLength(outputs: readonly Claim[], a: string, b: string, value: Rad) {
  expect(outputs.map(factKey)).toContain(factKey(length(a, b, value)));
}
function proposals(rule: RuleSpec, snapshot: ProofSnapshot, claims: readonly Claim[], spend = () => true) {
  const requestedBindings: readonly RuleBinding[] | undefined =
    rule.id === 'metric.congruent-right-triangles'
      ? [{ kind: 'metric.congruent-right-triangles', first: ['V', 'A', 'B'], second: ['V', 'B', 'A'] }]
      : undefined;
  return [...rule.propose({ snapshot, facts: claims.map((claim) => ({ claim, key: factKey(claim) })), spend, requestedBindings })];
}
const context = { chapter: 'planimetry' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const };
const source: RuleSpec = {
  id: 'source.admit',
  revision: 1,
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  print: 'inline',
  *propose(view) {
    for (const source of Object.keys(view.snapshot.sources).sort()) {
      if (!view.spend()) return;
      yield { binding: { kind: 'source.admit', source }, premises: [] };
    }
  },
  check(snapshot, binding, premises) {
    if (binding.kind !== 'source.admit' || premises.length || !snapshot.sources[binding.source]) return null;
    return { outputs: [snapshot.sources[binding.source].claim], introduces: [] };
  },
};
function admit(snapshot: ProofSnapshot, claims: readonly Claim[]) {
  return freezeSnapshot({
    ...snapshot,
    sources: Object.fromEntries(
      claims.map((claim, at) => [
        String(at),
        {
          claim,
          origin: { kind: 'template' as const, clause: 'test-stated-measurement' },
        },
      ]),
    ),
  });
}

describe('elementary metric rules', () => {
  it('derives signed division lengths with reversed carriers and incidence at either endpoint', () => {
    for (const scale of scales)
      for (const t of shares)
        for (const reverse of [false, true]) {
          const f = fixture(scale, '1/3', '2', t);
          const binding: RuleBinding = { kind: 'metric.division-length', point: 'P', a: reverse ? 'B' : 'A', b: reverse ? 'A' : 'B' };
          const outputs = checked(metricDivisionLength, f.snapshot, binding, [f.division, f.base]);
          if (t !== '0') expectLength(outputs, 'A', 'P', radSquare(radMul(q(t), f.l)));
          if (t !== '1') expectLength(outputs, 'B', 'P', radSquare(radMul(radSub(q('1'), q(t)), f.l)));
          if (t === '0' || t === '1') expect(outputs).toContainEqual({ kind: 'on-line', point: 'P', line: line('A', 'B') });
          expect(outputs.filter((c) => c.kind === 'length-sq').every((c) => !radEq(c.value, q('0')))).toBe(true);
        }
    const f = fixture('2', '1/3', '1', '0');
    const endpoint: Claim = { kind: 'division', point: 'A', a: 'A', b: 'B', t: q('0') };
    const outputs = checked(metricDivisionLength, f.snapshot, { kind: 'metric.division-length', point: 'A', a: 'A', b: 'B' }, [
      endpoint,
      f.base,
    ]);
    expect(outputs.some((c) => c.kind === 'length-sq' && c.segment[0] === c.segment[1])).toBe(false);
  });
  it('uses all three measured sides for affine lengths including exterior and radical shares', () => {
    for (const scale of scales)
      for (const t of shares)
        for (const reverse of [false, true]) {
          const f = fixture(scale, '-1/3', 'sqrt(3)', t);
          const outputs = checked(
            metricAffineLength,
            f.snapshot,
            { kind: 'metric.affine-length', point: 'P', a: reverse ? 'B' : 'A', b: reverse ? 'A' : 'B', vertex: 'V' },
            [f.division, ...(reverse ? [f.second, f.first] : [f.first, f.second]), f.base],
          );
          expectLength(outputs, 'V', 'P', radAdd(radSquare(radSub(f.x, radMul(q(t), f.l))), radSquare(f.y)));
        }
  });
  it('proves the converse only from three independent positive measurements', () => {
    for (const scale of scales) {
      const f = fixture(scale, '0', 'sqrt(3)');
      const binding: RuleBinding = { kind: 'metric.pythagoras-converse', at: 'A', a: 'V', b: 'B' };
      const outputs = checked(metricPythagorasConverse, f.snapshot, binding, [f.first, f.base, f.second]);
      expect(outputs).toEqual([orthogonal(line('A', 'V'), line('A', 'B'))]);
      expect(proposals(metricPythagorasConverse, f.snapshot, [f.first, f.base])).toEqual([]);
    }
    const oblique = fixture('3', '1/2', '1');
    expect(
      metricPythagorasConverse.check(oblique.snapshot, { kind: 'metric.pythagoras-converse', at: 'V', a: 'A', b: 'B' }, [
        oblique.first,
        oblique.second,
        oblique.base,
      ]),
    ).toBeNull();
  });
  it('asks the median theorem at a foot by its position, whichever definition the point has, and at no other point', () => {
    const rows = (offset: string) => {
      const f = fixture('2', offset, '1');
      const cursor = isoscelesMedianRoles({
        goal: { kind: 'orthogonal-directions', first: ['V', 'H'], second: ['A', 'B'] },
        snapshot: () => f.snapshot,
        points: () => Object.keys(f.snapshot.points),
        spend: () => true,
      });
      const events = [];
      for (let next = cursor.next(null); !next.done; next = cursor.next(null)) events.push(next.value);
      return events;
    };
    const binding = { kind: 'metric.isosceles-altitude', vertex: 'V', a: 'A', b: 'B', midpoint: 'H' };
    expect(rows('1/2')).toMatchObject([{ kind: 'row', obligation: { binding } }]);
    expect(rows('1/3')).toEqual([]);
  });
  it('requires equal legs, the midpoint and the measured base for an isosceles altitude', () => {
    for (const scale of scales)
      for (const height of ['1/5', '2', 'sqrt(3)']) {
        const f = fixture(scale, '1/2', height);
        const outputs = checked(
          metricIsoscelesAltitude,
          f.snapshot,
          { kind: 'metric.isosceles-altitude', vertex: 'V', a: 'A', b: 'B', midpoint: 'P' },
          [f.division, f.first, f.second, f.base],
        );
        const binding = { kind: 'metric.isosceles-altitude' as const, vertex: 'V', a: 'A', b: 'B', midpoint: 'P' };
        expect(metricIsoscelesAltitude.theorem!.outputs!(binding)!.map(factShape)).toEqual(outputs.map(factShape));
        const inverseCursor = incrementalPerpendicular({
          goal: { kind: 'length-sq', segment: ['V', 'P'] },
          snapshot: () => f.snapshot,
          points: () => Object.keys(f.snapshot.points),
          spend: () => true,
        });
        const inverse = [];
        for (let next = inverseCursor.next(null); !next.done; next = inverseCursor.next(null)) inverse.push(next.value);
        const proposal = inverse.find((event) => event.kind === 'row' && event.obligation.binding.kind === binding.kind);
        expect(proposal).toMatchObject({ kind: 'row', obligation: { binding } });
        expectLength(outputs, 'V', 'P', radSquare(f.y));
        expect(outputs).toContainEqual(orthogonal(line('V', 'P'), line('A', 'B')));
      }
    for (const [offset, t] of [
      ['1/3', '1/2'],
      ['1/2', '1/3'],
    ]) {
      const f = fixture('2', offset, '1', t);
      expect(
        metricIsoscelesAltitude.check(f.snapshot, { kind: 'metric.isosceles-altitude', vertex: 'V', a: 'A', b: 'B', midpoint: 'P' }, [
          f.division,
          f.first,
          f.second,
          f.base,
        ]),
      ).toBeNull();
    }
  });
  it('recovers foot shares and heights from three measurements for interior, exterior and endpoint feet', () => {
    for (const scale of scales)
      for (const offset of shares)
        for (const reverse of [false, true]) {
          const f = fixture(scale, offset, 'sqrt(2)');
          const a = reverse ? 'B' : 'A',
            b = reverse ? 'A' : 'B';
          const outputs = checked(metricFootLineLengths, f.snapshot, { kind: 'metric.foot-line-lengths', point: 'V', a, b, foot: 'H' }, [
            f.foot,
            f.base,
            ...(reverse ? [f.second, f.first] : [f.first, f.second]),
          ]);
          expect(outputs[0]).toEqual({ kind: 'division', point: 'H', a, b, t: reverse ? radSub(q('1'), q(offset)) : q(offset) });
          expectLength(outputs, 'V', 'H', radSquare(f.y));
          expect(proposals(metricFootLineLengths, f.snapshot, [f.foot])).toEqual([]);
        }
  });
  it('represents a zero foot height by incidence without inventing a zero line', () => {
    for (const offset of ['-2', '1/3', '2']) {
      const f = fixture('sqrt(2)', offset, '0');
      const outputs = checked(
        metricFootLineLengths,
        f.snapshot,
        { kind: 'metric.foot-line-lengths', point: 'V', a: 'A', b: 'B', foot: 'H' },
        [f.foot, f.base, f.first, f.second],
      );
      expect(outputs).toContainEqual({ kind: 'on-line', point: 'V', line: line('A', 'B') });
      expect(outputs.some((c) => c.kind === 'length-sq')).toBe(false);
    }
  });
  it('rejects collinear triangle arguments and fabricated zero, negative or unequal measurements', () => {
    for (const height of ['0', '1']) {
      const f = fixture('2', '1/2', height);
      const entries: [RuleSpec, RuleBinding, Claim[]][] = [
        [
          metricAffineLength,
          { kind: 'metric.affine-length', point: 'P', a: 'A', b: 'B', vertex: 'V' },
          [f.division, f.first, f.second, f.base],
        ],
        [
          metricIsoscelesAltitude,
          { kind: 'metric.isosceles-altitude', vertex: 'V', a: 'A', b: 'B', midpoint: 'P' },
          [f.division, f.first, f.second, f.base],
        ],
      ];
      for (const [rule, binding, premises] of entries) {
        if (height === '0') expect(rule.check(f.snapshot, binding, premises)).toBeNull();
        for (const value of ['0', '-1', '37'])
          for (let at = 1; at < premises.length; at++) {
            const forged = premises.map((c, i) => (c.kind === 'length-sq' && i === at ? { ...c, value: q(value) } : c));
            expect(rule.check(f.snapshot, binding, forged)).toBeNull();
          }
      }
    }
  });
  it('enumerates established carriers with charged joins and stops immediately on exhausted budgets', () => {
    const f = fixture('2', '1/2', '1/2');
    const claims = [f.division, f.foot, f.base, f.first, f.second, orthogonal(['V', 'A'], ['V', 'B'])];
    for (const rule of ELEMENTARY_METRIC_RULES) {
      expect(rule).toMatchObject({ family: 'planimetry', chapter: 'planimetry', print: 'step', cost: rule === metricAffineLength ? 2 : 1 });
      expect(proposals(rule, f.snapshot, claims).length).toBeGreaterThan(0);
      for (const budget of [0, 1, 3, 8, 20]) {
        let spent = 0;
        proposals(rule, f.snapshot, claims, () => ++spent <= budget);
        expect(spent).toBeLessThanOrEqual(budget + 1);
      }
    }
  });
  it('replays each elementary rule with all of its independent producers', () => {
    const f = fixture('sqrt(2)', '1/2', '1/2');
    const cases: [RuleSpec, Claim[], Claim][] = [
      [metricDivisionLength, [f.division, f.base], length('A', 'P', q('1/2'))],
      [metricAffineLength, [f.division, f.first, f.second, f.base], length('V', 'P', q('1/2'))],
      [metricPythagorasConverse, [f.first, f.second, f.base], orthogonal(line('V', 'A'), line('V', 'B'))],
      [metricIsoscelesAltitude, [f.division, f.first, f.second, f.base], length('V', 'P', q('1/2'))],
      [metricFootLineLengths, [f.foot, f.base, f.first, f.second], length('V', 'H', q('1/2'))],
    ];
    for (const [rule, premises, goal] of cases) {
      const snapshot = admit(f.snapshot, premises),
        rules = [source, rule];
      const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
      const found = solveOrdinaryFixture({
        snapshot,
        rules,
        authority,
        context,
        root: goal,
        goal: (claim) => factKey(claim) === factKey(goal),
      });
      expect(found.status, rule.id).toBe('proved');
      if (found.status !== 'proved') continue;
      expect(found.proof.cost).toBe(rule.cost);
      expect(found.proof.applications.filter((app) => app.rule === 'source.admit')).toHaveLength(premises.length);
      expect(replay(snapshot, found.candidate, found.store, rules, undefined, authority, { context }).ok).toBe(true);
      for (const producer of found.proof.applications.filter((app) => app.rule === 'source.admit')) {
        const candidate = { ...found.candidate, applications: found.candidate.applications.filter((id) => id !== producer.id) };
        expect(replay(snapshot, candidate, found.store, rules, undefined, authority, { context }).ok).toBe(false);
      }
    }
  });
  it('replays each measurement producer and cannot bootstrap a Pythagoras/converse cycle', () => {
    const f = fixture('sqrt(2)', '0', '3');
    const rules = [source, metricPythagoras, metricPythagorasConverse];
    const snapshot = admit(f.snapshot, [f.first, f.base, f.second]);
    const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
    const root = orthogonal(line('A', 'V'), line('A', 'B'));
    const goal = (claim: Claim) => factKey(claim) === factKey(root);
    const found = solveOrdinaryFixture({ snapshot, rules, authority, context, root, goal });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.cost).toBe(1);
    expect(replay(snapshot, found.candidate, found.store, rules, undefined, authority, { context }).ok).toBe(true);
    for (const producer of found.proof.applications.filter((app) => app.rule === 'source.admit')) {
      const candidate = { ...found.candidate, applications: found.candidate.applications.filter((id) => id !== producer.id) };
      expect(replay(snapshot, candidate, found.store, rules, undefined, authority, { context }).ok).toBe(false);
    }
    const missing = admit(f.snapshot, [f.first, f.base]);
    expect(
      solveOrdinaryFixture({ snapshot: missing, rules, authority: { validate: (actual) => actual.id === missing.id }, context, root, goal })
        .status,
    ).not.toBe('proved');
    const footOnly = admit(f.snapshot, [f.foot]);
    const points = Object.keys(footOnly.points);
    for (let first = 0; first < points.length; first++)
      for (let second = first + 1; second < points.length; second++) {
        const root = { kind: 'length-sq' as const, segment: line(points[first], points[second]) };
        expect(
          solveOrdinaryFixture({
            snapshot: footOnly,
            rules: [source, ...ELEMENTARY_METRIC_RULES, metricPythagoras],
            authority: { validate: (actual) => actual.id === footOnly.id },
            context,
            root,
            goal: (claim) => claim.kind === 'length-sq',
          }).status,
        ).not.toBe('proved');
      }
  });
});
