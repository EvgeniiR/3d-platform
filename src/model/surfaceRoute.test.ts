import { describe, expect, it } from 'vitest';
import { radAdd, radCmp, radEq, radFromInt, radFromRat } from '../math/rad';
import { rat } from '../math/rational';
import { v3, v3int, vEq, vLen, vLenSq, vSub } from '../math/vec3';
import type { FigureFace } from './figure';
import { developSurfaceRoute, type SurfaceRouteDef } from './surfaceRoute';

const first: FigureFace = {
  ids: ['A', 'B', 'C', 'D'],
  positions: [v3int(0, 0, 0), v3int(7, 0, 0), v3int(7, 3, 0), v3int(0, 3, 0)],
};
const second: FigureFace = {
  ids: ['B', 'A', 'E', 'F'],
  positions: [v3int(7, 0, 0), v3int(0, 0, 0), v3int(0, -9, 12), v3int(7, -9, 12)],
};
const definition: SurfaceRouteDef = {
  kind: 'surface-route-crossing',
  firstFace: first.ids,
  secondFace: second.ids,
  from: 'M',
  to: 'N',
};

describe('exact two-face routes', () => {
  it('sweeps the interiors and finite boundaries of perpendicular and oblique folds', () => {
    for (const [y, z, width] of [
      [0, 1, 1],
      [-3, 4, 5],
    ]) {
      const across = { ...second, positions: [...second.positions.slice(0, 2), v3int(0, 3 * y, 3 * z), v3int(7, 3 * y, 3 * z)] };
      for (const x1 of [0, 2, 5, 7]) {
        for (const x2 of [0, 2, 5, 7]) {
          for (let h1 = 0; h1 <= 3; h1 += 1) {
            for (let k2 = 0; k2 <= 3; k2 += 1) {
              const h2 = k2 * width;
              const from = v3int(x1, h1, 0);
              const to = v3int(x2, y * k2, z * k2);
              const found = developSurfaceRoute(definition, [first, across], from, to);
              const cell = `${y},${z},${x1},${x2},${h1},${h2}`;
              expect(found.ok, cell).toBe(true);
              if (!found.ok) continue;

              const expectedX = h1 + h2 === 0 ? rat(x1 + x2, 2) : rat(h2 * x1 + h1 * x2, h1 + h2);
              expect(vEq(found.position, v3(radFromRat(expectedX), radFromInt(0), radFromInt(0))), cell).toBe(true);
              expect(found.geometry.contact, cell).toBe(h1 + h2 === 0 ? 'along-edge' : h1 * h2 === 0 ? 'endpoint' : 'crossing');
              const unfoldedLengthSq = radFromInt((x1 - x2) ** 2 + (h1 + h2) ** 2);
              expect(radEq(found.geometry.lengthSq, unfoldedLengthSq), cell).toBe(true);

              const firstLeg = vLen(vSub(found.position, from));
              const secondLeg = vLen(vSub(to, found.position));
              expect(
                firstLeg && secondLeg && radEq(vLenSq(v3(radAdd(firstLeg, secondLeg), radFromInt(0), radFromInt(0))), unfoldedLengthSq),
                cell,
              ).toBe(true);
              expect(radCmp(vLenSq(vSub(to, from)), found.geometry.lengthSq), cell).toBe(h1 * h2 === 0 ? 0 : -1);
            }
          }
        }
      }
    }
  });

  it('develops a unit cube route of length one, with a shorter spatial chord', () => {
    const a = { ...first, positions: [v3int(0, 0, 0), v3int(1, 0, 0), v3int(1, 1, 0), v3int(0, 1, 0)] };
    const b = { ...second, positions: [v3int(1, 0, 0), v3int(0, 0, 0), v3int(0, 0, 1), v3int(1, 0, 1)] };
    const half = radFromRat(rat(1, 2));
    const zero = radFromInt(0);
    const from = v3(half, half, zero);
    const to = v3(half, zero, half);
    const result = developSurfaceRoute(definition, [a, b], from, to);
    if (!result.ok) throw new Error(result.reason);
    expect(vEq(result.position, v3(half, zero, zero))).toBe(true);
    expect(radEq(result.geometry.lengthSq, radFromInt(1))).toBe(true);
    expect(radEq(vLenSq(vSub(to, from)), half)).toBe(true);
  });

  it.each([v3int(-1, 2, 0), v3int(8, 2, 0), v3int(2, 4, 0), v3int(2, 2, 1)])('refuses an endpoint outside the finite rectangle', (from) => {
    const outcome = developSurfaceRoute(definition, [first, second], from, v3int(4, -3, 4));
    expect(outcome).toEqual({ ok: false, reason: 'Каждый конец маршрута должен лежать на своей грани' });
  });

  it('refuses a face that is missing, unchanged from the other face, or nonrectangular', () => {
    const from = v3int(2, 1, 0);
    const to = v3int(4, -3, 4);
    expect(developSurfaceRoute(definition, [first], from, to).ok).toBe(false);
    expect(developSurfaceRoute({ ...definition, secondFace: first.ids }, [first, second], from, to).ok).toBe(false);
    const triangular = { ids: second.ids.slice(0, 3), positions: second.positions.slice(0, 3) };
    expect(developSurfaceRoute({ ...definition, secondFace: triangular.ids }, [first, triangular], from, to).ok).toBe(false);
  });
});
