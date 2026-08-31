/** Pure display geometry shared by sketch rendering, picking, marquee and fit. */

import type { Sketch, SketchCircle, SketchLine } from '../model/types';
import { insidePolygon } from './sketchPick';

export type SketchPt = [number, number];
export interface SketchRect { minX: number; minY: number; maxX: number; maxY: number }

/** Common drawing unit for marks and the finite textbook continuation of rays/lines. */
export const SKETCH_UNIT = 0.6;

export function lineDisplayEnds(
  a: SketchPt,
  b: SketchPt,
  kind: NonNullable<SketchLine['kind']> = 'segment',
): [SketchPt, SketchPt] {
  if (kind === 'segment' || kind === 'vector') return [a, b];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const reach = Math.max(SKETCH_UNIT * 3, length * 0.35);
  if (kind === 'ray') return [a, [b[0] + ux * reach, b[1] + uy * reach]];
  return [[a[0] - ux * reach, a[1] - uy * reach], [b[0] + ux * reach, b[1] + uy * reach]];
}

export function pathBounds(path: readonly SketchPt[]): SketchRect | null {
  if (path.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of path) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

export function rotatedEllipseBounds(circle: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>): SketchRect {
  const radians = ((circle.rotation ?? 0) * Math.PI) / 180;
  const extentX = Math.hypot(circle.rx * Math.cos(radians), circle.ry * Math.sin(radians));
  const extentY = Math.hypot(circle.rx * Math.sin(radians), circle.ry * Math.cos(radians));
  return {
    minX: circle.cx - extentX,
    minY: circle.cy - extentY,
    maxX: circle.cx + extentX,
    maxY: circle.cy + extentY,
  };
}

function includeRect(target: SketchRect | null, rect: SketchRect): SketchRect {
  if (!target) return { ...rect };
  return {
    minX: Math.min(target.minX, rect.minX),
    minY: Math.min(target.minY, rect.minY),
    maxX: Math.max(target.maxX, rect.maxX),
    maxY: Math.max(target.maxY, rect.maxY),
  };
}

function pointRect([x, y]: SketchPt): SketchRect {
  return { minX: x, minY: y, maxX: x, maxY: y };
}

/** Visible ink bounds, including rotated ellipses and finite ray/line continuations. */
export function sketchDisplayBounds(sketch: Sketch): SketchRect | null {
  let bounds: SketchRect | null = null;
  const byId = new Map(sketch.points.map((point) => [point.id, point]));
  for (const point of sketch.points) bounds = includeRect(bounds, pointRect([point.x, point.y]));
  for (const label of sketch.labels) bounds = includeRect(bounds, pointRect([label.x, label.y]));
  for (const blob of sketch.blobs) {
    const found = pathBounds(blob.path);
    if (found) bounds = includeRect(bounds, found);
  }
  for (const stroke of sketch.strokes) {
    const found = pathBounds(stroke.path);
    if (found) bounds = includeRect(bounds, found);
  }
  for (const circle of sketch.circles) bounds = includeRect(bounds, rotatedEllipseBounds(circle));
  for (const line of sketch.lines) {
    const a = byId.get(line.a);
    const b = byId.get(line.b);
    if (!a || !b) continue;
    const [from, to] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
    bounds = includeRect(bounds, pathBounds([from, to])!);
  }
  return bounds;
}

export function rectFromPoints(one: SketchPt, two: SketchPt): SketchRect {
  return {
    minX: Math.min(one[0], two[0]),
    minY: Math.min(one[1], two[1]),
    maxX: Math.max(one[0], two[0]),
    maxY: Math.max(one[1], two[1]),
  };
}

export function pointInRect([x, y]: SketchPt, rect: SketchRect): boolean {
  return x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY;
}

/** Inclusive Liang–Barsky clipping: true only when the visible segment touches the rect. */
export function segmentIntersectsRect(a: SketchPt, b: SketchPt, rect: SketchRect): boolean {
  if (pointInRect(a, rect) || pointInRect(b, rect)) return true;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let low = 0;
  let high = 1;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const ratio = q / p;
    if (p < 0) low = Math.max(low, ratio);
    else high = Math.min(high, ratio);
    return low <= high;
  };
  return clip(-dx, a[0] - rect.minX)
    && clip(dx, rect.maxX - a[0])
    && clip(-dy, a[1] - rect.minY)
    && clip(dy, rect.maxY - a[1]);
}

export function polylineIntersectsRect(path: readonly SketchPt[], rect: SketchRect): boolean {
  if (path.some((point) => pointInRect(point, rect))) return true;
  for (let index = 0; index + 1 < path.length; index += 1) {
    if (segmentIntersectsRect(path[index], path[index + 1], rect)) return true;
  }
  return false;
}

