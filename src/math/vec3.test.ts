import { describe, expect, it } from 'vitest';
import { insideConvex, v3int, vNeg } from './vec3';

describe('insideConvex', () => {
  const square = [v3int(0, 0, 0), v3int(2, 0, 0), v3int(2, 2, 0), v3int(0, 2, 0)];
  const up = v3int(0, 0, 1);

  it('tells an interior point, a border point, a corner and an outside point apart, exactly', () => {
    const at = (x: number, y: number) => v3int(x, y, 0);
    expect(insideConvex(square, up, at(1, 1))).toBe(true);
    expect(insideConvex(square, up, at(1, 0))).toBe(true);
    expect(insideConvex(square, up, at(2, 2))).toBe(true);
    expect(insideConvex(square, up, at(3, 1))).toBe(false);
    expect(insideConvex(square, up, at(3, 0))).toBe(false);
    expect(insideConvex(square, up, at(1, 1), { strict: true })).toBe(true);
    expect(insideConvex(square, up, at(1, 0), { strict: true })).toBe(false);
    expect(insideConvex(square, up, at(2, 2), { strict: true })).toBe(false);
    expect(insideConvex(square, up, at(3, 1), { strict: true })).toBe(false);
  });

  it('does not depend on the orientation of the corners or of the normal', () => {
    for (const corners of [square, [...square].reverse()])
      for (const normal of [up, vNeg(up)]) {
        expect(insideConvex(corners, normal, v3int(1, 1, 0), { strict: true })).toBe(true);
        expect(insideConvex(corners, normal, v3int(-1, 1, 0))).toBe(false);
      }
  });
});
