import { describe, expect, it } from 'vitest';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, ProofSnapshot, RuleBinding, RuleSpec, Triple } from '../claim/types';
import { parseExact } from '../../math/parse';
import { RAD_ONE, RAD_ZERO, radAdd, radDiv, radEq, radFromInt, radMul, radSquare, radSub } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { line, orthogonal } from './pilotIncidence';
import { distanceFromVolume, volumeAffineScale, volumeBaseHeight, volumeTrirectangular } from './tetraVolume';

const n = parseExact;
const inside = (point: string, plane = 'base'): Claim => ({ kind: 'in-plane', point, plane });
function fixture(x = '2', y = '3', z = '4', share = '1/2') {
  const X = n(x),
    Y = n(y),
    Z = n(z),
    t = n(share);
  const positions = {
    A: v3(RAD_ZERO, RAD_ZERO, RAD_ZERO),
    B: v3(X, RAD_ZERO, RAD_ZERO),
    C: v3(RAD_ZERO, Y, RAD_ZERO),
    D: v3(RAD_ZERO, RAD_ZERO, Z),
  };
  const snapshot = freezeSnapshot({
    points: {
      ...Object.fromEntries(
        Object.entries(positions).map(([id, position]) => [
          id,
          { origin: 'given' as const, definition: { kind: 'fixed' as const, position } },
        ]),
      ),
      M: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'D', t } },
    },
    planes: { base: { triple: ['A', 'B', 'C'] }, target: { triple: ['B', 'C', 'D'] } },
    sources: {},
    reservedNames: [],
  });
  const sides = [X, Y, Z].map(radSquare),
    [xx, yy, zz] = sides;
  const area: Claim = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: radDiv(radMul(xx, yy), radFromInt(4))! };
  const volume: Claim = {
    kind: 'tetra-volume-sq',
    tetra: ['A', 'B', 'C', 'D'],
    value: radDiv(radMul(radMul(xx, yy), zz), radFromInt(36))!,
  };
  const height: Claim = { kind: 'length-sq', segment: ['A', 'D'], value: zz };
  const basePremises: Claim[] = [
    area,
    ...['A', 'B', 'C'].map((p) => inside(p)),
    inside('A'),
    { kind: 'line-perp-plane', line: ['A', 'D'], plane: 'base' },
    height,
  ];
  const binding: RuleBinding = {
    kind: 'volume.base-height',
    tetra: ['A', 'B', 'C', 'D'],
    apex: 'D',
    base: ['A', 'B', 'C'],
    basePlane: 'base',
    foot: 'A',
  };
  return { snapshot, area, volume, height, basePremises, binding, sides, t };
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  for (const claim of result!.outputs) expect(holds(snapshot, claim)).toBe(true);
  for (let i = 0; i < premises.length; i++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, at) => at !== i),
      ),
      `missing premise ${i}`,
    ).toBeNull();
  return result!.outputs[0];
}
function proposals(rule: RuleSpec, snapshot: ProofSnapshot, claims: readonly Claim[], budget = 2000) {
  let count = 0;
  const facts = [...new Map(claims.map((claim) => [factKey(claim), { key: factKey(claim), claim }])).values()];
  return [...rule.propose({ snapshot, facts, spend: () => ++count <= budget })];
}

