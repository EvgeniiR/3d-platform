import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import type { SketchCircle } from '../model/types';
import {
  ellipseOutlineDistance,
  ellipseOutlineIntersectsRect,
  lineDisplayEnds,
  rotatedEllipseBounds,
  segmentIntersectsRect,
  sketchDisplayBounds,
} from './sketchGeometry';

describe('sketch display geometry', () => {
  it('uses the same finite continuation for rays and infinite lines', () => {
    expect(lineDisplayEnds([0, 0], [2, 0], 'ray')).toEqual([[0, 0], [3.8, 0]]);
    const [lineStart, lineEnd] = lineDisplayEnds([0, 0], [2, 0], 'line');
    expect(lineStart[0]).toBeCloseTo(-1.8, 9);
    expect(lineStart[1]).toBe(0);
    expect(lineEnd).toEqual([3.8, 0]);
    expect(lineDisplayEnds([0, 0], [2, 0], 'vector')).toEqual([[0, 0], [2, 0]]);
  });

  it('bounds a rotated ellipse by its true axis-aligned extrema', () => {
    const bounds = rotatedEllipseBounds({ cx: 2, cy: -1, rx: 4, ry: 1, rotation: 45 });
    expect(bounds.minX).toBeCloseTo(2 - Math.sqrt(8.5), 9);
    expect(bounds.maxX).toBeCloseTo(2 + Math.sqrt(8.5), 9);
    expect(bounds.minY).toBeCloseTo(-1 - Math.sqrt(8.5), 9);
    expect(bounds.maxY).toBeCloseTo(-1 + Math.sqrt(8.5), 9);
  });

  it('includes visible line continuations and rotated ellipses in fit bounds', () => {
    const sketch = {
      ...emptySketch(),
      points: [
        { id: 'a', name: 'A', x: 0, y: 0 },
        { id: 'b', name: 'B', x: 2, y: 0 },
      ],
      lines: [{ id: 'l', a: 'a', b: 'b', kind: 'line' as const, dashed: false, equalMarks: 0 as const, parallelMarks: 0 as const }],
      circles: [{ id: 'c', cx: 10, cy: 0, rx: 4, ry: 1, rotation: 45, style: 'solid' as const }],
    };
    const bounds = sketchDisplayBounds(sketch)!;
    expect(bounds.minX).toBeCloseTo(-1.8, 9);
    expect(bounds.maxX).toBeCloseTo(10 + Math.sqrt(8.5), 9);
  });
});

describe('precise marquee intersections', () => {
  it('rejects a diagonal segment whose bounding box alone overlaps the rectangle', () => {
    expect(segmentIntersectsRect([0, 0], [10, 10], { minX: 0, minY: 8, maxX: 2, maxY: 10 })).toBe(false);
    expect(segmentIntersectsRect([0, 0], [10, 10], { minX: 4, minY: 4, maxX: 6, maxY: 6 })).toBe(true);
  });

  it('selects an ellipse outline but not a rectangle lying wholly inside its empty middle', () => {
    const circle: SketchCircle = { id: 'c', cx: 0, cy: 0, rx: 5, ry: 3, rotation: 30, style: 'solid' };
    expect(ellipseOutlineIntersectsRect(circle, { minX: -0.2, minY: -0.2, maxX: 0.2, maxY: 0.2 })).toBe(false);
    expect(ellipseOutlineIntersectsRect(circle, { minX: 3.5, minY: -1, maxX: 5, maxY: 1 })).toBe(true);
    expect(ellipseOutlineIntersectsRect(circle, { minX: -8, minY: -8, maxX: 8, maxY: 8 })).toBe(true);
  });

  it('computes outline distance across rotations and sampled ellipse angles', () => {
    for (let rotation = 0; rotation < 360; rotation += 30) {
      const circle: SketchCircle = { id: 'c', cx: 2, cy: -1, rx: 4, ry: 1.5, rotation, style: 'solid' };
      const radians = rotation * Math.PI / 180;
      for (let angle = 0; angle < 360; angle += 15) {
        const local = [4 * Math.cos(angle * Math.PI / 180), 1.5 * Math.sin(angle * Math.PI / 180)] as const;
        const point: [number, number] = [
          2 + local[0] * Math.cos(radians) - local[1] * Math.sin(radians),
          -1 + local[0] * Math.sin(radians) + local[1] * Math.cos(radians),
        ];
        expect(ellipseOutlineDistance(point, circle)).toBeLessThan(1e-7);
      }
    }
  });
});
