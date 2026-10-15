import { describe, expect, it } from 'vitest';
import { insideConvex } from './polygon2';
import type { Pt2 } from './vec';

describe('insideConvex', () => {
  const square: Pt2[] = [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
  ];

  it('accepts the interior and the boundary, refuses the outside, in both orientations', () => {
    for (const polygon of [square, [...square].reverse()]) {
      expect(insideConvex(polygon, [1, 1])).toBe(true);
      expect(insideConvex(polygon, [0, 1])).toBe(true);
      expect(insideConvex(polygon, [2, 2])).toBe(true);
      expect(insideConvex(polygon, [2.1, 1])).toBe(false);
      expect(insideConvex(polygon, [-0.1, -0.1])).toBe(false);
    }
  });

  it('has no inside for fewer than three corners', () => {
    expect(
      insideConvex(
        [
          [0, 0],
          [1, 1],
        ],
        [0.5, 0.5],
      ),
    ).toBe(false);
  });

  it('agrees with a grid sweep of the unit triangle', () => {
    const triangle: Pt2[] = [
      [0, 0],
      [1, 0],
      [0, 1],
    ];
    for (let i = -4; i <= 12; i += 1) {
      for (let j = -4; j <= 12; j += 1) {
        const x = i / 8;
        const y = j / 8;
        const inside = x >= 0 && y >= 0 && x + y <= 1 + 1e-12;
        expect(insideConvex(triangle, [x, y]), `(${x}, ${y})`).toBe(inside);
      }
    }
  });
});
