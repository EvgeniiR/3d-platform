/**
 * Circles on the drawings.
 *
 * The exact model keeps a circle as centre, plane and squared radius. Drawing it is a
 * numeric matter, and it takes two shapes:
 *
 * - in space and on the net it stays a circle, because unfolding a face is an isometry;
 * - on the orthographic drawing it becomes an ellipse, because a parallel projection
 *   keeps ratios along a direction but not between directions.
 *
 * The ellipse is not an approximation of the circle: a parallel projection of a circle
 * is exactly an ellipse, and its axes follow from two conjugate semi-diameters — the
 * images of two perpendicular radii — by Rytz's construction.
 *
 * The module knows about neither three.js nor React, only numbers.
 */

import { add, cross, EPS, scale, sub, unit, type Pt2, type Vec } from './vec';

/** Two unit vectors of the circle's plane. Which ones does not matter: a circle is symmetric. */
export function circleFrame(normal: Vec): { u: Vec; w: Vec } | null {
  const n = unit(normal);
  if (!n) return null;
  // The reference vector is deliberately taken not along the normal, otherwise the product is zero.
  const aside: Vec = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = unit(cross(n, aside));
  if (!u) return null;
  return { u, w: cross(n, u) };
}

/**
 * A closed polyline along a circle. The number of links is constant: on screen a circle
 * takes at most a few hundred pixels, 96 links are indistinguishable from a smooth arc,
 * and making their count depend on the scale would mean rebuilding the line at every camera turn.
 */
export function circlePath(center: Vec, normal: Vec, radius: number, segments = 96): Vec[] {
  const frame = circleFrame(normal);
  if (!frame || radius <= 0) return [];
  const points: Vec[] = [];
  for (let index = 0; index < segments; index += 1) {
    const angle = (2 * Math.PI * index) / segments;
    points.push(add(
      center,
      add(scale(frame.u, radius * Math.cos(angle)), scale(frame.w, radius * Math.sin(angle))),
    ));
  }
  return points;
}

/**
 * The midpoint of the arc between two points of a circle.
 *
 * The midpoint of the chord must not be probed: it lies inside the circle, and therefore
 * inside the solid on whose surface the circle is drawn, and any piece of it would turn out
 * "hidden". A point on the circle itself lands on the surface, where the visibility rule
 * does tell the near side from the far one.
 */
export function arcMidpoint(center: Vec, radius: number, from: Vec, to: Vec): Vec {
  const chord: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
  const outward = unit(sub(chord, center));
  return outward ? add(center, scale(outward, radius)) : chord;
}

/** A polyline as pairs of neighbouring points — the form in which the scene's thick lines accept it. */
export function pathSpans(path: readonly Vec[]): [Vec, Vec][] {
  const spans: [Vec, Vec][] = [];
  for (let index = 0; index < path.length; index += 1) {
    spans.push([path[index], path[(index + 1) % path.length]]);
  }
  return spans;
}

export interface Ellipse {
  center: Pt2;
  /** The semi-major and semi-minor axes. */
  rx: number;
  ry: number;
  /** Rotation of the major axis in radians from the drawing's x axis. */
  angle: number;
}

/**
 * An ellipse from two conjugate semi-diameters.
 *
 * A point of the ellipse is c + f₁·cos t + f₂·sin t. The principal axes stand where the
 * derivative of the squared radius vanishes: t₀ = ½·arctan(2·f₁·f₂ / (|f₁|² − |f₂|²)),
 * and the second semi-axis gets t₀ + 90°.
 */
export function ellipseFromConjugate(center: Pt2, f1: Pt2, f2: Pt2): Ellipse | null {
  const at = (t: number): Pt2 => [
    f1[0] * Math.cos(t) + f2[0] * Math.sin(t),
    f1[1] * Math.cos(t) + f2[1] * Math.sin(t),
  ];
  const dotted = f1[0] * f2[0] + f1[1] * f2[1];
  const difference = (f1[0] * f1[0] + f1[1] * f1[1]) - (f2[0] * f2[0] + f2[1] * f2[1]);
  if (Math.abs(dotted) < EPS && Math.abs(difference) < EPS) {
    // The projection remained a circle: any pair of perpendicular radii is a pair of axes.
    const radius = Math.hypot(f1[0], f1[1]);
    return radius < EPS ? null : { center, rx: radius, ry: radius, angle: 0 };
  }

  const t0 = 0.5 * Math.atan2(2 * dotted, difference);
  const first = at(t0);
  const second = at(t0 + Math.PI / 2);
  const firstLength = Math.hypot(first[0], first[1]);
  const secondLength = Math.hypot(second[0], second[1]);
  if (Math.max(firstLength, secondLength) < EPS) return null;

  const major = firstLength >= secondLength ? first : second;
  return {
    center,
    rx: Math.max(firstLength, secondLength),
    ry: Math.min(firstLength, secondLength),
    angle: Math.atan2(major[1], major[0]),
  };
}

/**
 * A circle seen by a flat drawing. `flatten` is how the drawing carries a place into its
 * own coordinates; it is only required to be affine, and both the parallel projection and
 * the net layout are.
 */
export function projectedCircle(
  center: Vec,
  normal: Vec,
  radius: number,
  flatten: (at: Vec) => Pt2,
): Ellipse | null {
  const frame = circleFrame(normal);
  if (!frame || radius <= 0) return null;
  const middle = flatten(center);
  const along = flatten(add(center, scale(frame.u, radius)));
  const across = flatten(add(center, scale(frame.w, radius)));
  return ellipseFromConjugate(
    middle,
    [along[0] - middle[0], along[1] - middle[1]],
    [across[0] - middle[0], across[1] - middle[1]],
  );
}
