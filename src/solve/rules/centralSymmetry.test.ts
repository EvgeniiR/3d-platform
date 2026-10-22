import { describe, expect, it } from 'vitest';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, RuleBinding } from '../claim/types';
import { parseExact } from '../../math/parse';
import { distanceCentralSymmetry, distanceEqualTransfer } from './projection';

const n = parseExact;
const point = (x: string, y: string, z: string): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: n(x), y: n(y), z: n(z) } },
});
function fixture() {
  return freezeSnapshot({
    points: {
      A: point('-2', '0', '-4'),
      C: point('2', '0', '4'),
      O: point('0', '0', '0'),
      B: point('1', '0', '0'),
      D: point('0', '1', '0'),
      Z: point('0', '0', '1'),
      Q: point('-2', '0', '-4'),
    },
    planes: { base: { triple: ['O', 'B', 'D'] }, other: { triple: ['Z', 'B', 'D'] }, flat: { triple: ['A', 'Q', 'C'] } },
    sources: {},
    reservedNames: [],
  });
}
const binding: RuleBinding = { kind: 'distance.central-symmetry', first: 'A', second: 'C', centre: 'O', plane: 'base' };
const midpoint: Claim = { kind: 'division', point: 'O', a: 'A', b: 'C', t: n('1/2') };
const member: Claim = { kind: 'in-plane', point: 'O', plane: 'base' };

describe('central reflection preserves plane distance', () => {
  it('uses exact midpoint and same-plane incidence in both endpoint orientations over signed scales', () => {
    for (const scale of ['1/7', '2', 'sqrt(3)', '11/2']) {
      const original = fixture(),
        { id: _id, ...data } = original;
      const snapshot = freezeSnapshot({
        ...data,
        points: { ...data.points, A: point('-2', '0', `-(${scale})`), C: point('2', '0', scale) },
      });
      for (const reverse of [false, true]) {
        const division: Claim = { ...midpoint, a: reverse ? 'C' : 'A', b: reverse ? 'A' : 'C' };
        const result = distanceCentralSymmetry.check(snapshot, binding, [division, member]);
        expect(result?.outputs).toEqual([{ kind: 'equal-plane-distances', first: 'A', second: 'C', plane: 'base' }]);
        expect(result!.outputs.every((claim) => holds(snapshot, claim))).toBe(true);
        const reversed = distanceCentralSymmetry.check(snapshot, { ...binding, first: 'C', second: 'A' }, [division, member]);
        expect(reversed?.outputs).toEqual([{ kind: 'equal-plane-distances', first: 'C', second: 'A', plane: 'base' }]);
        for (const missing of [division, member]) expect(distanceCentralSymmetry.check(snapshot, binding, [missing])).toBeNull();
      }
    }
  });
  it('refuses wrong shares, planes, centres, degenerate directions and absent metric transfer evidence', () => {
    const snapshot = fixture();
    for (const t of ['0', '1', '1/3', '-1/2', '3/2'])
      expect(distanceCentralSymmetry.check(snapshot, binding, [{ ...midpoint, t: n(t) }, member])).toBeNull();
    for (const change of [{ plane: 'other' }, { plane: 'flat' }, { first: 'C' }, { first: 'Q', second: 'A' }, { centre: 'A' }])
      expect(distanceCentralSymmetry.check(snapshot, { ...binding, ...change }, [midpoint, member])).toBeNull();
    expect(distanceCentralSymmetry.check(snapshot, { ...binding, plane: 'other' }, [midpoint, { ...member, plane: 'other' }])).toBeNull();
    const equality = distanceCentralSymmetry.check(snapshot, binding, [midpoint, member])!.outputs[0];
    const transfer: RuleBinding = { kind: 'distance.equal-transfer', point: 'A', other: 'C', plane: 'base' };
    expect(distanceEqualTransfer.check(snapshot, transfer, [equality])).toBeNull();
    const metric: Claim = { kind: 'distance-sq', point: 'C', plane: 'base', value: n('16') };
    expect(distanceEqualTransfer.check(snapshot, transfer, [metric])).toBeNull();
    expect(distanceEqualTransfer.check(snapshot, transfer, [equality, { ...metric, plane: 'other' }])).toBeNull();
    expect(distanceEqualTransfer.check(snapshot, transfer, [equality, metric])?.outputs).toEqual([{ ...metric, point: 'A' }]);
  });
});
