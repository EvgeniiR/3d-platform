import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radEq, radMul, radSquare, radFromInt, radAdd, radDiv } from '../../math/rad';
import { factShape } from '../claim/factShape';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, LineRef, PointRecord } from '../claim/types';
import { sectionAreaTrapezoid } from './sectionTrapezoidArea';

const point = (x: string, y: string): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: q(x), y: q(y), z: q('0') } },
});
const cycle = ['A', 'B', 'C', 'D'] as const;
const sq = (a: string, b: string, x: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: q(x) });

/** The bases AB (length a) and DC (length b) of a trapezoid whose top is shifted by `shift` at height `height`. */
function trapezoid(a: string, b: string, shift: string, height: string) {
  const snapshot = freezeSnapshot({
    points: { A: point('0', '0'), B: point(a, '0'), C: point(`(${shift})+(${b})`, height), D: point(shift, height) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const bases: readonly [LineRef, LineRef] = [
    ['A', 'B'],
    ['C', 'D'],
  ];
  const premises: Claim[] = [
    { kind: 'convex-polygon', cycle },
    { kind: 'parallel-directions', first: bases[0], second: bases[1] },
    sq('A', 'B', `(${a})^2`),
    sq('C', 'D', `(${b})^2`),
    sq('B', 'C', `((${shift})+(${b})-(${a}))^2+(${height})^2`),
    sq('A', 'D', `(${shift})^2+(${height})^2`),
  ];
  return { snapshot, binding: { kind: 'section.area-trapezoid' as const, cycle, bases }, premises };
}

describe('checked trapezoid area from the four sides', () => {
  it('opens quantity demands and rechecks every proposed area through the original theorem', () => {
    const { snapshot, premises } = trapezoid('7', '3', '1/2', '5/2');
    const rows = [
      ...sectionAreaTrapezoid.backward!({
        snapshot,
        goal: { kind: 'polygon-area-sq', cycle },
        points: Object.keys(snapshot.points),
        spend: () => true,
      }),
    ];
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.premises.filter((claim) => claim.kind === 'length-sq').every((claim) => !('value' in claim))).toBe(true);
    const supplied = row.premises.map((pattern) => premises.find((claim) => factShape(claim) === factShape(pattern))!);
    expect(supplied.every(Boolean)).toBe(true);
    expect(sectionAreaTrapezoid.check(snapshot, row.binding, supplied)?.outputs[0].kind).toBe('polygon-area-sq');
    expect(sectionAreaTrapezoid.check(snapshot, row.binding, supplied.slice(1))).toBeNull();
  });

  it('equals the half-sum of the bases times the height for a right, an isosceles and a general trapezoid', () => {
    for (const [a, b, shift, height] of [
      ['6', '2', '0', '3'],
      ['6', '2', '2', '3'],
      ['7', '3', '1/2', '5/2'],
      ['sqrt(2)', '2*sqrt(2)', '-1', 'sqrt(3)'],
    ]) {
      const { snapshot, binding, premises } = trapezoid(a, b, shift, height);
      const result = sectionAreaTrapezoid.check(snapshot, binding, premises);
      expect(result, `${a} ${b} ${shift} ${height}`).not.toBeNull();
      const area = result!.outputs[0];
      if (area.kind !== 'polygon-area-sq') throw Error('Expected an area');
      const half = radDiv(radAdd(q(a), q(b)), radFromInt(2))!;
      expect(radEq(area.value, radMul(radSquare(half), radSquare(q(height))))).toBe(true);
    }
  });
  it('needs every premise, and refuses equal bases (a parallelogram has its own rule)', () => {
    const { snapshot, binding, premises } = trapezoid('6', '2', '1', '3');
    for (let at = 0; at < premises.length; at++)
      expect(
        sectionAreaTrapezoid.check(
          snapshot,
          binding,
          premises.filter((_, i) => i !== at),
        ),
      ).toBeNull();
    const equal = trapezoid('4', '4', '1', '3');
    expect(sectionAreaTrapezoid.check(equal.snapshot, equal.binding, equal.premises)).toBeNull();
  });
});
