import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radEq } from '../../math/rad';
import { factKey, freezeSnapshot } from '../claim/identity';
import type { Claim, PointRecord } from '../claim/types';
import { isoscelesTrapezoidAltitude } from './isoscelesTrapezoidAltitude';

const point = (x: string, y: string): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: q(x), y: q(y), z: q('0') } },
});
function fixture() {
  const snapshot = freezeSnapshot({
    points: {
      A: point('0', '0'),
      B: point('6', '0'),
      C: point('4', '3'),
      D: point('2', '3'),
      H: { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'C', line: ['A', 'B'] } },
      K: point('2', '0'),
    },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding = {
    kind: 'metric.isosceles-trapezoid-altitude',
    cycle: ['A', 'B', 'C', 'D'],
    bases: [
      ['A', 'B'],
      ['C', 'D'],
    ],
    vertex: 'C',
    foot: 'H',
  } as const;
  const premises: Claim[] = [
    { kind: 'convex-polygon', cycle: binding.cycle },
    { kind: 'parallel-directions', first: binding.bases[0], second: binding.bases[1] },
    { kind: 'foot-line', point: 'C', line: binding.bases[0], foot: 'H' },
    ...(
      [
        ['A', 'B', '36'],
        ['C', 'D', '4'],
        ['B', 'C', '13'],
        ['D', 'A', '13'],
      ] as const
    ).map(([a, b, value]): Claim => ({ kind: 'length-sq', segment: [a, b], value: q(value) })),
  ];
  return { snapshot, binding, premises };
}
describe('the original equal-leg trapezoid altitude theorem', () => {
  it('certifies the altitude and the half-difference offset separately', () => {
    const { snapshot, binding, premises } = fixture();
    const result = isoscelesTrapezoidAltitude.check(snapshot, binding, premises)!;
    expect(result).not.toBeNull();
    expect(result.outputs).toHaveLength(2);
    for (const [at, expected] of ['9', '4'].entries()) {
      const claim = result.outputs[at];
      expect(claim.kind).toBe('length-sq');
      if (claim.kind === 'length-sq') expect(radEq(claim.value, q(expected))).toBe(true);
    }
  });
  it('discovers the complete premise bundle and refuses every incomplete bundle', () => {
    const { snapshot, binding, premises } = fixture();
    for (let omitted = -1; omitted < premises.length; omitted++) {
      const claims = premises.filter((_, at) => at !== omitted);
      const facts = claims.map((claim) => ({ key: factKey(claim), claim, producers: [] }));
      const byKey = new Map(facts.map((entry) => [entry.key, entry]));
      const proposals = [...isoscelesTrapezoidAltitude.boundDiscovery!.propose({ snapshot, facts, byKey, spend: () => true }, binding)];
      expect(proposals).toHaveLength(omitted < 0 ? 1 : 0);
      for (const proposal of proposals) {
        expect(proposal.premises).toEqual(premises.map(factKey));
        expect(
          isoscelesTrapezoidAltitude.check(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => byKey.get(key)!.claim),
          ),
        ).not.toBeNull();
      }
    }
  });
  it('rejects genuine scalene trapezoids and equal-base parallelograms', () => {
    for (const [right, left, short, firstLeg, secondLeg] of [
      ['5', '2', '9', '10', '13'],
      ['6', '0', '36', '9', '9'],
    ]) {
      const { snapshot: original, binding, premises } = fixture();
      const { id: _id, ...data } = original;
      const snapshot = freezeSnapshot({ ...data, points: { ...data.points, C: point(right, '3'), D: point(left, '3') } });
      const actual = premises.map((claim, at): Claim =>
        at === 4
          ? { kind: 'length-sq', segment: ['C', 'D'], value: q(short) }
          : at === 5
            ? { kind: 'length-sq', segment: ['B', 'C'], value: q(firstLeg) }
            : at === 6
              ? { kind: 'length-sq', segment: ['D', 'A'], value: q(secondLeg) }
              : claim,
      );
      expect(isoscelesTrapezoidAltitude.check(snapshot, binding, actual)).toBeNull();
    }
  });
  it('requires each original premise and rejects wrong side roles and an unrelated foot', () => {
    const { snapshot, binding, premises } = fixture();
    for (let at = 0; at < premises.length; at++)
      expect(
        isoscelesTrapezoidAltitude.check(
          snapshot,
          binding,
          premises.filter((_, i) => i !== at),
        ),
      ).toBeNull();
    for (const changed of [
      { ...binding, bases: [binding.bases[1], binding.bases[0]] as const },
      {
        ...binding,
        bases: [
          ['A', 'B'],
          ['B', 'C'],
        ] as const,
      },
      { ...binding, vertex: 'A' },
      { ...binding, foot: 'K' },
      { ...binding, cycle: ['A', 'B', 'D', 'C'] as const },
    ])
      expect(isoscelesTrapezoidAltitude.check(snapshot, changed, premises)).toBeNull();
    expect(
      isoscelesTrapezoidAltitude.check(
        snapshot,
        binding,
        premises.map((claim, i) => (i === 6 ? { kind: 'length-sq', segment: ['D', 'A'], value: q('12') } : claim)),
      ),
    ).toBeNull();
  });
});
