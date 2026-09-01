/** Pure display geometry shared by sketch rendering, picking, marquee and fit. */

import type { Sketch, SketchCircle, SketchLabelPlacement, SketchLine } from '../model/types';
import { angleMark } from './sketchAngle';
import { smoothClosedPoints } from './sketchCloud';
import { blobLabelAnchor, insidePolygon } from './sketchPick';
import { smoothOpenPoints } from './sketchStroke';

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

/** Visible line spans in model coordinates, including finite ray/line continuations. */
export function sketchVisibleLineSegments(sketch: Pick<Sketch, 'points' | 'lines'>): { a: SketchPt; b: SketchPt }[] {
  const byId = new Map(sketch.points.map((point) => [point.id, point]));
  return sketch.lines.flatMap((line) => {
    const a = byId.get(line.a);
    const b = byId.get(line.b);
    if (!a || !b) return [];
    const [from, to] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
    return [{ a: from, b: to }];
  });
}

/**
 * The exact plane-label anchor rendered by `SketchArtwork`, returned in model coordinates.
 * `blobLabelAnchor` operates in SVG's y-down space, including its deterministic fallback
 * perpendicular, so mirror both inputs and its answer rather than approximating that shift.
 */
export function sketchBlobLabelAnchor(
  path: readonly SketchPt[],
  lines: readonly { a: SketchPt; b: SketchPt }[],
  clearance: number,
): SketchPt {
  const display = ([x, y]: SketchPt): SketchPt => [x, -y];
  const anchor = blobLabelAnchor(
    smoothClosedPoints(path).map(display),
    lines.map((line) => ({ a: display(line.a), b: display(line.b) })),
    clearance,
  );
  return [anchor[0], -anchor[1]];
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

export function expandedSketchRect(rect: SketchRect, amount: number): SketchRect {
  return {
    minX: rect.minX - amount,
    minY: rect.minY - amount,
    maxX: rect.maxX + amount,
    maxY: rect.maxY + amount,
  };
}

/**
 * Conservative glyph bounds in sketch units. Font raster metrics are device-dependent,
 * so fit and SVG masks use an upper estimate rather than measuring at the current zoom.
 */
export function sketchTextBounds(
  at: SketchPt,
  text: string,
  fontSize: number,
  anchor: 'start' | 'middle' = 'start',
): SketchRect {
  const glyphs = Math.max(1, Array.from(text).length);
  const width = glyphs * fontSize * 0.78;
  const halo = SKETCH_UNIT * 0.18;
  const minX = anchor === 'middle' ? at[0] - width / 2 : at[0];
  return {
    minX: minX - halo,
    minY: at[1] - fontSize - halo,
    maxX: minX + width + halo,
    maxY: at[1] + fontSize * 0.45 + halo,
  };
}

/** Applies the persisted model-space adjustment shared by every object-owned label. */
export function sketchPlacedTextAnchor(
  automatic: SketchPt,
  placement: SketchLabelPlacement | undefined,
): SketchPt {
  const [dx, dy] = placement?.offset ?? [0, 0];
  return [automatic[0] + dx, automatic[1] + dy];
}

/** One source of truth for placed text in fit, hit testing and marquee selection. */
export function sketchPlacedTextBounds(
  automatic: SketchPt,
  text: string,
  fontSize: number,
  anchor: 'start' | 'middle',
  placement: SketchLabelPlacement | undefined,
): SketchRect | null {
  if (text === '' || placement?.hidden) return null;
  return sketchTextBounds(sketchPlacedTextAnchor(automatic, placement), text, fontSize, anchor);
}

/** Caption anchor in model coordinates (positive y points up). */
export function lineCaptionAnchor(a: SketchPt, b: SketchPt): SketchPt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  let px = -dy / length;
  let py = dx / length;
  if (py < 0) {
    px = -px;
    py = -py;
  }
  const reach = SKETCH_UNIT * 0.62;
  return [(a[0] + b[0]) / 2 + px * reach, (a[1] + b[1]) / 2 + py * reach];
}

