import { describe, expect, it } from 'vitest';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { replay } from '../claim/replay';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec, Triple } from '../claim/types';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radAdd, radEq, radDiv, radMul, radSquare, radSub } from '../../math/rad';
import { v3, vScale } from '../../math/vec3';
import { line, orthogonal } from './pilotIncidence';
import { regularSideAltitude } from './regularMetric';
import {
  areaBaseAltitude,
  areaEdgeScale,
  areaEquilateral,
  areaHeron,
  areaIsosceles,
  areaRightTriangle,
  TRIANGLE_AREA_RULES,
} from './triangleArea';

const orders: Triple[] = [
  ['A', 'B', 'C'],
  ['A', 'C', 'B'],
  ['B', 'A', 'C'],
  ['B', 'C', 'A'],
  ['C', 'A', 'B'],
  ['C', 'B', 'A'],
];
function fixture(x: string, y: string, t?: string) {
  const fixed = (x: string, y: string): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: v3(q(x), q(y), q('0')) },
  });
  const points: Record<string, PointRecord> = { A: fixed('0', '0'), B: fixed(x, '0'), C: fixed('0', y) };
  if (t !== undefined) points.P = { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } };
  const snapshot = freezeSnapshot({ points, planes: { requested: { triple: ['A', 'B', 'C'] } }, sources: {}, reservedNames: [] });
  const xx = radSquare(q(x)),
    yy = radSquare(q(y));
  const lengths: Claim[] = [
    { kind: 'length-sq', segment: line('A', 'B'), value: xx },
    { kind: 'length-sq', segment: line('A', 'C'), value: yy },
    { kind: 'length-sq', segment: line('B', 'C'), value: radAdd(xx, yy) },
  ];
  return { snapshot, lengths, expected: radMul(q('1/4'), radMul(xx, yy)) };
}
function equilateralFixture(scale: string) {
  const positions = [v3(q('0'), q('0'), q('0')), v3(q('1'), q('0'), q('0')), v3(q('1/2'), q('sqrt(3)/2'), q('0'))];
  const triangle: Triple = ['A', 'B', 'C'];
  const points: Record<string, PointRecord> = Object.fromEntries(
    triangle.map((id, at) => [
      id,
      {
        origin: 'given',
        definition: { kind: 'fixed', position: vScale(positions[at], q(scale)) },
      },
    ]),
  );
  const squaredSide = radSquare(q(scale));
  const lengths: Claim[] = triangle.map((a, at) => ({
    kind: 'length-sq',
    segment: line(a, triangle[(at + 1) % 3]),
    value: squaredSide,
  }));
  const sources = Object.fromEntries(
    lengths.map((claim, at) => [
      `edge-${at}`,
      {
        claim,
        origin: { kind: 'template' as const, clause: 'test-stated-side' },
      },
    ]),
  );
  const snapshot = freezeSnapshot({ points, planes: { requested: { triple: triangle } }, sources, reservedNames: [] });
  return { snapshot, lengths, expected: radMul(q('3/16'), radSquare(squaredSide)) };
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  for (const claim of result!.outputs) expect(holds(snapshot, claim), binding.kind).toBe(true);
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
function side(facts: readonly Claim[], a: string, b: string) {
  return facts.find((claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: line(a, b) }))!;
}

