import { describe, expect, it } from 'vitest';
import { v3int, type V3 } from '../../math/vec3';
import { referencePolygonKind } from './references.qualitative';

const points = (...xy: readonly (readonly [number, number])[]): V3[] => xy.map(([x, y]) => v3int(x, y, 0));
function cycles(p: readonly V3[]): V3[][] {
  return p.flatMap((_, i) => {
    const cycle = [...p.slice(i), ...p.slice(0, i)];
    return [cycle, [...cycle].reverse()];
  });
}

describe('independent most-specific polygon witnesses', () => {
  const cases = [
    ['square', points([0, 0], [4, 0], [4, 4], [0, 4])],
    ['rectangle', points([0, 0], [6, 0], [6, 4], [0, 4])],
    ['rhombus', points([0, 0], [5, 0], [8, 4], [3, 4])],
    ['parallelogram', points([0, 0], [6, 0], [8, 4], [2, 4])],
    ['isosceles-trapezoid', points([0, 0], [6, 0], [5, 4], [1, 4])],
    ['right-trapezoid', points([0, 0], [6, 0], [4, 4], [0, 4])],
    ['trapezoid', points([0, 0], [6, 0], [4, 4], [1, 4])],
    ['quadrilateral', points([0, 0], [6, 0], [4, 4], [1, 3])],
    ['isosceles-triangle', points([0, 0], [6, 0], [3, 4])],
    ['isosceles-right-triangle', points([0, 0], [4, 0], [0, 4])],
  ] as const;
  for (const [kind, polygon] of cases)
    it(`recognizes ${kind} under all cycle rotations and reversals`, () => {
      for (const cycle of cycles(polygon)) expect(referencePolygonKind(cycle)).toBe(kind);
    });

  it('does not call an equilateral but non-equiangular hexagon regular', () => {
    const hexagon = points([0, 0], [5, 0], [8, 4], [5, 8], [0, 8], [-3, 4]);
    for (const cycle of cycles(hexagon)) expect(referencePolygonKind(cycle)).toBe('polygon');
  });

  it('keeps strict trapezoid exclusions over a range of unequal and equal bases', () => {
    for (const bottom of [3, 5, 8])
      for (const top of [1, 3, 5, 8])
        for (const height of [2, 4, 7]) {
          const p = points([0, 0], [bottom, 0], [top, height], [0, height]);
          expect(referencePolygonKind(p)).toBe(bottom === top ? (bottom === height ? 'square' : 'rectangle') : 'right-trapezoid');
        }
  });
});
