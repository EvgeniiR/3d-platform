/**
 * Where a line «through a point, parallel to a direction» meets the surface of the body.
 *
 * Pure geometry over the hull's faces, exact throughout: the line is met with the plane of
 * every face it is not parallel to, and a crossing counts when it lies in the *closed* face
 * polygon, decided by exact signs. Nothing here knows scene ids beyond the ones the faces
 * carry, and nothing is built — `app/parallelConstructions.ts` turns the ends into point
 * definitions.
 *
 * The body is convex (the product scope), so the line meets its surface in no points, in
 * one (a touch: a vertex, or an edge or face whose plane the line only grazes), or in two —
 * the chord. A line lying in a face plane is a chord of that face, and its ends are found on
 * the edges through the neighbouring faces; a line along an edge is that edge, with both ends
 * on vertices.
 */

import { crossPlane } from '../geometry/cross';
import { planeFromPoints, type Plane } from '../geometry/section';
import { radCmp, radIsZero, radSign } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import type { FigureFace } from './figure';

/** One end of the chord: where on the body's surface the line leaves it. */
export type ChordEnd =
  /** A vertex of the figure — reused, never a second point on top of it. */
  | { kind: 'vertex'; pointId: string; at: V3 }
  /** A point strictly inside the edge `a`–`b`. */
  | { kind: 'edge'; a: string; b: string; at: V3 }
  /** A point strictly inside a face, given by the ids of its corners in the hull's order. */
  | { kind: 'face'; refs: string[]; at: V3 };

export type ChordResult =
  | { ok: true; ends: [ChordEnd, ChordEnd] }
  | { ok: false; reason: 'misses' }
  /** The line touches the body at exactly one place. */
  | { ok: false; reason: 'touches'; end: ChordEnd }
  /** A crossing exists but its exact value is beyond the radicals the platform writes. */
  | { ok: false; reason: 'inexpressible' };

/** The plane of a face, from the first three corners that are not on one line. */
function planeOfFace(face: FigureFace): Plane | null {
  const [first, second] = face.positions;
  for (let index = 2; index < face.positions.length; index += 1) {
    const plane = planeFromPoints(first, second, face.positions[index]);
    if (plane) return plane;
  }
  return null;
}

/**
 * Is `at` (already in the plane of the face) inside the closed polygon? The polygon is convex,
 * so it is inside exactly when it is on one side of every edge or on it — all the signs of
 * `(edge × (at − from))·n` are ≥ 0, or all are ≤ 0.
 */
function inClosedFace(face: FigureFace, normal: V3, at: V3): boolean {
  let positive = false;
  let negative = false;
  const corners = face.positions;
  for (let index = 0; index < corners.length; index += 1) {
    const from = corners[index];
    const to = corners[(index + 1) % corners.length];
    const sign = radSign(vDot(vCross(vSub(to, from), vSub(at, from)), normal));
    if (sign > 0) positive = true;
    if (sign < 0) negative = true;
    if (positive && negative) return false;
  }
  return true;
}

/** What the place `at`, found in this face, is on the body: a vertex, an edge point or a face point. */
function classify(face: FigureFace, at: V3): ChordEnd {
  const corners = face.positions;
  for (let index = 0; index < corners.length; index += 1) {
    if (vEq(corners[index], at)) return { kind: 'vertex', pointId: face.ids[index], at };
  }
  for (let index = 0; index < corners.length; index += 1) {
    const next = (index + 1) % corners.length;
    // In the closed polygon and on the line of an edge: on the edge itself.
    if (vIsZero(vCross(vSub(corners[next], corners[index]), vSub(at, corners[index])))) {
      return { kind: 'edge', a: face.ids[index], b: face.ids[next], at };
    }
  }
  return { kind: 'face', refs: [...face.ids], at };
}

/**
 * The chord of the body along the line through `through` with direction `direction`.
 * `direction` must not be zero (the caller refuses that in its own words).
 */
export function lineThroughBody(
  faces: readonly FigureFace[],
  through: V3,
  direction: V3,
): ChordResult {
  const found: ChordEnd[] = [];
  let unexpressed = false;
  for (const face of faces) {
    if (face.positions.length < 3) continue;
    const plane = planeOfFace(face);
    if (!plane) continue;
    // A line parallel to the face plane meets it nowhere, or lies in it — and then its ends
    // are on the edges, found through the neighbouring faces.
    if (radIsZero(vDot(plane.normal, direction))) continue;
    const outcome = crossPlane(through, direction, plane);
    if (!outcome.ok) {
      unexpressed = true;
      continue;
    }
    if (!inClosedFace(face, plane.normal, outcome.at)) continue;
    if (found.some((end) => vEq(end.at, outcome.at))) continue;
    found.push(classify(face, outcome.at));
  }
  // A convex body cannot be crossed in more than two places, so two crossings are the whole
  // answer even when another face could not be evaluated.
  if (found.length < 2 && unexpressed) return { ok: false, reason: 'inexpressible' };
  if (found.length === 0) return { ok: false, reason: 'misses' };
  if (found.length === 1) return { ok: false, reason: 'touches', end: found[0] };
  // Ordered along the direction, and exactly: both points are on the line.
  found.sort((one, two) => radCmp(vDot(direction, vSub(one.at, through)), vDot(direction, vSub(two.at, through))));
  return { ok: true, ends: [found[0], found[found.length - 1]] };
}

/**
 * Where on the surface of the body the place `at` is: a vertex, strictly inside an edge, strictly
 * inside a face; `null` when it is off the surface (inside the body or outside it). Exact, so
 * the words a solver says about a constructed point are decided by the figure, not by a name.
 */
export function locationOnSurface(faces: readonly FigureFace[], at: V3): ChordEnd | null {
  for (const face of faces) {
    if (face.positions.length < 3) continue;
    const plane = planeOfFace(face);
    if (!plane) continue;
    if (!radIsZero(vDot(plane.normal, vSub(at, face.positions[0])))) continue;
    if (!inClosedFace(face, plane.normal, at)) continue;
    return classify(face, at);
  }
  return null;
}
