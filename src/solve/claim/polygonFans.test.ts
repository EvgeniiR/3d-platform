import { describe, expect, it } from 'vitest';
import { polygonFans } from './polygonFans';

const cross = (a: number, b: number) => a * b * b - a * a * b;

describe('complete convex polygon fan alternatives', () => {
  it('covers every permitted size, rotation and orientation with exact complete partitions', () => {
    for (let size = 3; size <= 40; size++) {
      const vertices = Array.from({ length: size }, (_, i) => i);
      const signedArea = vertices.reduce((sum, a, at) => sum + cross(a, vertices[(at + 1) % size]), 0);
      for (const ordered of [vertices, [...vertices].reverse(), [...vertices.slice(1), vertices[0]]]) {
        const cycle = ordered.map(String),
          fans = [...polygonFans(cycle)];
        expect(fans).toHaveLength(size);
        expect(new Set(fans.map((fan) => fan[0][0])).size).toBe(size);
        for (const fan of fans) {
          expect(fan).toHaveLength(size - 2);
          expect(new Set(fan.map((triangle) => [...triangle].sort().join(','))).size).toBe(size - 2);
          const sum = fan.reduce((area, triangle) => {
            const [a, b, c] = triangle.map(Number);
            return area + cross(a, b) + cross(b, c) + cross(c, a);
          }, 0);
          expect(Math.abs(sum)).toBe(Math.abs(signedArea));
        }
      }
    }
  });

  it('refuses invalid cycles and charges every interrupted prefix without emitting partial fans', () => {
    for (const cycle of [[], ['A', 'B'], ['A', 'B', 'A'], Array.from({ length: 41 }, (_, i) => String(i))])
      expect([...polygonFans(cycle)]).toEqual([]);
    const cycle = ['A', 'B', 'C', 'D', 'E'];
    const complete = [...polygonFans(cycle)];
    for (let limit = 0; limit <= 20; limit++) {
      let spent = 0;
      const partial = [...polygonFans(cycle, () => ++spent <= limit)];
      expect(spent).toBeLessThanOrEqual(limit + 1);
      expect(partial).toEqual(complete.slice(0, partial.length));
    }
  });
});