describe('exact triangle area rules', () => {
  it('uses a proved equality with either measured isosceles leg', () => {
    const { snapshot, lengths, expected } = fixture('3', '3');
    const base = side(lengths, 'B', 'C');
    const equality: Claim = { kind: 'equal-length', first: ['C', 'A'], second: ['A', 'B'] };
    for (const triangle of orders)
      for (const endpoint of ['B', 'C']) {
        const binding = { kind: 'area.isosceles', triangle, vertex: 'A' } as const;
        const [area] = checked(areaIsosceles, snapshot, binding, [base, side(lengths, 'A', endpoint), equality]);
        expect(area).toEqual({ kind: 'triangle-area-sq', triangle, value: expected });
      }
  });

  it('derives equilateral area from all three measured sides over rational/radical scales and vertex orders', () => {
    expect(TRIANGLE_AREA_RULES).toContain(areaEquilateral);
    expect(areaEquilateral).toMatchObject({ family: 'planimetry', chapter: 'planimetry', cost: 1, print: 'step' });
    for (const scale of ['1/11', '1', '13/2', 'sqrt(2)', '1+sqrt(3)'])
      for (const triangle of orders) {
        const f = equilateralFixture(scale),
          [a, b, c] = triangle;
        const premises = [side(f.lengths, a, b), side(f.lengths, b, c), side(f.lengths, c, a)];
        const [output] = checked(areaEquilateral, f.snapshot, { kind: 'area.equilateral', triangle }, premises);
        expect(output.kind).toBe('triangle-area-sq');
        if (output.kind === 'triangle-area-sq') expect(radEq(output.value, f.expected)).toBe(true);
        const [heron] = checked(areaHeron, f.snapshot, { kind: 'area.heron', triangle }, premises);
        expect(factKey(output)).toBe(factKey(heron));
      }
  });
  it('requires distinct positive equal measured side premises even when the coordinates are equilateral', () => {
    const f = equilateralFixture('2'),
      binding: RuleBinding = { kind: 'area.equilateral', triangle: ['A', 'B', 'C'] };
    for (let at = 0; at < 3; at++)
      for (const value of ['0', '-4', '5']) {
        const premises = f.lengths.map((claim, index) =>
          index === at && claim.kind === 'length-sq' ? { ...claim, value: q(value) } : claim,
        );
        expect(areaEquilateral.check(f.snapshot, binding, premises)).toBeNull();
        expect([
          ...areaEquilateral.propose({
            snapshot: f.snapshot,
            facts: premises.map((claim) => ({ claim, key: factKey(claim) })),
            spend: () => true,
          }),
        ]).toEqual([]);
      }
    expect(areaEquilateral.check(f.snapshot, binding, [f.lengths[0], f.lengths[0], f.lengths[2]])).toBeNull();
    expect(areaEquilateral.check(f.snapshot, { ...binding, triangle: ['A', 'B', 'B'] }, f.lengths)).toBeNull();
    const unequal = fixture('3', '4');
    const truthful = [side(unequal.lengths, 'A', 'B'), side(unequal.lengths, 'B', 'C'), side(unequal.lengths, 'C', 'A')];
    expect(truthful.every((claim) => holds(unequal.snapshot, claim))).toBe(true);
    expect(areaEquilateral.check(unequal.snapshot, binding, truthful)).toBeNull();
    const collinear = freezeSnapshot({
      ...f.snapshot,
      points: {
        ...f.snapshot.points,
        C: {
          origin: 'given',
          definition: { kind: 'fixed', position: v3(q('4'), q('0'), q('0')) },
        },
      },
    });
    expect(areaEquilateral.check(collinear, binding, f.lengths)).toBeNull();
  });
  it('only proposes the equilateral theorem for requested carriers with all three equal measurements within its budget', () => {
    const f = equilateralFixture('sqrt(2)');
    const facts = f.lengths.map((claim) => ({ claim, key: factKey(claim) }));
    expect([...areaEquilateral.propose({ snapshot: f.snapshot, facts, spend: () => true })]).toHaveLength(1);
    for (let at = 0; at < facts.length; at++)
      expect([
        ...areaEquilateral.propose({
          snapshot: f.snapshot,
          facts: facts.filter((_, i) => i !== at),
          spend: () => true,
        }),
      ]).toEqual([]);
    const unrequested = freezeSnapshot({ ...f.snapshot, planes: {} });
    expect([...areaEquilateral.propose({ snapshot: unrequested, facts, spend: () => true })]).toEqual([]);
    for (const budget of [0, 1]) {
      let spent = 0;
      expect([...areaEquilateral.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= budget })]).toEqual([]);
      expect(spent).toBeLessThanOrEqual(budget + 1);
    }
  });
  it('prefers the elementary equilateral argument to Heron and independently replays all three measurement producers', () => {
    const f = equilateralFixture('1+sqrt(3)'),
      snapshot = f.snapshot;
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
      check(actual, binding, premises) {
        if (binding.kind !== 'source.admit' || premises.length || !actual.sources[binding.source]) return null;
        return { outputs: [actual.sources[binding.source].claim], introduces: [] };
      },
    };
    const rules = [source, areaHeron, areaEquilateral];
    const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
    const context = { chapter: 'planimetry' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const };
    const found = solveOrdinaryFixture({
      snapshot,
      rules,
      authority,
      context,
      root: { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'] },
      goal: (claim) => claim.kind === 'triangle-area-sq',
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.cost).toBe(1);
    expect(found.store[found.candidate.root.app].rule).toBe('area.equilateral');
    const producers = found.proof.applications.filter((app) => app.rule === 'source.admit');
    expect(producers).toHaveLength(3);
    expect(replay(snapshot, found.candidate, found.store, rules, undefined, authority, { context }).ok).toBe(true);
    for (const producer of producers) {
      const missing = { ...found.candidate, applications: found.candidate.applications.filter((id) => id !== producer.id) };
      expect(replay(snapshot, missing, found.store, rules, undefined, authority, { context }).ok).toBe(false);
    }
  });
  it('agrees for both right-triangle and Heron arguments over independent rational/radical legs and every vertex order', () => {
    for (const x of ['1/11', '1', '13/2', 'sqrt(2)', '1+sqrt(3)'])
      for (const y of ['1/7', '2', '19', 'sqrt(3)', '2+sqrt(2)'])
        for (const triangle of orders) {
          const f = fixture(x, y),
            [a, b, c] = triangle;
          const [p, r] = triangle.filter((id) => id !== 'A');
          const right = checked(areaRightTriangle, f.snapshot, { kind: 'area.right-triangle', triangle, rightVertex: 'A' }, [
            orthogonal(line('A', p), line('A', r)),
            side(f.lengths, 'A', p),
            side(f.lengths, 'A', r),
          ])[0];
          const heron = checked(areaHeron, f.snapshot, { kind: 'area.heron', triangle }, [
            side(f.lengths, a, b),
            side(f.lengths, b, c),
            side(f.lengths, c, a),
          ])[0];
          expect(right.kind).toBe('triangle-area-sq');
          if (right.kind === 'triangle-area-sq') expect(radEq(right.value, f.expected)).toBe(true);
          expect(factKey(heron)).toBe(factKey(right));
        }
  });
  it('uses all three sides for non-right triangles with rational and radical offsets', () => {
    for (const x of ['1/5', '2', 'sqrt(2)'])
      for (const y of ['1/9', '3', 'sqrt(3)'])
        for (const u of ['-3', '1/7', '1+sqrt(2)'])
          for (const triangle of orders) {
            const f = fixture(x, y);
            const snapshot = freezeSnapshot({
              ...f.snapshot,
              points: {
                ...f.snapshot.points,
                C: {
                  origin: 'given',
                  definition: { kind: 'fixed', position: v3(q(u), q(y), q('0')) },
                },
              },
            });
            const lengths: Claim[] = [
              f.lengths[0],
              { kind: 'length-sq', segment: ['A', 'C'], value: radAdd(radSquare(q(u)), radSquare(q(y))) },
              { kind: 'length-sq', segment: ['B', 'C'], value: radAdd(radSquare(radSub(q(x), q(u))), radSquare(q(y))) },
            ];
            const [a, b, c] = triangle;
            const [out] = checked(areaHeron, snapshot, { kind: 'area.heron', triangle }, [
              side(lengths, a, b),
              side(lengths, b, c),
              side(lengths, c, a),
            ]);
            if (out.kind !== 'triangle-area-sq') throw new Error('Expected area square');
            expect(radEq(out.value, f.expected)).toBe(true);
          }
  });
  it('measures from a proved altitude with interior, endpoint and exterior feet over a rational/radical grid', () => {
    for (const x of ['1/5', '2', 'sqrt(2)'])
      for (const y of ['1/9', '3', 'sqrt(3)'])
        for (const u of ['-3', '0', '1/7', '2', '1+sqrt(2)'])
          for (const triangle of orders) {
            const f = fixture(x, y);
            const snapshot = freezeSnapshot({
              ...f.snapshot,
              points: {
                ...f.snapshot.points,
                C: { origin: 'given', definition: { kind: 'fixed', position: v3(q(u), q(y), q('0')) } },
                P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: radDiv(q(u), q(x))! } },
              },
            });
            const base = line('A', 'B');
            const premises: Claim[] = [
              { kind: 'on-line', point: 'P', line: base },
              orthogonal(line('C', 'P'), base),
              f.lengths[0],
              { kind: 'length-sq', segment: line('C', 'P'), value: radSquare(q(y)) },
            ];
            const binding: RuleBinding = { kind: 'area.base-altitude', triangle, vertex: 'C', foot: 'P' };
            const [output] = checked(areaBaseAltitude, snapshot, binding, premises);
            if (output.kind !== 'triangle-area-sq') throw new Error('Expected area square');
            expect(radEq(output.value, f.expected)).toBe(true);
            const misplaced = freezeSnapshot({
              ...snapshot,
              points: {
                ...snapshot.points,
                P: {
                  origin: 'given',
                  definition: { kind: 'division', a: 'A', b: 'B', t: q('100') },
                },
              },
            });
            expect(areaBaseAltitude.check(misplaced, binding, premises)).toBeNull();
          }
  });
  it('derives hexagonal prism base area from its exterior altitude without a missing diagonal', () => {
    for (const scale of ['1/7', '2', 'sqrt(2)', '1+sqrt(3)']) {
      const coordinates = [
        ['0', '0'],
        ['1', '0'],
        ['3/2', 'sqrt(3)/2'],
        ['1', 'sqrt(3)'],
        ['0', 'sqrt(3)'],
        ['-1/2', 'sqrt(3)/2'],
      ];
      const cycle = ['A', 'B', 'C', 'D', 'E', 'F'];
      const points: Record<string, PointRecord> = Object.fromEntries(
        coordinates.map(([x, y], at) => [
          cycle[at],
          {
            origin: 'given',
            definition: { kind: 'fixed', position: vScale(v3(q(x), q(y), q('0')), q(scale)) },
          },
        ]),
      );
      points.H = { origin: 'given', definition: { kind: 'division', a: 'B', b: 'C', t: q('-1/2') } };
      const snapshot = freezeSnapshot({ points, planes: { base: { triple: ['A', 'B', 'C'] } }, sources: {}, reservedNames: [] });
      const membership: Claim = { kind: 'on-line', point: 'H', line: line('B', 'C') };
      const side: Claim = { kind: 'length-sq', segment: line('B', 'C'), value: radSquare(q(scale)) };
      const [perpendicular, height] = checked(
        regularSideAltitude,
        snapshot,
        {
          kind: 'regular.side-altitude',
          cycle,
          vertex: 'A',
          side: line('B', 'C'),
          foot: 'H',
        },
        [{ kind: 'regular-polygon', cycle }, { kind: 'division', point: 'H', a: 'B', b: 'C', t: q('-1/2') }, membership, side],
      );
      const [output] = checked(
        areaBaseAltitude,
        snapshot,
        { kind: 'area.base-altitude', triangle: ['A', 'B', 'C'], vertex: 'A', foot: 'H' },
        [membership, perpendicular, side, height],
      );
      if (output.kind !== 'triangle-area-sq') throw new Error('Expected area square');
      expect(radEq(output.value, radMul(q('3/16'), radSquare(radSquare(q(scale)))))).toBe(true);
      expect(areaHeron.check(snapshot, { kind: 'area.heron', triangle: ['A', 'B', 'C'] }, [side])).toBeNull();
    }
  });
  it('scales both endpoint subtriangles for signed, endpoint and external division shares', () => {
    for (const x of ['1/3', '5', 'sqrt(2)'])
      for (const y of ['1/7', 'sqrt(3)'])
        for (const t of ['-3', '-1/2', '0', '1/3', '1/2', '1', 'sqrt(2)', '7/2']) {
          const f = fixture(x, y, t);
          const division: Claim = { kind: 'division', point: 'P', a: 'A', b: 'B', t: q(t) };
          const metric: Claim = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: f.expected };
          const binding: RuleBinding = { kind: 'area.edge-scale', fixed: 'C', a: 'A', b: 'B', point: 'P' };
          const output = checked(areaEdgeScale, f.snapshot, binding, [division, metric]);
          expect(output).toHaveLength(2);
          for (let at = 0; at < 2; at++) {
            const claim = output[at];
            if (claim.kind !== 'triangle-area-sq') throw new Error('Expected area square');
            const share = at ? radSub(RAD_ONE, q(t)) : q(t);
            expect(radEq(claim.value, radMul(radSquare(share), f.expected))).toBe(true);
          }
          const reversed: Claim = { ...division, a: 'B', b: 'A', t: radSub(RAD_ONE, q(t)) };
          expect(checked(areaEdgeScale, f.snapshot, binding, [reversed, metric])).toEqual(output);
          const swapped = checked(areaEdgeScale, f.snapshot, { ...binding, a: 'B', b: 'A' }, [division, metric]);
          expect(swapped.map(factKey)).toEqual([...output].reverse().map(factKey));
        }
  });
  it('rejects zero-area and false/negative side premises rather than using coordinates as a missing theorem', () => {
    const f = fixture('3', '4');
    const binding: RuleBinding = { kind: 'area.heron', triangle: ['A', 'B', 'C'] };
    for (const value of ['0', '-9', '10'])
      expect(
        areaHeron.check(f.snapshot, binding, [{ kind: 'length-sq', segment: line('A', 'B'), value: q(value) }, f.lengths[2], f.lengths[1]]),
      ).toBeNull();
    const collinear = freezeSnapshot({
      ...f.snapshot,
      points: { ...f.snapshot.points, C: { origin: 'given', definition: { kind: 'fixed', position: v3(q('7'), q('0'), q('0')) } } },
    });
    expect(
      areaHeron.check(collinear, binding, [
        { kind: 'length-sq', segment: ['A', 'B'], value: q('9') },
        { kind: 'length-sq', segment: ['B', 'C'], value: q('16') },
        { kind: 'length-sq', segment: ['C', 'A'], value: q('49') },
      ]),
    ).toBeNull();
    expect(
      areaRightTriangle.check(f.snapshot, { kind: 'area.right-triangle', triangle: ['A', 'B', 'C'], rightVertex: 'X' }, []),
    ).toBeNull();
  });
  it('only proposes strategy-requested triangles and respects finite scan budgets', () => {
    const f = fixture('3', '4', '1/2');
    const claims: Claim[] = [
      { kind: 'on-line', point: 'A', line: line('A', 'B') },
      ...f.lengths,
      orthogonal(line('A', 'B'), line('A', 'C')),
      { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: f.expected },
      { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('1/2') },
    ];
    const facts = claims.map((claim) => ({ claim, key: factKey(claim) }));
    for (const rule of [areaRightTriangle, areaBaseAltitude, areaHeron, areaEdgeScale]) {
      let spent = 0;
      [...rule.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= 1 })];
      expect(spent).toBeLessThanOrEqual(2);
      const proposals = [...rule.propose({ snapshot: f.snapshot, facts, spend: () => true })];
      expect(proposals.length).toBeGreaterThan(0);
      const empty = freezeSnapshot({ ...f.snapshot, planes: {} });
      if (rule !== areaEdgeScale) expect([...rule.propose({ snapshot: empty, facts, spend: () => true })]).toEqual([]);
    }
  });
});