/** Visible ink bounds, including curved paths, annotations, captions and arrowheads. */
export function sketchDisplayBounds(sketch: Sketch): SketchRect | null {
  let bounds: SketchRect | null = null;
  const byId = new Map(sketch.points.map((point) => [point.id, point]));
  const lineSegments = sketchVisibleLineSegments(sketch);

  for (const point of sketch.points) {
    bounds = includeRect(bounds, expandedSketchRect(pointRect([point.x, point.y]), SKETCH_UNIT * 0.22));
    const nameBounds = sketchPlacedTextBounds(
      [point.x + SKETCH_UNIT * 0.3, point.y + SKETCH_UNIT * 0.3],
      point.name,
      SKETCH_UNIT,
      'start',
      point.labelPlacement,
    );
    if (nameBounds) bounds = includeRect(bounds, nameBounds);
  }
  for (const label of sketch.labels) {
    if (label.text.trim() === '') {
      bounds = includeRect(bounds, expandedSketchRect(pointRect([label.x, label.y]), SKETCH_UNIT * 0.42));
      bounds = includeRect(bounds, sketchTextBounds(
        [label.x + SKETCH_UNIT * 0.65, label.y],
        'надпись…',
        SKETCH_UNIT * 0.85,
      ));
    } else {
      bounds = includeRect(bounds, sketchTextBounds([label.x, label.y], label.text, SKETCH_UNIT * 0.95));
    }
  }
  for (const blob of sketch.blobs) {
    const curve = smoothClosedPoints(blob.path);
    const found = pathBounds(curve);
    if (found) bounds = includeRect(bounds, found);
    if (blob.label && curve.length > 0) {
      const centre = sketchBlobLabelAnchor(blob.path, lineSegments, SKETCH_UNIT * 0.9);
      const labelBounds = sketchPlacedTextBounds(centre, blob.label, SKETCH_UNIT * 1.5, 'middle', blob.labelPlacement);
      if (labelBounds) bounds = includeRect(bounds, labelBounds);
    }
  }
  for (const stroke of sketch.strokes) {
    const curve = smoothOpenPoints(stroke.path);
    const found = pathBounds(curve);
    if (found) bounds = includeRect(bounds, found);
    if (stroke.arrow && curve.length > 0) {
      bounds = includeRect(bounds, expandedSketchRect(pointRect(curve[curve.length - 1]), SKETCH_UNIT * 0.65));
    }
  }
  for (const circle of sketch.circles) {
    bounds = includeRect(bounds, expandedSketchRect(rotatedEllipseBounds(circle), SKETCH_UNIT * 0.12));
  }
  for (const line of sketch.lines) {
    const a = byId.get(line.a);
    const b = byId.get(line.b);
    if (!a || !b) continue;
    const [from, to] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
    // Tick, parallel and perpendicular glyphs extend off the centreline. A single fixed
    // expansion is deliberately conservative and keeps those marks inside masks as well.
    const markPadding = line.equalMarks > 0 || line.parallelMarks > 0 || !!line.perpendicularTo
      ? SKETCH_UNIT * 0.7
      : 0;
    bounds = includeRect(bounds, expandedSketchRect(pathBounds([from, to])!, markPadding));
    if (line.kind === 'vector' || line.kind === 'ray') {
      bounds = includeRect(bounds, expandedSketchRect(pointRect(to), SKETCH_UNIT * 0.65));
    }
    if (line.caption) {
      const captionBounds = sketchPlacedTextBounds(
        lineCaptionAnchor([a.x, a.y], [b.x, b.y]),
        line.caption,
        SKETCH_UNIT * 0.9,
        'middle',
        line.labelPlacement,
      );
      if (captionBounds) bounds = includeRect(bounds, captionBounds);
    }
  }
  for (const area of sketch.areas) {
    const path = area.points.flatMap((id) => {
      const point = byId.get(id);
      return point ? [[point.x, point.y] as SketchPt] : [];
    });
    if (path.length === area.points.length) {
      const found = pathBounds(path);
      if (found) bounds = includeRect(bounds, expandedSketchRect(found, SKETCH_UNIT * 0.12));
    }
  }
  for (const angle of sketch.angles) {
    const vertex = byId.get(angle.vertex);
    const a = byId.get(angle.a);
    const b = byId.get(angle.b);
    if (!vertex || !a || !b) continue;
    const mark = angleMark(
      [vertex.x, vertex.y],
      [a.x, a.y],
      [b.x, b.y],
      SKETCH_UNIT * 1.1,
      { arcs: angle.arcs, square: angle.square },
    );
    if (!mark) continue;
    if (mark.square) {
      const found = pathBounds(mark.square);
      if (found) bounds = includeRect(bounds, expandedSketchRect(found, SKETCH_UNIT * 0.12));
    } else {
      const radius = Math.max(...mark.radii, 0);
      bounds = includeRect(bounds, expandedSketchRect(pointRect([vertex.x, vertex.y]), radius + SKETCH_UNIT * 0.12));
    }
    if (angle.label) {
      const labelBounds = sketchPlacedTextBounds(
        mark.labelAt,
        angle.label,
        SKETCH_UNIT * 0.9,
        'middle',
        angle.labelPlacement,
      );
      if (labelBounds) bounds = includeRect(bounds, labelBounds);
    }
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

/** Inclusive intersection for text hit targets and marquee selection. */
export function sketchRectsIntersect(one: SketchRect, two: SketchRect): boolean {
  return one.minX <= two.maxX && one.maxX >= two.minX
    && one.minY <= two.maxY && one.maxY >= two.minY;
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

/** Marquee intersection over the exact open curve pieces emitted to SVG. */
export function smoothOpenIntersectsRect(path: readonly SketchPt[], rect: SketchRect): boolean {
  return polylineIntersectsRect(smoothOpenPoints(path), rect);
}

export function polygonIntersectsRect(path: readonly SketchPt[], rect: SketchRect): boolean {
  if (polylineIntersectsRect([...path, ...(path.length > 0 ? [path[0]] : [])], rect)) return true;
  const corners: SketchPt[] = [
    [rect.minX, rect.minY], [rect.maxX, rect.minY], [rect.maxX, rect.maxY], [rect.minX, rect.maxY],
  ];
  return corners.some((corner) => insidePolygon(corner, path));
}

/** Marquee intersection over the exact closed curve pieces emitted to SVG. */
export function smoothClosedIntersectsRect(path: readonly SketchPt[], rect: SketchRect): boolean {
  return polygonIntersectsRect(smoothClosedPoints(path), rect);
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

function polynomialValue(coefficients: readonly number[], x: number): number {
  return coefficients.reduce((value, coefficient) => value * x + coefficient, 0);
}

function polynomialScale(coefficients: readonly number[], x: number): number {
  const magnitude = Math.abs(x);
  return coefficients.reduce((value, coefficient) => value * magnitude + Math.abs(coefficient), 0);
}

/**
 * Every real root of a polynomial up to degree four.
 *
 * Both ellipse intersection and nearest-point geometry reduce to a quartic in
 * `tan(angle / 2)`. Recursing through the derivative splits the real line into monotone
 * intervals, so ordinary roots are bracketed and repeated roots (tangencies) are found at
 * a derivative root instead of being lost because their sign never changes.
 */
function realPolynomialRoots(raw: readonly number[]): number[] {
  const largest = Math.max(...raw.map(Math.abs));
  if (!Number.isFinite(largest) || largest === 0) return [];
  const coefficients = raw.map((value) => value / largest);
  while (coefficients.length > 1 && Math.abs(coefficients[0]) <= Number.EPSILON * 64) coefficients.shift();
  const degree = coefficients.length - 1;
  if (degree === 0) return [];
  if (degree === 1) return [-coefficients[1] / coefficients[0]];

  const derivative = coefficients.slice(0, -1).map((value, index) => value * (degree - index));
  const critical = realPolynomialRoots(derivative).filter(Number.isFinite).sort((a, b) => a - b);
  const bound = 1 + Math.max(...coefficients.slice(1).map((value) => Math.abs(value / coefficients[0])));
  const cuts = [-bound, ...critical.filter((value) => value > -bound && value < bound), bound];
  const roots: number[] = [];
  const nearZero = (x: number): boolean =>
    Math.abs(polynomialValue(coefficients, x)) <= 1e-11 * Math.max(1, polynomialScale(coefficients, x));
  const add = (root: number): void => {
    if (!Number.isFinite(root)) return;
    if (!roots.some((value) => Math.abs(value - root) <= 1e-8 * Math.max(1, Math.abs(value), Math.abs(root)))) {
      roots.push(root);
    }
  };

  for (const point of cuts) if (nearZero(point)) add(point);
  for (const point of critical) if (point >= -bound && point <= bound && nearZero(point)) add(point);
  for (let index = 0; index + 1 < cuts.length; index += 1) {
    let low = cuts[index];
    let high = cuts[index + 1];
    let atLow = polynomialValue(coefficients, low);
    const atHigh = polynomialValue(coefficients, high);
    if (atLow === 0 || atHigh === 0 || Math.sign(atLow) === Math.sign(atHigh)) continue;
    for (let iteration = 0; iteration < 96; iteration += 1) {
      const middle = (low + high) / 2;
      const atMiddle = polynomialValue(coefficients, middle);
      if (atMiddle === 0 || high - low <= 1e-14 * Math.max(1, Math.abs(middle))) {
        low = middle;
        high = middle;
        break;
      }
      if (Math.sign(atMiddle) === Math.sign(atLow)) {
        low = middle;
        atLow = atMiddle;
      } else {
        high = middle;
      }
    }
    add((low + high) / 2);
  }
  return roots.sort((a, b) => a - b);
}

function ellipsePoint(
  circle: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>,
  angle: number,
): SketchPt {
  const rotation = ((circle.rotation ?? 0) * Math.PI) / 180;
  const x = circle.rx * Math.cos(angle);
  const y = circle.ry * Math.sin(angle);
  return [
    circle.cx + x * Math.cos(rotation) - y * Math.sin(rotation),
    circle.cy + x * Math.sin(rotation) + y * Math.cos(rotation),
  ];
}

/**
 * Converts an implicit ellipse residual into a first-order distance in drawing units.
 * A fixed normalized residual is not a geometric tolerance: on a tiny circle it can
 * accept a visible gap, while on a large ellipse the same residual describes a much
 * larger world-space error.
 */
function ellipseEquationWorldError(
  point: readonly [number, number],
  circle: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>,
): number {
  const rotation = -((circle.rotation ?? 0) * Math.PI) / 180;
  const dx = point[0] - circle.cx;
  const dy = point[1] - circle.cy;
  const x = dx * Math.cos(rotation) - dy * Math.sin(rotation);
  const y = dx * Math.sin(rotation) + dy * Math.cos(rotation);
  const normalizedX = x / circle.rx;
  const normalizedY = y / circle.ry;
  const residual = Math.abs(normalizedX * normalizedX + normalizedY * normalizedY - 1);
  const gradient = 2 * Math.hypot(normalizedX / circle.rx, normalizedY / circle.ry);
  return gradient > Number.MIN_VALUE ? residual / gradient : Infinity;
}

function ellipseWorldTolerance(
  point: readonly [number, number],
  circle: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry'>,
): number {
  const scale = Math.max(
    Number.MIN_VALUE,
    Math.abs(point[0]),
    Math.abs(point[1]),
    Math.abs(circle.cx),
    Math.abs(circle.cy),
    circle.rx,
    circle.ry,
  );
  return 4096 * Number.EPSILON * scale;
}

/** Exact intersections of a visible segment and a rotated ellipse, including tangency. */
export function lineEllipseIntersections(
  a: readonly [number, number],
  b: readonly [number, number],
  circle: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>,
): SketchPt[] {
  if (![circle.cx, circle.cy, circle.rx, circle.ry, circle.rotation ?? 0].every(Number.isFinite)
    || circle.rx <= 0 || circle.ry <= 0) return [];
  const local = (point: readonly [number, number]): SketchPt => {
    const rotation = -((circle.rotation ?? 0) * Math.PI) / 180;
    const dx = point[0] - circle.cx;
    const dy = point[1] - circle.cy;
    return [
      (dx * Math.cos(rotation) - dy * Math.sin(rotation)) / circle.rx,
      (dx * Math.sin(rotation) + dy * Math.cos(rotation)) / circle.ry,
    ];
  };
  const from = local(a);
  const to = local(b);
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const aa = dx * dx + dy * dy;
  if (aa <= 1e-24) return [];
  const bb = 2 * (from[0] * dx + from[1] * dy);
  const cc = from[0] * from[0] + from[1] * from[1] - 1;
  const discriminant = bb * bb - 4 * aa * cc;
  const tolerance = 1e-12 * Math.max(1, bb * bb, Math.abs(4 * aa * cc));
  if (discriminant < -tolerance) return [];
  const parameters: number[] = [];
  if (Math.abs(discriminant) <= tolerance) {
    parameters.push(-bb / (2 * aa));
  } else {
    const root = Math.sqrt(discriminant);
    const stable = -0.5 * (bb + (bb < 0 ? -root : root));
    if (Math.abs(stable) > 1e-18) parameters.push(stable / aa, cc / stable);
    else parameters.push((-bb - root) / (2 * aa), (-bb + root) / (2 * aa));
  }
  const points: SketchPt[] = [];
  for (const parameter of parameters) {
    if (parameter < -1e-9 || parameter > 1 + 1e-9) continue;
    const clamped = Math.max(0, Math.min(1, parameter));
    const point: SketchPt = [a[0] + (b[0] - a[0]) * clamped, a[1] + (b[1] - a[1]) * clamped];
    if (!points.some((candidate) => Math.hypot(candidate[0] - point[0], candidate[1] - point[1]) <= 1e-8)) {
      points.push(point);
    }
  }
  return points;
}

/**
 * Discrete intersections of two arbitrarily rotated ellipses.
 *
 * Parameterising the first outline and substituting it into the second ellipse equation
 * gives a quartic in `tan(angle / 2)`. `realPolynomialRoots` deliberately retains repeated
 * roots, so an exact external or internal tangency contributes one snap point. Coincident
 * outlines have infinitely many intersections and therefore contribute none.
 */
export function ellipseEllipseIntersections(
  one: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>,
  two: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>,
): SketchPt[] {
  if (![one.cx, one.cy, one.rx, one.ry, one.rotation ?? 0,
    two.cx, two.cy, two.rx, two.ry, two.rotation ?? 0].every(Number.isFinite)
    || one.rx <= 0 || one.ry <= 0 || two.rx <= 0 || two.ry <= 0) return [];
  const relative = (((one.rotation ?? 0) - (two.rotation ?? 0)) * Math.PI) / 180;
  const twoRotation = -((two.rotation ?? 0) * Math.PI) / 180;
  const centreDx = one.cx - two.cx;
  const centreDy = one.cy - two.cy;
  const offset: SketchPt = [
    (centreDx * Math.cos(twoRotation) - centreDy * Math.sin(twoRotation)) / two.rx,
    (centreDx * Math.sin(twoRotation) + centreDy * Math.cos(twoRotation)) / two.ry,
  ];
  const cosineAxis: SketchPt = [
    one.rx * Math.cos(relative) / two.rx,
    one.rx * Math.sin(relative) / two.ry,
  ];
  const sineAxis: SketchPt = [
    -one.ry * Math.sin(relative) / two.rx,
    one.ry * Math.cos(relative) / two.ry,
  ];
  const dot = (a: SketchPt, b: SketchPt): number => a[0] * b[0] + a[1] * b[1];
  const cos2 = dot(cosineAxis, cosineAxis);
  const sin2 = dot(sineAxis, sineAxis);
  const sinCos = 2 * dot(cosineAxis, sineAxis);
  const cos = 2 * dot(offset, cosineAxis);
  const sin = 2 * dot(offset, sineAxis);
  const constant = dot(offset, offset) - 1;
  const equationScale = Math.max(1, Math.abs(cos2), Math.abs(sin2), Math.abs(sinCos), Math.abs(cos), Math.abs(sin), Math.abs(constant));
  if (Math.max(Math.abs(cos2 - 1), Math.abs(sin2 - 1), Math.abs(sinCos), Math.abs(cos), Math.abs(sin), Math.abs(constant + 1))
    <= 1e-12 * equationScale) return [];
  const polynomial = [
    cos2 - cos + constant,
    -2 * sinCos + 2 * sin,
    -2 * cos2 + 4 * sin2 + 2 * constant,
    2 * sinCos + 2 * sin,
    cos2 + cos + constant,
  ];
  const angles = realPolynomialRoots(polynomial).map((root) => 2 * Math.atan(root));
  // `tan(angle / 2)` omits angle π. It is a root precisely when the quartic's leading
  // coefficient vanishes, and checking it directly is both clearer and numerically safer
  // than inventing an enormous surrogate root.
  const omittedPoint = ellipsePoint(one, Math.PI);
  if (ellipseEquationWorldError(omittedPoint, two) <= ellipseWorldTolerance(omittedPoint, two)) angles.push(Math.PI);
  const scale = Math.max(Number.MIN_VALUE, one.rx, one.ry, two.rx, two.ry);
  const points: SketchPt[] = [];
  for (const angle of angles) {
    const point = ellipsePoint(one, angle);
    if (ellipseEquationWorldError(point, two) > ellipseWorldTolerance(point, two)) continue;
    if (!points.some((candidate) => Math.hypot(candidate[0] - point[0], candidate[1] - point[1]) <= 1e-6 * scale)) {
      points.push(point);
    }
  }
  return points;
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

/** Global nearest point on a rotated ellipse outline, for points inside or outside it. */
export function ellipseClosestPoint(point: SketchPt, circle: SketchCircle): SketchPt {
  const radians = -((circle.rotation ?? 0) * Math.PI) / 180;
  const dx = point[0] - circle.cx;
  const dy = point[1] - circle.cy;
  const localX = dx * Math.cos(radians) - dy * Math.sin(radians);
  const localY = dx * Math.sin(radians) + dy * Math.cos(radians);
  const a = circle.rx;
  const b = circle.ry;
  // Stationary distances satisfy
  // (b²-a²)sinθcosθ + a·x·sinθ - b·y·cosθ = 0. Under
  // z=tan(θ/2) this is a quartic; enumerating every real root and comparing the actual
  // distances makes the choice global. A single Newton seed can converge to the opposite
  // maximum for a long, thin ellipse and an interior point.
  const stationary = realPolynomialRoots([
    b * localY,
    2 * (a * a - b * b + a * localX),
    0,
    2 * (b * b - a * a + a * localX),
    -b * localY,
  ]).map((root) => 2 * Math.atan(root));
  const candidates = [0, Math.PI / 2, Math.PI, -Math.PI / 2, ...stationary];
  let bestAngle = candidates[0];
  let bestDistance = Infinity;
  for (const angle of candidates) {
    const candidateX = a * Math.cos(angle);
    const candidateY = b * Math.sin(angle);
    const candidateDistance = (candidateX - localX) ** 2 + (candidateY - localY) ** 2;
    if (candidateDistance < bestDistance) {
      bestDistance = candidateDistance;
      bestAngle = angle;
    }
  }
  const nearestX = a * Math.cos(bestAngle);
  const nearestY = b * Math.sin(bestAngle);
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
