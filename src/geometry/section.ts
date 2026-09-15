/**
 * Сечение многогранника плоскостью — точно, без приближений.
 *
 * Для каждой грани находится отрезок, по которому её пересекает плоскость,
 * затем отрезки сшиваются в многоугольник. Совпадение концов проверяется точным
 * равенством координат, поэтому в местах, где сечение проходит ровно через
 * вершину, многоугольник не «рвётся» из-за погрешности.
 */

import { type Rad, radDiv, radFromRat, radIsZero, radMul, radSign, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { radToPlain, rootValue, type RootValue } from '../math/format';
import { type V3, V3_ZERO, vAdd, vCross, vDot, vIsZero, vScale, vSub } from '../math/vec3';

export interface Plane {
  /** Точка плоскости. */
  point: V3;
  /** Нормаль (не обязательно единичная). */
  normal: V3;
}

/** Exact intersection dimension; a contact is never represented as a polygon. */
export type SectionResult = { area: RootValue } & (
  | { kind: 'point'; point: V3 }
  | { kind: 'segment'; endpoints: [V3, V3] }
  | { kind: 'polygon'; polygon: V3[]; coincidesWithFace: boolean }
);

export function planeFromPoints(a: V3, b: V3, c: V3): Plane | null {
  const normal = vCross(vSub(b, a), vSub(c, a));
  if (vIsZero(normal)) return null;
  return { point: a, normal };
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
      return { ok: true, section: { kind: 'polygon', polygon: [...face], area: polygonArea(face), coincidesWithFace: true } };
    }
  }

  const segments: [V3, V3][] = [];
  const contacts = new Map<string, V3>();
  for (const face of faces) {
    const crossings = faceCrossings(face, plane);
    if (crossings === null) {
      return { ok: false, error: 'Сечение не удаётся вычислить точно для этих координат' };
    }
    for (const point of crossings) contacts.set(pointKey(point), point);
    if (crossings.length === 2) segments.push([crossings[0], crossings[1]]);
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
  return { ok: true, section: { kind: 'polygon', polygon, area: polygonArea(polygon), coincidesWithFace: false } };
}

/** Точки, в которых плоскость пересекает границу одной грани. null — если точно не получается. */
function faceCrossings(face: readonly V3[], plane: Plane): V3[] | null {
  const collected: V3[] = [];
  const keys = new Set<string>();
  const add = (p: V3) => {
    const key = pointKey(p);
    if (!keys.has(key)) {
      keys.add(key);
      collected.push(p);
    }
  };

  const sides = face.map((v) => sideValue(plane, v));
  for (let i = 0; i < face.length; i += 1) {
    const j = (i + 1) % face.length;
    const si = sides[i];
    const sj = sides[j];
    if (radIsZero(si)) add(face[i]);
    if (radSign(si) * radSign(sj) < 0) {
      const denominator = radSub(si, sj);
      const t = radDiv(si, denominator);
      if (t === null) return null;
      add(vAdd(face[i], vScale(vSub(face[j], face[i]), t)));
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
