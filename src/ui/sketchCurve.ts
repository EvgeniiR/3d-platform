/** Shared Catmull–Rom tessellation for rendered and interactive sketch curves. */

export type SketchCurvePoint = [number, number];

/**
 * Every stored span is split into this many straight pieces. Rendering, picking, bounds
 * and marquee selection all consume these exact pieces, so the number controls visual
 * smoothness only; it cannot make the interactive outline drift away from the SVG ink.
 */
export const CURVE_STEPS_PER_SPAN = 8;

function cubicPoint(
  p0: SketchCurvePoint,
  p1: SketchCurvePoint,
  p2: SketchCurvePoint,
  p3: SketchCurvePoint,
  t: number,
): SketchCurvePoint {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0])
      + (-p0[0] + p2[0]) * t
      + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
      + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1])
      + (-p0[1] + p2[1]) * t
      + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
      + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Samples the uniform Catmull–Rom curve through `points`.
 *
 * A closed outline needs at least three points; an open curve needs two. The first point
 * is emitted once, every span contributes its remaining samples, and a closed curve does
 * not repeat the first point because its SVG path and polygon consumers close it
 * explicitly.
 */
export function tessellateCatmullRom(
  points: readonly SketchCurvePoint[],
  closed: boolean,
  stepsPerSpan = CURVE_STEPS_PER_SPAN,
): SketchCurvePoint[] {
  if ((closed && points.length < 3) || (!closed && points.length < 2)) return [];
  if (!closed && points.length === 2) return points.map(([x, y]) => [x, y]);
  const steps = Math.max(1, Math.floor(stepsPerSpan));
  const count = points.length;
  const at = (index: number): SketchCurvePoint => {
    if (closed) return points[((index % count) + count) % count];
    return points[Math.min(Math.max(index, 0), count - 1)];
  };
  const spans = closed ? count : count - 1;
  const result: SketchCurvePoint[] = [[points[0][0], points[0][1]]];
  for (let span = 0; span < spans; span += 1) {
    for (let step = 1; step <= steps; step += 1) {
      // The closing sample is already represented by SVG/polygon closure. Omitting the
      // duplicate keeps area and point-in-polygon arithmetic stable at the seam.
      if (closed && span === spans - 1 && step === steps) continue;
      result.push(cubicPoint(at(span - 1), at(span), at(span + 1), at(span + 2), step / steps));
    }
  }
  return result;
}

/** SVG path over the same straight pieces every non-rendering consumer receives. */
export function tessellatedPathD(points: readonly SketchCurvePoint[], closed: boolean): string {
  const sampled = tessellateCatmullRom(points, closed);
  if (sampled.length === 0) return '';
  const path = sampled.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
  return closed ? `${path} Z` : path;
}
