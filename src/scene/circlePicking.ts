/** Numeric pointer targeting shared by the spatial and flat drawings. */
import { circleFrame } from '../geometry/circle';
import type { Pt2, Vec } from '../geometry/vec';
import type { RenderSection } from './renderFigure';

export interface PickableCircle {
  id: string;
  center: Vec;
  normal: Vec;
  radius: number;
}

/** In placement tools a circular disk offers its circumference as a point target. */
export function sectionBoundaryPickTargets(sections: readonly RenderSection[]): PickableCircle[] {
  return sections.flatMap(({ id, circle }) =>
    circle ? [{ id, center: circle.center, normal: circle.normal, radius: circle.radius }] : [],
  );
}

/** Find the nearest visible contour in CSS pixels, independently of face containment. */
export function pickCircleOnScreen(
  circles: readonly PickableCircle[],
  pointer: Pt2,
  project: (point: Vec, circle: PickableCircle) => Pt2 | null,
  reach: number,
): { id: string; at: [number, number, number]; distance: number } | null {
  let best: { id: string; at: [number, number, number]; distance: number } | null = null;
  for (const circle of circles) {
    const frame = circleFrame(circle.normal);
    if (!frame || !(circle.radius > 0)) continue;
    const pointAt = (angle: number): [number, number, number] =>
      circle.center.map(
        (coordinate, axis) => coordinate + circle.radius * (frame.u[axis] * Math.cos(angle) + frame.w[axis] * Math.sin(angle)),
      ) as [number, number, number];
    const distanceAt = (angle: number): number => {
      const screen = project(pointAt(angle), circle);
      return screen ? Math.hypot(screen[0] - pointer[0], screen[1] - pointer[1]) : Infinity;
    };
    const step = (2 * Math.PI) / 128;
    let angle = 0;
    let distance = Infinity;
    for (let index = 0; index < 128; index += 1) {
      const candidate = distanceAt(index * step);
      if (candidate < distance) {
        distance = candidate;
        angle = index * step;
      }
    }
    let low = angle - step;
    let high = angle + step;
    for (let iteration = 0; iteration < 28; iteration += 1) {
      const left = low + (high - low) / 3;
      const right = high - (high - low) / 3;
      if (distanceAt(left) <= distanceAt(right)) high = right;
      else low = left;
    }
    angle = (low + high) / 2;
    distance = distanceAt(angle);
    if (distance > reach || (best && distance >= best.distance)) continue;
    // A circle seen edge-on does not identify one spatial point. Preserve the hit so
    // the application can refuse placement, instead of falling through to a face.
    const center = project(circle.center, circle);
    const first = project(pointAt(0), circle);
    const second = project(pointAt(Math.PI / 2), circle);
    const area =
      center && first && second
        ? Math.abs((first[0] - center[0]) * (second[1] - center[1]) - (first[1] - center[1]) * (second[0] - center[0]))
        : 0;
    const size =
      center && first && second
        ? Math.max(Math.hypot(first[0] - center[0], first[1] - center[1]), Math.hypot(second[0] - center[0], second[1] - center[1]))
        : 0;
    best = { id: circle.id, at: area <= size * size * 1e-7 ? [...circle.center] : pointAt(angle), distance };
  }
  return best;
}
