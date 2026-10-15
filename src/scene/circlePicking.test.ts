import { describe, expect, it } from 'vitest';
import { circleFrame } from '../geometry/circle';
import { dot, type Pt2, type Vec } from '../geometry/vec';
import { pickCircleOnScreen, type PickableCircle } from './circlePicking';

const circle: PickableCircle = { id: 'c', center: [0, 0, 0], normal: [0, 0, 1], radius: 2 };

describe('circle contour pointer targeting', () => {
  it('sweeps viewing directions, contour positions, zooms, and pointer offsets in screen pixels', () => {
    for (const tilt of [-1.4, -0.8, 0, 0.8, 1.4]) {
      for (const zoom of [20, 80, 250]) {
        const project = (point: Vec): Pt2 => [point[0] * zoom, point[1] * Math.cos(tilt) * zoom];
        for (let angle = 0; angle < 2 * Math.PI; angle += Math.PI / 18) {
          const point: Vec = [2 * Math.cos(angle), 2 * Math.sin(angle), 0];
          const screen = project(point);
          for (const offset of [0, 5, 15]) {
            const pointer: Pt2 = [screen[0] + offset, screen[1]];
            const hit = pickCircleOnScreen([circle], pointer, project, 20);
            expect(hit).not.toBeNull();
            expect(hit!.distance).toBeLessThanOrEqual(offset + 0.001);
            expect(Math.hypot(...hit!.at)).toBeCloseTo(2, 9);
            expect(hit!.at[2]).toBe(0);
            if (!offset) expect(Math.hypot(...hit!.at.map((value, axis) => value - point[axis]))).toBeLessThan(0.00001);
          }
        }
      }
    }
  });

  it('targets arbitrary circle planes with perspective projection', () => {
    for (const normal of [
      [0, 0, 1],
      [1, 1, 1],
      [1, -2, 3],
    ] as Vec[]) {
      const target = { ...circle, normal, center: [0.3, -0.5, 0.2] as Vec };
      const frame = circleFrame(normal)!;
      const project = (point: Vec): Pt2 => [(300 * point[0]) / (8 - point[2]), (300 * point[1]) / (8 - point[2])];
      for (let degree = 0; degree < 360; degree += 10) {
        const angle = (degree * Math.PI) / 180;
        const point = target.center.map(
          (value, axis) => value + target.radius * (frame.u[axis] * Math.cos(angle) + frame.w[axis] * Math.sin(angle)),
        ) as unknown as Vec;
        const hit = pickCircleOnScreen([target], project(point), project, 10)!;
        expect(hit.distance).toBeLessThan(0.0001);
        const radial = hit.at.map((value, axis) => value - target.center[axis]) as unknown as Vec;
        expect(Math.hypot(...radial)).toBeCloseTo(2, 8);
        expect(dot(radial, normal)).toBeCloseTo(0, 8);
      }
    }
  });

  it('preserves an edge-on hit as an ambiguous center for exact placement refusal', () => {
    const project = (point: Vec): Pt2 => [point[0] * 50, 0];
    for (const x of [-100, -50, 0, 50, 100]) {
      expect(pickCircleOnScreen([circle], [x, 0], project, 10)?.at).toEqual(circle.center);
    }
  });

  it('uses only supplied visible contours and the specified pointer radius', () => {
    const project = (point: Vec): Pt2 => [point[0] * 50, point[1] * 50];
    expect(pickCircleOnScreen([], [100, 0], project, 20)).toBeNull();
    expect(pickCircleOnScreen([circle], [115, 0], project, 10)).toBeNull();
    expect(pickCircleOnScreen([circle], [115, 0], project, 20)?.id).toBe('c');
  });
});
