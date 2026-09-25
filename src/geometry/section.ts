/**
 * Сечение многогранника плоскостью — точно, без приближений.
 *
 * Для каждой грани находится отрезок, по которому её пересекает плоскость,
 * затем отрезки сшиваются в многоугольник. Совпадение концов проверяется точным
 * равенством координат, поэтому в местах, где сечение проходит ровно через
 * вершину, многоугольник не «рвётся» из-за погрешности.
 */

import { type Rad, radCmp, radDiv, radFromRat, radIsZero, radMul, radSign, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { radToPlain, rootValue, type RootValue } from '../math/format';
import { type V3, V3_ZERO, vAdd, vCross, vDot, vIsZero, vScale, vSub } from '../math/vec3';

export interface Plane {
  /** Точка плоскости. */
  point: V3;
  /** Нормаль (не обязательно единичная). */
  normal: V3;
}

/**
 * Where one vertex of the section came from on the body being cut.
 *
 * The walk below already knows it — a crossing is either the face's own corner
 * (`radIsZero`) or a point strictly inside the edge (i, j) — and a section that is an
 * object of the scene has to be able to say it: «M делит AB» is what a teacher writes
 * beside the drawing, and a named point can only be built on a support that is recorded.
 * Positions rather than identifiers, because this module is given bare coordinates;
 * `model/sections.ts` turns them back into point names.
 */
export type SectionSupport =
  | { kind: 'vertex'; at: V3 }
  | { kind: 'edge'; from: V3; to: V3 };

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
 * Основание перпендикуляра, опущенного из точки на плоскость, — её проекция.
 * null, если частное не выражается через наши радикалы.
 */
export function footOnPlane(point: V3, plane: Plane): V3 | null {
  const t = radDiv(vDot(plane.normal, vSub(point, plane.point)), vDot(plane.normal, plane.normal));
  return t === null ? null : vSub(point, vScale(plane.normal, t));
}

/**
 * Основание перпендикуляра, опущенного из точки на прямую AB, — её проекция на прямую.
 * null, если частное не выражается через наши радикалы или прямая вырождена в точку.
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

/** Знаковое «расстояние» до плоскости с точностью до множителя |n|. */
function sideValue(plane: Plane, p: V3): Rad {
  return vDot(plane.normal, vSub(p, plane.point));
}

export type SectionOutcome =
  | { ok: true; section: SectionResult }
  | { ok: false; error: string };

export function crossSection(faces: readonly V3[][], plane: Plane): SectionOutcome {
  if (faces.length === 0) return { ok: false, error: 'У фигуры не определены грани' };

  // Если плоскость совпадает с плоскостью грани, сечение — сама эта грань.
  for (const face of faces) {
    if (face.length >= 3 && face.every((v) => radIsZero(sideValue(plane, v)))) {
      return { ok: true, section: {
        kind: 'polygon',
        polygon: [...face],
        supports: face.map((at) => ({ kind: 'vertex', at })),
        area: polygonArea(face),
        coincidesWithFace: true,
      } };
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
      return { ok: false, error: 'Сечение не удаётся вычислить точно для этих координат' };
    }
    for (const crossing of crossings) {
      const key = pointKey(crossing.point);
      contacts.set(key, crossing.point);
      if (!supports.has(key)) supports.set(key, crossing.support);
    }
    if (crossings.length === 2) segments.push([crossings[0].point, crossings[1].point]);
  }

  if (contacts.size === 0) {
    return { ok: false, error: 'Плоскость не пересекает фигуру' };
  }

  const area = rootValue(radFromRat(rat(0n)));
  const points = [...contacts.values()];
  if (points.length === 1) return { ok: true, section: { kind: 'point', point: points[0], area } };
  if (points.length === 2) return { ok: true, section: { kind: 'segment', endpoints: [points[0], points[1]], area } };

  const polygon = chainSegments(segments);
  if (polygon === null) {
    return { ok: false, error: 'Не удалось замкнуть многоугольник сечения' };
  }
  return { ok: true, section: {
    kind: 'polygon',
    polygon,
    supports: polygon.map((point) => supports.get(pointKey(point)) as SectionSupport),
    area: polygonArea(polygon),
    coincidesWithFace: false,
  } };
}

/** Точки, в которых плоскость пересекает границу одной грани. null — если точно не получается. */
function faceCrossings(
  face: readonly V3[],
  plane: Plane,
): { point: V3; support: SectionSupport }[] | null {
  const collected: { point: V3; support: SectionSupport }[] = [];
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
      const denominator = radSub(si, sj);
      const t = radDiv(si, denominator);
      if (t === null) return null;
      add(
        vAdd(face[i], vScale(vSub(face[j], face[i]), t)),
        { kind: 'edge', from: face[i], to: face[j] },
      );
    }
  }

  if (collected.length > 2) {
    // Плоскость проходит через грань не по отрезку — такую грань пропускаем,
    // её вклад дадут соседние грани.
    return [];
  }
  return collected;
}

/** Сшивание отрезков в замкнутую ломаную. */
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
  // Ломаная должна замкнуться на исходную вершину.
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

/** Точная площадь плоского многоугольника: S = ½·|Σ (Pᵢ−P₀) × (Pᵢ₊₁−P₀)|. */
export function polygonArea(polygon: readonly V3[]): RootValue {
  if (polygon.length < 3) return rootValue(radFromRat(rat(0n)));
  const sum = polygonAreaVector(polygon);
  const lengthSquared = vDot(sum, sum);
  return rootValue(radMul(lengthSquared, radFromRat(rat(1n, 4n))));
}
