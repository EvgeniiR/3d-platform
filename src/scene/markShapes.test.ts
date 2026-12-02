import { describe, expect, it } from 'vitest';
import { add, cross, dist, dot, length, mid, scale, sub, type Vec } from '../geometry/vec';
import { angleStrokes, chevronStrokes, tickStrokes } from './markShapes';

/** A fan of arms over the sphere: angles from sharp to blunt, in every orientation. */
function arms(): [Vec, Vec][] {
  const result: [Vec, Vec][] = [];
  for (let i = 0; i < 12; i += 1)
    for (let j = 0; j < 12; j += 1) {
      const t = (i / 12) * Math.PI * 2;
      const p = (j / 12) * Math.PI;
      const first: Vec = [Math.cos(t) * Math.sin(p) * 3, Math.sin(t) * Math.sin(p) * 3, Math.cos(p) * 3];
      result.push([first, [-1.2, 2, 0.7 + j]]);
    }
  return result;
}

describe('the strokes of a mark', () => {
  it('draws every arc of an angle at one distance from its vertex, inside the plane of its arms, between the arms', () => {
    const at: Vec = [1, -2, 0.5];
    for (const [u, v] of arms()) {
      const a = add(at, u);
      const b = add(at, v);
      const normal = cross(u, v);
      if (length(normal) < 1e-6) continue;
      for (const count of [1, 2, 3]) {
        const strokes = angleStrokes(at, a, b, count, 5);
        expect(strokes).toHaveLength(count);
        let previous = 0;
        for (const arc of strokes) {
          const radius = dist(arc[0], at);
          expect(radius).toBeGreaterThan(previous);
          previous = radius;
          for (const point of arc) {
            expect(Math.abs(dist(point, at) - radius)).toBeLessThan(1e-9);
            expect(Math.abs(dot(sub(point, at), normal)) / length(normal)).toBeLessThan(1e-9);
          }
          // The arc starts on the first arm and ends on the second.
          expect(length(cross(sub(arc[0], at), u))).toBeLessThan(1e-9 * (1 + radius * length(u)));
          expect(length(cross(sub(arc[arc.length - 1], at), v))).toBeLessThan(1e-9 * (1 + radius * length(v)));
        }
      }
    }
  });

  it('draws the corner of a right angle as two sides along the arms, of equal length', () => {
    const at: Vec = [0, 0, 0];
    for (const [u, v] of [
      [
        [1, 0, 0],
        [0, 2, 0],
      ],
      [
        [0, 0, 3],
        [1, 0, 0],
      ],
      [
        [1, 1, 0],
        [-1, 1, 0],
      ],
    ] as [Vec, Vec][]) {
      const [corner] = angleStrokes(at, u, v, 'right', 4);
      expect(corner).toHaveLength(3);
      const first = sub(corner[0], corner[1]);
      const second = sub(corner[2], corner[1]);
      expect(Math.abs(dot(first, second))).toBeLessThan(1e-9);
      expect(Math.abs(length(first) - length(second))).toBeLessThan(1e-9);
    }
  });

  it('draws no mark for an angle with a zero arm or arms along one line', () => {
    expect(angleStrokes([0, 0, 0], [0, 0, 0], [1, 0, 0], 1, 3)).toEqual([]);
    expect(angleStrokes([0, 0, 0], [1, 0, 0], [2, 0, 0], 1, 3)).toEqual([]);
  });

  it('puts ticks across a segment, about its middle, never wider than the segment, over any direction', () => {
    for (const [from, to] of arms()) {
      for (const ticks of [1, 2, 3]) {
        const strokes = tickStrokes(from, to, ticks, 6);
        if (length(sub(to, from)) < 1e-9) continue;
        expect(strokes).toHaveLength(ticks);
        const along = sub(to, from);
        const centre = strokes.reduce((sum, stroke) => add(sum, mid(stroke[0], stroke[1])), [0, 0, 0] as Vec);
        expect(dist(scale(centre, 1 / ticks), mid(from, to))).toBeLessThan(1e-9);
        for (const [p, q] of strokes) {
          expect(Math.abs(dot(sub(p, q), along))).toBeLessThan(1e-9 * (1 + length(along)));
          expect(length(sub(p, q))).toBeLessThan(length(along));
        }
      }
    }
  });

  it('stands marks that share a segment side by side along it, apart, each inside the segment', () => {
    for (const [from, to] of arms()) {
      const along = sub(to, from);
      if (length(along) < 1e-9) continue;
      const unitAlong = scale(along, 1 / length(along));
      for (const of of [2, 3]) {
        for (const ticks of [1, 2, 3]) {
          const spans = Array.from({ length: of }, (_, index) => {
            const positions = tickStrokes(from, to, ticks, 6, { index, of }).flatMap((stroke) =>
              stroke.map((p) => dot(sub(p, from), unitAlong)),
            );
            return [Math.min(...positions), Math.max(...positions)];
          });
          for (const [low, high] of spans) {
            expect(low).toBeGreaterThanOrEqual(-1e-9);
            expect(high).toBeLessThanOrEqual(length(along) + 1e-9);
          }
          for (let index = 1; index < of; index += 1) expect(spans[index][0]).toBeGreaterThan(spans[index - 1][1]);
        }
      }
    }
  });

  it('points every chevron of parallel lines the same way, whichever way each line was written', () => {
    const heading: Vec = [1, 0.5, 0.2];
    for (const [from, to] of arms()) {
      const along = sub(to, from);
      if (length(along) < 1e-9) continue;
      const forward = chevronStrokes(from, to, 2, 5, heading);
      const reversed = chevronStrokes(to, from, 2, 5, heading);
      expect(forward).toHaveLength(2);
      const tips = (strokes: Vec[][]) => strokes.map((stroke) => stroke[1]);
      // The same chevrons, as a set, whichever end the line is named from.
      for (const tip of tips(forward)) expect(Math.min(...tips(reversed).map((other) => dist(tip, other)))).toBeLessThan(1e-9);
      for (const [wingA, tip, wingB] of forward) {
        const back = mid(wingA, wingB);
        const pointing = sub(tip, back);
        expect(dot(pointing, heading)).toBeGreaterThanOrEqual(-1e-9);
        expect(Math.abs(dot(sub(wingA, wingB), along))).toBeLessThan(1e-9 * (1 + length(along)));
      }
    }
  });
});
