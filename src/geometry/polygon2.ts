/**
 * Flat polygons in ordinary numbers — the point-in-polygon tests of the net, the projection
 * and the face parameters. Approximate by design (see `vec.ts`); exact decisions use `src/math`.
 */

import type { Pt2 } from './vec';

/** Twice the signed area of the triangle `from → to → at`: positive when `at` is left of the line. */
export function cross2(from: Pt2, to: Pt2, at: Pt2): number {
  return (to[0] - from[0]) * (at[1] - from[1]) - (to[1] - from[1]) * (at[0] - from[0]);
}

/**
 * Whether a point lies inside a convex polygon of either orientation; the boundary counts as
 * inside, with a tolerance that follows the polygon's own scale.
 */
export function insideConvex(polygon: readonly Pt2[], at: Pt2): boolean {
  if (polygon.length < 3) return false;
  let scaleOf = 0;
  for (const p of polygon) scaleOf = Math.max(scaleOf, Math.abs(p[0]), Math.abs(p[1]));
  const eps = 1e-9 * Math.max(1, scaleOf) ** 2;

  let positive = 0;
  let negative = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const value = cross2(polygon[i], polygon[(i + 1) % polygon.length], at);
    if (value > eps) positive += 1;
    else if (value < -eps) negative += 1;
  }
  // A convex polygon: the point is inside if all the turns go the same way.
  return positive === 0 || negative === 0;
}
