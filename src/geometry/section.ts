import { tr } from '../i18n/messages';
/**
 * Section of a polyhedron by a plane — exact, without approximations.
 *
 * For each face the segment along which the plane cuts it is found, then the segments are
 * stitched into a polygon. Coincidence of endpoints is checked by exact equality of
 * coordinates, so where the section passes exactly through a vertex the polygon does not
 * "tear" because of an error.
 */

import { type Rad, radAbs, radAdd, radCmp, radDiv, radFromRat, radIsZero, radMul, radMulRat, radSign, radSub, RAD_ZERO } from '../math/rad';
import { rat } from '../math/rational';
import { radToPlain, rootValue, type RootValue } from '../math/format';
import { type V3, V3_ZERO, vAdd, vCross, vDot, vIsZero, vScale, vSub, vTriple } from '../math/vec3';

export interface Plane {
  /** A point of the plane. */
  point: V3;
  /** The normal (not necessarily a unit vector). */
  normal: V3;
}

/**
 * Where one vertex of the section came from on the body being cut.
 *
 * The walk below already knows it — a crossing is either the face's own corner
 * (`radIsZero`) or a point strictly inside the edge (i, j) — and a section that is an
 * object of the scene has to be able to say it: “M divides AB” is what a teacher writes
 * beside the drawing, and a named point can only be built on a support that is recorded.
 * Positions rather than identifiers, because this module is given bare coordinates;
 * `model/sections.ts` turns them back into point names.
 */
export type SectionSupport = { kind: 'vertex'; at: V3 } | { kind: 'edge'; from: V3; to: V3 };

/** Exact intersection dimension; a contact is never represented as a polygon. */
export type SectionResult = { area: RootValue } & (
  | { kind: 'point'; point: V3 }
  | { kind: 'segment'; endpoints: [V3, V3] }
  /** `supports[i]` tells where `polygon[i]` sits on the body; the two lists run together. */
  | { kind: 'polygon'; polygon: V3[]; supports: SectionSupport[]; coincidesWithFace: boolean }
);

export function planeFromPoints(a: V3, b: V3, c: V3): Plane | null {
  const normal = vCross(vSub(b, a), vSub(c, a));
  if (vIsZero(normal)) return null;
  return { point: a, normal };
}

/**
 * How far a family of parallel planes has to travel to cross a body: the least and the
 * greatest value of n·x over it.
 *
 * Nothing here is normalised. `lo` and `hi` are measured in units of |n|, exactly like
 * n·P of the plane itself, so a share of `hi − lo` added to n·P moves the plane by that
 * share of the body's extent without a single square root.
 */
export interface PlaneSweep {
  lo: Rad;
  hi: Rad;
}

/** The sweep of a normal over a set of points — for a convex body, over its vertices. */
export function planeSweep(normal: V3, points: readonly V3[]): PlaneSweep | null {
  if (points.length === 0) return null;
  let lo = vDot(normal, points[0]);
  let hi = lo;
  for (const point of points.slice(1)) {
    const value = vDot(normal, point);
    if (radCmp(value, lo) < 0) lo = value;
    if (radCmp(value, hi) > 0) hi = value;
  }
  return { lo, hi };
}

/**
 * The plane moved parallel to itself by `share` of the sweep: n·x = n·P + share·(hi − lo).
 *
 * The normal stays the same vector, and the new point is P + n·t with
 * t = share·(hi − lo) / (n·n) — one exact quotient, so the result is a plane of the same
 * kind every reader already takes. `null` when that quotient leaves the radicals the
 * platform computes with (`radDiv`); the caller refuses rather than rounds (D-069).
 */
export function shiftPlane(plane: Plane, share: Rad, sweep: PlaneSweep): Plane | null {
  if (radIsZero(share)) return plane;
  const t = radDiv(radMul(share, radSub(sweep.hi, sweep.lo)), vDot(plane.normal, plane.normal));
  if (t === null) return null;
  return { point: vAdd(plane.point, vScale(plane.normal, t)), normal: plane.normal };
}