export function polygonIntersectsRect(path: readonly SketchPt[], rect: SketchRect): boolean {
  if (polylineIntersectsRect([...path, ...(path.length > 0 ? [path[0]] : [])], rect)) return true;
  const corners: SketchPt[] = [
    [rect.minX, rect.minY], [rect.maxX, rect.minY], [rect.maxX, rect.maxY], [rect.minX, rect.maxY],
  ];
  return corners.some((corner) => insidePolygon(corner, path));
}

function ellipseLocal(point: SketchPt, circle: SketchCircle): SketchPt {
  const radians = -((circle.rotation ?? 0) * Math.PI) / 180;
  const dx = point[0] - circle.cx;
  const dy = point[1] - circle.cy;
  return [
    (dx * Math.cos(radians) - dy * Math.sin(radians)) / circle.rx,
    (dx * Math.sin(radians) + dy * Math.cos(radians)) / circle.ry,
  ];
}

function unitCircleIntersectsSegment(a: SketchPt, b: SketchPt): boolean {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const aa = dx * dx + dy * dy;
  if (aa < 1e-12) return Math.abs(a[0] * a[0] + a[1] * a[1] - 1) < 1e-9;
  const bb = 2 * (a[0] * dx + a[1] * dy);
  const cc = a[0] * a[0] + a[1] * a[1] - 1;
  const discriminant = bb * bb - 4 * aa * cc;
  if (discriminant < -1e-12) return false;
  const root = Math.sqrt(Math.max(0, discriminant));
  const one = (-bb - root) / (2 * aa);
  const two = (-bb + root) / (2 * aa);
  return (one >= 0 && one <= 1) || (two >= 0 && two <= 1);
}

/** Selects an outline crossing, or an ellipse wholly contained by the marquee. */
export function ellipseOutlineIntersectsRect(circle: SketchCircle, rect: SketchRect): boolean {
  const bounds = rotatedEllipseBounds(circle);
  if (bounds.minX >= rect.minX && bounds.maxX <= rect.maxX
    && bounds.minY >= rect.minY && bounds.maxY <= rect.maxY) return true;
  const corners: SketchPt[] = [
    [rect.minX, rect.minY], [rect.maxX, rect.minY], [rect.maxX, rect.maxY], [rect.minX, rect.maxY],
  ];
  for (let index = 0; index < corners.length; index += 1) {
    if (unitCircleIntersectsSegment(
      ellipseLocal(corners[index], circle),
      ellipseLocal(corners[(index + 1) % corners.length], circle),
    )) return true;
  }
  return false;
}

/** Numeric nearest point on a rotated ellipse outline. */
export function ellipseClosestPoint(point: SketchPt, circle: SketchCircle): SketchPt {
  const radians = -((circle.rotation ?? 0) * Math.PI) / 180;
  const dx = point[0] - circle.cx;
  const dy = point[1] - circle.cy;
  const localX = dx * Math.cos(radians) - dy * Math.sin(radians);
  const localY = dx * Math.sin(radians) + dy * Math.cos(radians);
  const signX = localX < 0 ? -1 : 1;
  const signY = localY < 0 ? -1 : 1;
  const x = Math.abs(localX);
  const y = Math.abs(localY);
  if (x < 1e-12 && y < 1e-12) return [circle.cx + circle.rx, circle.cy];
  let angle = Math.atan2(y * circle.rx, x * circle.ry);
  for (let iteration = 0; iteration < 16; iteration += 1) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const ex = circle.rx * cos;
    const ey = circle.ry * sin;
    const first = (ex - x) * (-circle.rx * sin) + (ey - y) * (circle.ry * cos);
    const second = circle.rx * circle.rx * sin * sin
      + circle.ry * circle.ry * cos * cos
      - (ex - x) * circle.rx * cos
      - (ey - y) * circle.ry * sin;
    if (Math.abs(second) < 1e-12) break;
    const step = first / second;
    angle -= step;
    if (Math.abs(step) < 1e-10) break;
  }
  const nearestX = signX * circle.rx * Math.cos(angle);
  const nearestY = signY * circle.ry * Math.sin(angle);
  const world = -radians;
  return [
    circle.cx + nearestX * Math.cos(world) - nearestY * Math.sin(world),
    circle.cy + nearestX * Math.sin(world) + nearestY * Math.cos(world),
  ];
}

/** Numeric nearest-outline distance for direct picking of a rotated ellipse. */
export function ellipseOutlineDistance(point: SketchPt, circle: SketchCircle): number {
  const nearest = ellipseClosestPoint(point, circle);
  return Math.hypot(nearest[0] - point[0], nearest[1] - point[1]);
}