/**
 * Vectors in ordinary numbers — the shared tool of flat drawings.
 *
 * The platform's exact arithmetic lives in `src/math`; here the numbers are approximate, and
 * it cannot be otherwise: both the net and the projection need unit vectors, and a unit
 * vector is a vector divided by its own length, that is, a root, which in general is not
 * expressible in the set Σcᵢ√rᵢ. This does not change the exact model or the predicates
 * that decide whether a label is admissible. The values themselves are labelled exactly
 * when they are representable by the supported radicals, otherwise with `≈`.
 */

export type Vec = readonly [number, number, number];
export type Pt2 = readonly [number, number];

/**
 * Where we look from: in parallel (a detached drawing) or from a point (the scene camera).
 *
 * The type lives here, not next to the visibility rule, because everyone asks about the
 * view: the faces of a polyhedron, the round solids and the outline alike. Otherwise the
 * solids module and the visibility module would refer to each other in a circle.
 */
export type Eye = { kind: 'parallel'; direction: Vec } | { kind: 'point'; at: Vec };

/** An origin and two unit vectors — they carry a plane point into space and back. */
export interface Frame {
  origin: Vec;
  ex: Vec;
  ey: Vec;
}

export const EPS = 1e-9;

export function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a: Vec, k: number): Vec {
  return [a[0] * k, a[1] * k, a[2] * k];
}

export function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function dist(a: Vec, b: Vec): number {
  return length(sub(a, b));
}

export function mid(a: Vec, b: Vec): Vec {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

export function length(a: Vec): number {
  return Math.sqrt(dot(a, a));
}

export function unit(a: Vec): Vec | null {
  const size = length(a);
  return size < EPS ? null : [a[0] / size, a[1] / size, a[2] / size];
}

/** The component of a vector perpendicular to an axis (the axis must be a unit vector). */
export function reject(a: Vec, axis: Vec): Vec {
  return sub(a, scale(axis, dot(a, axis)));
}

/** The arithmetic mean of points — the centre the figure turns about. */
export function centroid(points: readonly Vec[]): Vec {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const count = Math.max(points.length, 1);
  return [x / count, y / count, z / count];
}