/**
 * The share at which a moved plane passes through the point where n·x = value:
 * (value − n·P) / (hi − lo). What the two ends of a sweep are, in the units of a shift.
 */
export function shareAt(plane: Plane, value: Rad, sweep: PlaneSweep): Rad | null {
  const width = radSub(sweep.hi, sweep.lo);
  if (radIsZero(width)) return null;
  return radDiv(radSub(value, vDot(plane.normal, plane.point)), width);
}

/**
 * The foot of the perpendicular dropped from a point onto a plane — its projection.
 * null if the quotient is not expressible through our radicals.
 */
/**
 * The point of a plane with two coordinates given, in the order x, y, z; the coordinate `solve`
 * follows from the plane. `null` when the plane is parallel to that axis.
 */
export function pointOfPlane(plane: Plane, solve: 'x' | 'y' | 'z', first: Rad, second: Rad): V3 | null {
  if (radIsZero(plane.normal[solve])) return null;
  const [p, q] = (['x', 'y', 'z'] as const).filter((axis) => axis !== solve);
  const rest = radAdd(radMul(plane.normal[p], radSub(first, plane.point[p])), radMul(plane.normal[q], radSub(second, plane.point[q])));
  const offset = radDiv(rest, plane.normal[solve]);
  if (offset === null) return null;
  return { ...V3_ZERO, [p]: first, [q]: second, [solve]: radSub(plane.point[solve], offset) };
}

export function footOnPlane(point: V3, plane: Plane): V3 | null {
  const t = radDiv(vDot(plane.normal, vSub(point, plane.point)), vDot(plane.normal, plane.normal));
  return t === null ? null : vSub(point, vScale(plane.normal, t));
}

/**
 * The foot of the perpendicular dropped from a point onto the line AB — its projection onto the line.
 * null if the quotient is not expressible through our radicals or the line degenerates to a point.
 */
export function footOnLine(point: V3, a: V3, b: V3): V3 | null {
  const along = vSub(b, a);
  const lengthSq = vDot(along, along);
  if (radIsZero(lengthSq)) return null;
  const t = radDiv(vDot(vSub(point, a), along), lengthSq);
  return t === null ? null : vAdd(a, vScale(along, t));
}

function pointKey(p: V3): string {
  return `${radToPlain(p.x)}|${radToPlain(p.y)}|${radToPlain(p.z)}`;
}

/** The signed "distance" to a plane up to the factor |n|. */
function sideValue(plane: Plane, p: V3): Rad {
  return vDot(plane.normal, vSub(p, plane.point));
}

/** The intersection of an edge with a plane whose signed values at its ends have opposite signs. */
function edgeCrossing(a: V3, b: V3, sa: Rad, sb: Rad): V3 | null {
  const t = radDiv(sa, radSub(sa, sb));
  return t === null ? null : vAdd(a, vScale(vSub(b, a), t));
}

/**
 * Volumes in the negative and positive half-spaces, using the outward contours of the convex hull.
 * A clipped face keeps that orientation. The new face in the cutting plane contributes zero to
 * the tetrahedron sum whose apex is a point of that plane, so no new hull needs to be built.
 */
export function sectionSideVolumes(faces: readonly (readonly V3[])[], plane: Plane): readonly [Rad, Rad] | null {
  if (faces.length === 0) return null;
  let negative = RAD_ZERO;
  let positive = RAD_ZERO;
  const sixth = rat(1n, 6n);
  for (const face of faces) {
    const offsets = face.map((point) => sideValue(plane, point));
    const signs = offsets.map(radSign);
    const left: V3[] = [];
    const right: V3[] = [];
    for (let i = 0; i < face.length; i += 1) {
      const next = (i + 1) % face.length;
      const point = vSub(face[i], plane.point);
      if (signs[i] <= 0) left.push(point);
      if (signs[i] >= 0) right.push(point);
      if (signs[i] * signs[next] < 0) {
        const hit = edgeCrossing(face[i], face[next], offsets[i], offsets[next]);
        if (hit === null) return null;
        const crossing = vSub(hit, plane.point);
        left.push(crossing);
        right.push(crossing);
      }
    }
    for (let i = 1; i + 1 < left.length; i += 1) {
      negative = radAdd(negative, vTriple(left[0], left[i], left[i + 1]));
    }
    for (let i = 1; i + 1 < right.length; i += 1) {
      positive = radAdd(positive, vTriple(right[0], right[i], right[i + 1]));
    }
  }
  return [radAbs(radMulRat(negative, sixth)), radAbs(radMulRat(positive, sixth))];
}

