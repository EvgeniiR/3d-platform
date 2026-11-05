import { describe, expect, it } from 'vitest';
import { v3int } from '../math/vec3';
import { axesBox, axisPoint, drawnAxes, tickValues } from './drawnAxes';
import { niceStep } from './niceStep';
import { project, type ProjectionInput } from './project';

const X = { name: 'x', direction: [1, 0, 0] as [number, number, number] };
const Y = { name: 'y', direction: [0, 1, 0] as [number, number, number] };
const Z = { name: 'z', direction: [0, 0, 1] as [number, number, number] };

function figureOf(points: readonly [string, [number, number, number]][]): ProjectionInput {
  return {
    points: points.map(([name, xyz]) => ({ id: name, name, role: 'aux' as const, xyz })),
    segments: [],
    faces: [],
    circles: [],
    sections: [],
    bodies: [],
  };
}

// The look onto Oxy from above: the drawing's x is the world x and its y the world y.
const ONTO_OXY = { kind: 'direction' as const, direction: v3int(0, 0, -1), through: v3int(0, 0, 0) };

describe('the axes of a coordinate plane on its flat drawing', () => {
  it('runs each axis through the origin, in its own direction and past the content on both sides', () => {
    const drawing = project(
      figureOf([
        ['M', [2, 3, 4]],
        ['N', [-1, 0, 0]],
      ]),
      ONTO_OXY,
    );
    const [x, y] = drawnAxes(drawing, [X, Y]);
    expect(x.direction).toEqual([1, 0]);
    expect(y.direction).toEqual([0, 1]);
    expect(x.origin).toEqual([0, 0]);
    expect([x.low, x.high]).toEqual([1, 2]);
    expect([y.low, y.high]).toEqual([1, 3]);
    // The arrow stands beyond the last integer, the tail beyond the first negative one.
    expect(x.tip[0]).toBeGreaterThan(2);
    expect(x.tail[0]).toBeLessThan(-1);
    expect(axisPoint(y, 3)).toEqual([0, 3]);
  });

  it('reaches past every point of the drawing, whatever its place (a sweep over scattered points)', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const point = (offset: number): [number, number, number] => [
        Math.sin(seed * 3.1 + offset) * 40,
        Math.cos(seed * 1.7 + offset) * 40,
        Math.sin(seed * 0.9 + offset) * 40,
      ];
      const drawing = project(
        figureOf([
          ['A', point(0)],
          ['B', point(2)],
          ['C', point(5)],
        ]),
        ONTO_OXY,
      );
      const axes = drawnAxes(drawing, [X, Y]);
      const box = axesBox(axes);
      expect(box).not.toBeNull();
      for (const spot of drawing.points.map((p) => p.at)) {
        expect(spot[0]).toBeGreaterThanOrEqual(box!.min[0]);
        expect(spot[0]).toBeLessThanOrEqual(box!.max[0]);
        expect(spot[1]).toBeGreaterThanOrEqual(box!.min[1]);
        expect(spot[1]).toBeLessThanOrEqual(box!.max[1]);
      }
    }
  });

  it('leaves out an axis the drawing looks along', () => {
    const drawing = project(figureOf([['M', [1, 2, 3]]]), ONTO_OXY);
    expect(drawnAxes(drawing, [X, Z]).map((axis) => axis.name)).toEqual(['x']);
  });

  it('marks the integers except the origin, every step-th from the origin', () => {
    expect(tickValues({ low: 2, high: 4 }, 1)).toEqual([-2, -1, 1, 2, 3, 4]);
    expect(tickValues({ low: 3, high: 7 }, 2)).toEqual([-2, 2, 4, 6]);
    expect(tickValues({ low: 12, high: 31 }, 10)).toEqual([-10, 10, 20, 30]);
  });

  it('thins the marks by 1, 2, 5, 10 and so on', () => {
    expect([0.3, 1, 1.01, 2, 2.4, 5, 5.1, 10, 11, 99, 100].map(niceStep)).toEqual([1, 1, 2, 2, 5, 5, 10, 10, 20, 100, 100]);
  });
});
