import { add, cross, dot, scale, sub, unit, type Vec } from '../../geometry/vec';
import { appLocale } from '../../i18n/locale';
import { measured } from '../fx/geo';
import type { DiagramHand, DiagramLine, DiagramView, Tone } from './diagramTypes';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type Pixel = readonly [number, number];

export interface Camera {
  rect: Rect;
  eye: Vec;
  project(point: Vec): Pixel;
  depth(point: Vec): number;
  hand(anchor: Vec, press: Pixel, pointer: Pixel): DiagramHand;
}

export function viewCamera(plate: Rect, view: DiagramView): Camera {
  const [left, top, width, height] = view.rect ?? [0, 0, 1, 1];
  const rect = {
    x: plate.x + left * plate.width,
    y: plate.y + top * plate.height,
    width: width * plate.width,
    height: height * plate.height,
  };
  const size = Math.max(1, Math.min(rect.width, rect.height));
  const radiusScale = size / (2 * Math.max(1e-8, view.radius));
  const screen = view.minWidth && view.minWidth > 0 ? Math.min(radiusScale, rect.width / view.minWidth) : radiusScale;
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const target: Vec = view.target ?? [0, 0, 0];
  const eye = unit(view.eye ?? [4, -6, 3.6]) ?? [0, 0, 1];
  const defaultUp: Vec = Math.abs(eye[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1];
  const right = unit(cross(view.up ?? defaultUp, eye)) ?? unit(cross(defaultUp, eye))!;
  const up = cross(eye, right);
  const project = (point: Vec): Pixel => {
    const delta = sub(point, target);
    return [cx + dot(delta, right) * screen, cy - dot(delta, up) * screen];
  };
  return {
    rect,
    eye,
    project,
    depth: (point) => dot(sub(point, target), eye),
    hand: (anchor, press, pointer) => {
      const dx = pointer[0] - press[0],
        dy = pointer[1] - press[1];
      const [ax, ay] = project(anchor);
      const x = ax + dx,
        y = ay + dy;
      const parameter = (from: Vec, to: Vec, delta: boolean) => {
        const [x0, y0] = project(from),
          [x1, y1] = project(to);
        const vx = x1 - x0,
          vy = y1 - y0;
        const squared = vx * vx + vy * vy;
        return squared < 1e-10 ? 0 : ((delta ? dx : x - x0) * vx + (delta ? dy : y - y0) * vy) / squared;
      };
      return {
        dx: dx / size,
        dy: dy / size,
        along: (from, to) => parameter(from, to, false),
        deltaAlong: (from, to) => parameter(from, to, true),
        onPlane: (point, normal) => {
          const denominator = dot(eye, normal);
          if (Math.abs(denominator) < 1e-10) return null;
          const projected = add(target, add(scale(right, (x - cx) / screen), scale(up, (cy - y) / screen)));
          return add(projected, scale(eye, dot(sub(point, projected), normal) / denominator));
        },
      };
    },
  };
}

/** Marks lie in the actual plane of their rays, so a right angle may look oblique in the drawing. */
export function rightAngle(vertex: Vec, onFirstRay: Vec, onSecondRay: Vec, size: number, tone: Tone = 'teal'): DiagramLine {
  const a = unit(sub(onFirstRay, vertex)),
    b = unit(sub(onSecondRay, vertex));
  if (!a || !b || Math.abs(dot(a, b)) > 1e-7) return { points: [], tone };
  const first = scale(a, size),
    second = scale(b, size);
  return { points: [add(vertex, first), add(vertex, add(first, second)), add(vertex, second)], tone, width: 2.3 };
}

export function arc(vertex: Vec, onFirstRay: Vec, onSecondRay: Vec, radius: number, tone: Tone = 'gold'): DiagramLine {
  const a = unit(sub(onFirstRay, vertex)),
    b = unit(sub(onSecondRay, vertex));
  if (!a || !b) return { points: [], tone };
  const cosine = Math.max(-1, Math.min(1, dot(a, b)));
  const tangent = unit(sub(b, scale(a, cosine)));
  if (!tangent) return { points: [], tone };
  const angle = Math.acos(cosine);
  const segments = Math.max(4, Math.ceil(angle * 22));
  const points = Array.from({ length: segments + 1 }, (_, i) => {
    const t = (angle * i) / segments;
    return add(vertex, add(scale(a, radius * Math.cos(t)), scale(tangent, radius * Math.sin(t))));
  });
  return { points, tone, width: 3.2 };
}

export function reading(value: number, digits = 2): string {
  const mark = measured(value, digits, appLocale());
  return mark.prefix + mark.text;
}