export type SectionOutcome = { ok: true; section: SectionResult } | { ok: false; error: string };

export function crossSection(faces: readonly V3[][], plane: Plane): SectionOutcome {
  if (faces.length === 0) return { ok: false, error: tr('У фигуры не определены грани') };

  // If the plane coincides with the plane of a face, the section is that face itself.
  for (const face of faces) {
    if (face.length >= 3 && face.every((v) => radIsZero(sideValue(plane, v)))) {
      return {
        ok: true,
        section: {
          kind: 'polygon',
          polygon: [...face],
          supports: face.map((at) => ({ kind: 'vertex', at })),
          area: polygonArea(face),
          coincidesWithFace: true,
        },
      };
    }
  }

  const segments: [V3, V3][] = [];
  const contacts = new Map<string, V3>();
  // The provenance rides alongside the contacts under the very same key, so the chain
  // below stays one walk: whatever order it ends up putting the corners in, each one
  // finds its own support here instead of a second pass repeating the search.
  const supports = new Map<string, SectionSupport>();
  for (const face of faces) {
    const crossings = faceCrossings(face, plane);
    if (crossings === null) {
      return { ok: false, error: tr('Сечение не удаётся вычислить точно для этих координат') };
    }
    for (const crossing of crossings) {
      const key = pointKey(crossing.point);
      contacts.set(key, crossing.point);
      if (!supports.has(key)) supports.set(key, crossing.support);
    }
    if (crossings.length === 2) segments.push([crossings[0].point, crossings[1].point]);
  }

  if (contacts.size === 0) {
    return { ok: false, error: tr('Плоскость не пересекает фигуру') };
  }

  const area = rootValue(radFromRat(rat(0n)));
  const points = [...contacts.values()];
  if (points.length === 1) return { ok: true, section: { kind: 'point', point: points[0], area } };
  if (points.length === 2) return { ok: true, section: { kind: 'segment', endpoints: [points[0], points[1]], area } };

  const polygon = chainSegments(segments);
  if (polygon === null) {
    return { ok: false, error: tr('Не удалось замкнуть многоугольник сечения') };
  }
  return {
    ok: true,
    section: {
      kind: 'polygon',
      polygon,
      supports: polygon.map((point) => supports.get(pointKey(point)) as SectionSupport),
      area: polygonArea(polygon),
      coincidesWithFace: false,
    },
  };
}

type FaceCrossing = { point: V3; support: SectionSupport };

export type FaceIntersection =
  | { kind: 'miss' }
  | { kind: 'coincident' }
  | { kind: 'inexpressible' }
  | { kind: 'point'; meeting: FaceCrossing }
  | { kind: 'segment'; endpoints: [FaceCrossing, FaceCrossing] };

/** Intersect with the bounded convex face, including its boundary. */
export function intersectConvexFace(face: readonly V3[], plane: Plane): FaceIntersection {
  if (face.every((point) => radIsZero(sideValue(plane, point)))) return { kind: 'coincident' };
  const crossings = faceCrossings(face, plane, true);
  if (crossings === null) return { kind: 'inexpressible' };
  if (crossings.length === 0) return { kind: 'miss' };
  if (crossings.length === 1) return { kind: 'point', meeting: crossings[0] };
  if (crossings.length > 2) {
    // A straight side can contain extra hull vertices. Keep only its two extreme points.
    const along = vSub(crossings[1].point, crossings[0].point);
    crossings.sort((a, b) => radCmp(vDot(along, a.point), vDot(along, b.point)));
  }
  return { kind: 'segment', endpoints: [crossings[0], crossings[crossings.length - 1]] };
}

