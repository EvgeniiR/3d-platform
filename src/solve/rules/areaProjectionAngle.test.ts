import { describe, expect, it } from 'vitest';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, RuleBinding, Triple } from '../claim/types';
import { parseExact as q } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSquare } from '../../math/rad';
import { angleAreaProjection } from './areaProjectionAngle';

function fixture(x: string, y: string, height: string) {
  const fixed = (x: string, y: string, z: string): PointRecord => ({
    origin: 'given',
    definition: {
      kind: 'fixed',
      position: { x: q(x), y: q(y), z: q(z) },
    },
  });
  const triangle: Triple = ['A', 'B', 'P'],
    projected: Triple = ['A', 'B', 'C'];
  const snapshot = freezeSnapshot({
    points: {
      A: fixed('0', '0', '0'),
      B: fixed(x, '0', '0'),
      C: fixed('0', y, '0'),
      P: fixed('0', y, height),
    },
    planes: { source: { triple: triangle }, base: { triple: projected } },
    sources: {},
    reservedNames: [],
  });
  const base = radMul(q('1/4'), radMul(radSquare(q(x)), radSquare(q(y)))),
    source = radMul(q('1/4'), radMul(radSquare(q(x)), radAdd(radSquare(q(y)), radSquare(q(height)))));
  const binding = { kind: 'angle.area-projection', first: 'source', second: 'base', triangle, projected } as const;
  const premises: Claim[] = [
    { kind: 'triangle-area-sq', triangle, value: source },
    { kind: 'triangle-area-sq', triangle: projected, value: base },
    { kind: 'in-plane', point: 'A', plane: 'source' },
    { kind: 'in-plane', point: 'A', plane: 'base' },
    { kind: 'in-plane', point: 'B', plane: 'source' },
    { kind: 'in-plane', point: 'B', plane: 'base' },
    { kind: 'in-plane', point: 'P', plane: 'source' },
    { kind: 'in-plane', point: 'C', plane: 'base' },
    { kind: 'foot-plane', point: 'P', foot: 'C', plane: 'base' },
  ];
  return { snapshot, binding, premises, expected: radDiv(base, source)! };
}
describe('inverse triangle area projection theorem', () => {
  it('checks the area quotient across exact dimensions and signed slopes, with every hypothesis required', () => {
    for (const x of ['1/3', '3', 'sqrt(2)'])
      for (const y of ['2/7', '4', 'sqrt(3)'])
        for (const h of ['1/9', '-5', '7/2']) {
          const { snapshot, binding, premises, expected } = fixture(x, y, h);
          const result = angleAreaProjection.check(snapshot, binding, premises);
          expect(result).not.toBeNull();
          const output = result!.outputs[0];
          expect(output.kind === 'angle' && radEq(output.value.cosSquared, expected)).toBe(true);
          expect(holds(snapshot, output)).toBe(true);
          for (let at = 0; at < premises.length; at++)
            expect(
              angleAreaProjection.check(
                snapshot,
                binding,
                premises.filter((_p, index) => index !== at),
              ),
            ).toBeNull();
          expect(angleAreaProjection.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
        }
  });
  it('rejects wrong correspondence, collapsed projected triangles, and nonpositive or impossible area quotients', () => {
    const { snapshot, binding, premises } = fixture('3', '4', '5');
    for (const projected of [
      ['B', 'A', 'C'],
      ['A', 'B', 'B'],
    ] as const)
      expect(angleAreaProjection.check(snapshot, { ...binding, projected }, premises)).toBeNull();
    for (const value of ['0', '-1', '10000']) {
      const changed = premises.map((claim, at) => (at === 1 && claim.kind === 'triangle-area-sq' ? { ...claim, value: q(value) } : claim));
      expect(angleAreaProjection.check(snapshot, binding, changed)).toBeNull();
    }
    expect(angleAreaProjection.check(snapshot, { ...binding, second: binding.first } as RuleBinding, premises)).toBeNull();
  });
});