describe('tetrahedron volume theorem rules', () => {
  it('derives equal base-height and trirectangular volumes across rational, radical and extreme dimensions', () => {
    for (const dims of [
      ['2', '3', '4'],
      ['1', '1', '1'],
      ['1/100', '50', '3/2'],
      ['2*sqrt(2)', 'sqrt(3)', '5/7'],
    ]) {
      const f = fixture(...dims);
      const fromBase = checked(volumeBaseHeight, f.snapshot, f.binding, f.basePremises);
      const lengths: Claim[] = ['B', 'C', 'D'].map((end, i) => ({ kind: 'length-sq', segment: line('A', end), value: f.sides[i] }));
      const fromEdges = checked(volumeTrirectangular, f.snapshot, { kind: 'volume.trirectangular', vertex: 'A', ends: ['D', 'B', 'C'] }, [
        lengths[2],
        lengths[0],
        lengths[1],
        orthogonal(['A', 'D'], ['A', 'B']),
        orthogonal(['A', 'D'], ['A', 'C']),
        orthogonal(['A', 'B'], ['A', 'C']),
      ]);
      expect(factKey(fromBase)).toBe(factKey(f.volume));
      expect(factKey(fromEdges)).toBe(factKey(f.volume));
      expect(proposals(volumeBaseHeight, f.snapshot, f.basePremises)).toHaveLength(1);
      expect(
        proposals(volumeTrirectangular, f.snapshot, [
          ...lengths,
          orthogonal(['A', 'B'], ['A', 'C']),
          orthogonal(['A', 'B'], ['A', 'D']),
          orthogonal(['A', 'C'], ['A', 'D']),
        ]),
      ).toHaveLength(1);
    }
  });
  it('refuses coordinate-true heights, carrier substitution, negative metrics and a mismatched tetrahedron without their hypotheses', () => {
    const f = fixture();
    expect(volumeBaseHeight.check(f.snapshot, f.binding, [f.area, f.height])).toBeNull();
    expect(volumeBaseHeight.check(f.snapshot, { ...f.binding, basePlane: 'target' } as RuleBinding, f.basePremises)).toBeNull();
    expect(volumeBaseHeight.check(f.snapshot, { ...f.binding, tetra: ['A', 'B', 'C', 'M'] } as RuleBinding, f.basePremises)).toBeNull();
    expect(
      volumeBaseHeight.check(f.snapshot, f.binding, [...f.basePremises.slice(0, -1), { ...f.height, value: n('-16') } as Claim]),
    ).toBeNull();
    expect(proposals(volumeBaseHeight, f.snapshot, f.basePremises, 0)).toEqual([]);
  });
  it('scales volumes forwards and backwards for signed shares, with no inverse at zero', () => {
    for (const t of ['-3', '-1/2', '0', '1/3', '1/2', '1', '7/2', 'sqrt(2)'])
      for (const reverse of [false, true]) {
        const f = fixture('2', '3', '4', t);
        const division: Claim = reverse
          ? { kind: 'division', point: 'M', a: 'D', b: 'A', t: radSub(RAD_ONE, f.t) }
          : { kind: 'division', point: 'M', a: 'A', b: 'D', t: f.t };
        const binding: RuleBinding = { kind: 'volume.affine-scale', fixed: ['A', 'B', 'C'], a: 'A', b: 'D', point: 'M' };
        const incidence = [division, inside('A'), ...['A', 'B', 'C'].map((p) => inside(p))];
        const forward = checked(volumeAffineScale, f.snapshot, binding, [...incidence, f.volume]);
        expect(forward.kind).toBe('tetra-volume-sq');
        if (forward.kind !== 'tetra-volume-sq' || f.volume.kind !== 'tetra-volume-sq') throw new Error('Expected volumes');
        expect(radEq(forward.value, radMul(radSquare(f.t), f.volume.value))).toBe(true);
        if (t === '0') expect(volumeAffineScale.check(f.snapshot, binding, [...incidence, forward])).toBeNull();
        else expect(factKey(checked(volumeAffineScale, f.snapshot, binding, [...incidence, forward]))).toBe(factKey(f.volume));
        const both = proposals(volumeAffineScale, f.snapshot, [...incidence, f.volume, forward]);
        expect(both.some((p) => p.premises.includes(factKey(f.volume)))).toBe(true);
        expect(both.some((p) => p.premises.includes(factKey(forward)))).toBe(true);
      }
  });
  it('requires the affine anchor in the fixed carrier and retains the original volume premise', () => {
    const f = fixture();
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'D', t: f.t };
    const claims = [division, inside('A'), inside('B'), inside('C'), f.volume];
    const p = proposals(volumeAffineScale, f.snapshot, claims);
    expect(p.length).toBeGreaterThan(0);
    expect(p.every((p) => p.premises.includes(factKey(f.volume)))).toBe(true);
    expect(
      proposals(
        volumeAffineScale,
        f.snapshot,
        claims.filter((c) => factKey(c) !== factKey(inside('A'))),
      ),
    ).toEqual([]);
  });
  it('checks an explicit affine carrier independently of the fixed triple spelling', () => {
    const f = fixture();
    const snapshot = freezeSnapshot({
      ...f.snapshot,
      points: { ...f.snapshot.points, X: { origin: 'given', definition: { kind: 'midpoint', a: 'B', b: 'C' } } },
      planes: { ...f.snapshot.planes, alternate: { triple: ['A', 'B', 'X'] } },
    });
    const binding: RuleBinding = { kind: 'volume.affine-scale', fixed: ['A', 'B', 'C'], a: 'A', b: 'D', point: 'M', plane: 'alternate' };
    const premises: Claim[] = [
      { kind: 'division', point: 'M', a: 'A', b: 'D', t: f.t },
      inside('A', 'alternate'),
      ...['A', 'B', 'C'].map((point) => inside(point, 'alternate')),
      f.volume,
    ];
    expect(checked(volumeAffineScale, snapshot, binding, premises).kind).toBe('tetra-volume-sq');
    expect(volumeAffineScale.check(snapshot, { ...binding, plane: 'target' }, premises)).toBeNull();
    expect(volumeAffineScale.check(snapshot, { ...binding, plane: 'missing' }, premises)).toBeNull();
    const changed = freezeSnapshot({ ...snapshot, planes: { ...snapshot.planes, alternate: { triple: ['A', 'B', 'D'] } } });
    expect(volumeAffineScale.check(changed, binding, premises)).toBeNull();
  });
  it('reads distance from the exact corresponding volume and positive target area for every base order', () => {
    const orders: Triple[] = [
      ['B', 'C', 'D'],
      ['B', 'D', 'C'],
      ['C', 'B', 'D'],
      ['C', 'D', 'B'],
      ['D', 'B', 'C'],
      ['D', 'C', 'B'],
    ];
    for (const base of orders) {
      const f = fixture();
      const [x, y, z] = f.sides;
      const value = radDiv(radAdd(radAdd(radMul(x, y), radMul(y, z)), radMul(z, x)), radFromInt(4))!;
      const area: Claim = { kind: 'triangle-area-sq', triangle: base, value };
      const premises = [f.volume, area, ...base.map((p) => inside(p, 'target'))];
      const answer = checked(distanceFromVolume, f.snapshot, { kind: 'distance.from-volume', point: 'A', plane: 'target', base }, premises);
      expect(answer.kind).toBe('distance-sq');
      if (answer.kind === 'distance-sq') expect(radEq(answer.value, n('144/61'))).toBe(true);
      expect(proposals(distanceFromVolume, f.snapshot, premises).length).toBeGreaterThan(0);
      expect(
        distanceFromVolume.check(f.snapshot, { kind: 'distance.from-volume', point: 'M', plane: 'target', base }, premises),
      ).toBeNull();
    }
  });
});