/** The points where the plane crosses the boundary of one face. null if it cannot be done exactly. */
function faceCrossings(face: readonly V3[], plane: Plane, keepIntermediate = false): FaceCrossing[] | null {
  const collected: FaceCrossing[] = [];
  const keys = new Set<string>();
  const add = (point: V3, support: SectionSupport) => {
    const key = pointKey(point);
    if (!keys.has(key)) {
      keys.add(key);
      collected.push({ point, support });
    }
  };

  const sides = face.map((v) => sideValue(plane, v));
  for (let i = 0; i < face.length; i += 1) {
    const j = (i + 1) % face.length;
    const si = sides[i];
    const sj = sides[j];
    if (radIsZero(si)) add(face[i], { kind: 'vertex', at: face[i] });
    if (radSign(si) * radSign(sj) < 0) {
      const hit = edgeCrossing(face[i], face[j], si, sj);
      if (hit === null) return null;
      add(hit, { kind: 'edge', from: face[i], to: face[j] });
    }
  }

  if (collected.length > 2 && !keepIntermediate) {
    // The plane passes through the face not along a segment — we skip such a face,
    // its contribution will come from the neighbouring faces.
    return [];
  }
  return collected;
}

/** Stitching segments into a closed polyline. */
function chainSegments(segments: readonly [V3, V3][]): V3[] | null {
  const nodes = new Map<string, V3>();
  const links = new Map<string, string[]>();
  for (const [a, b] of segments) {
    const ka = pointKey(a);
    const kb = pointKey(b);
    if (ka === kb) continue;
    nodes.set(ka, a);
    nodes.set(kb, b);
    links.set(ka, [...(links.get(ka) ?? []), kb]);
    links.set(kb, [...(links.get(kb) ?? []), ka]);
  }
  if (nodes.size === 0) return [];
  if (nodes.size < 3) return [...nodes.values()];

  const start = [...nodes.keys()][0];
  const order: string[] = [start];
  const used = new Set<string>([start]);
  let current = start;
  for (;;) {
    const next = (links.get(current) ?? []).find((k) => !used.has(k));
    if (!next) break;
    order.push(next);
    used.add(next);
    current = next;
  }
  if (order.length !== nodes.size) return null;
  // The polyline must close back at the initial vertex.
  if (!(links.get(current) ?? []).includes(start)) return null;
  return order.map((key) => nodes.get(key) as V3);
}

/**
 * Twice the area of a planar polygon, kept as the vector the fan of triangles produces.
 *
 * The polygon is cut into triangles from its first corner. The cross product of one
 * triangle's two sides is twice that triangle's own area and points along the polygon's
 * normal, so for a contour walked one way round every summand points the same way and the
 * length of their sum is twice the area of the whole polygon.
 *
 * The vector, not only its length, is what a displayed argument needs: the step that
 * measures a section or a face writes these summands out and then takes half of the norm,
 * and it must take it of the very number `polygonArea` returns rather than of a second
 * computation free to drift from it.
 */
export function polygonAreaVector(polygon: readonly V3[]): V3 {
  let sum = V3_ZERO;
  for (let i = 1; i + 1 < polygon.length; i += 1) {
    sum = vAdd(sum, vCross(vSub(polygon[i], polygon[0]), vSub(polygon[i + 1], polygon[0])));
  }
  return sum;
}

/** The exact area of a planar polygon: S = ½·|Σ (Pᵢ−P₀) × (Pᵢ₊₁−P₀)|. */
export function polygonArea(polygon: readonly V3[]): RootValue {
  if (polygon.length < 3) return rootValue(radFromRat(rat(0n)));
  const sum = polygonAreaVector(polygon);
  const lengthSquared = vDot(sum, sum);
  return rootValue(radMul(lengthSquared, radFromRat(rat(1n, 4n))));
}
