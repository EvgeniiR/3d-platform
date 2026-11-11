import { tr } from '../i18n/messages';
/**
 * The remarkable points of a triangle on any three points, the foot of an angle bisector and the
 * feet of the common perpendicular of two skew lines — exact, as everything here.
 *
 * The incentre and the circumcentre are those of `faceCircles.ts`, the very arithmetic that places
 * the centres of a face: a triangle of the scene and a triangular face answer alike. The
 * orthocentre follows from the circumcentre O as H = A + B + C − 2·O, and the centroid is the
 * mean of the vertices, so neither needs a division the field does not hold. What the field
 * cannot hold — a side that is not a sum of radicals — is refused in words, never approximated (D-069).
 */

import { RAD_ONE, radAdd, radDiv, radIsZero, radMul, radSub } from '../math/rad';
import { type V3, vAdd, vCentroid, vCross, vDot, vIsZero, vLen, vScale, vSub } from '../math/vec3';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import type { TriangleCentre } from './types';

export type PositionOutcome = { ok: true; at: V3 } | { ok: false; reason: string };

/** The three points do not span a triangle. */
const DEGENERATE_TRIANGLE = tr('Три точки лежат на одной прямой: треугольника нет');

/** The point a triangle's `centre` names, or the reason it does not exist in the exact numbers. */
export function triangleCentre(centre: TriangleCentre, corners: readonly [V3, V3, V3]): PositionOutcome {
  const [a, b, c] = corners;
  if (vIsZero(vCross(vSub(b, a), vSub(c, a)))) return { ok: false, reason: DEGENERATE_TRIANGLE };
  if (centre === 'centroid') return { ok: true, at: vCentroid([a, b, c]) };
  if (centre === 'incentre') {
    const outcome = faceIncircle([a, b, c]);
    return outcome.ok ? { ok: true, at: outcome.circle.center } : { ok: false, reason: outcome.reason };
  }
  const around = faceCircumcircle([a, b, c]);
  if (!around.ok) return { ok: false, reason: around.reason };
  if (centre === 'circumcentre') return { ok: true, at: around.circle.center };
  const sum = vAdd(vAdd(a, b), c);
  return { ok: true, at: vSub(sum, vScale(around.circle.center, radAdd(RAD_ONE, RAD_ONE))) };
}

/**
 * Where the bisector of the angle at `vertex` between the rays to `a` and `b` meets the line `ab`.
 *
 * It divides `ab` as the adjacent sides do: from `a` the part is |va|·(b − a) / (|va| + |vb|). A side
 * length is a square root, so the point exists in the exact numbers only while both are.
 */
export function bisectorFoot(vertex: V3, a: V3, b: V3): PositionOutcome {
  if (vIsZero(vCross(vSub(a, vertex), vSub(b, vertex)))) return { ok: false, reason: DEGENERATE_TRIANGLE };
  const toA = vLen(vSub(a, vertex));
  const toB = vLen(vSub(b, vertex));
  if (toA === null || toB === null) {
    return { ok: false, reason: tr('Длины сторон угла не выражаются точно, поэтому основание биссектрисы нельзя построить точно') };
  }
  const inverse = radDiv(RAD_ONE, radAdd(toA, toB));
  if (inverse === null) return { ok: false, reason: tr('Точку не удалось выразить точно') };
  return { ok: true, at: vAdd(a, vScale(vSub(b, a), radMul(toA, inverse))) };
}

/** Why two lines have no common perpendicular a construction can draw. */
export type CommonPerpendicularFailure = 'coincident-ends' | 'parallel' | 'intersecting' | 'inexpressible';

/**
 * The feet of the common perpendicular of the lines `p + s·u` and `q + t·v`, in this order.
 *
 * With w = p − q the feet solve (w + s·u − t·v)·u = 0 and (w + s·u − t·v)·v = 0, so
 * s = ((u·v)(v·w) − (u·w)(v·v)) / |u × v|² and t = ((u·u)(v·w) − (u·v)(u·w)) / |u × v|². The
 * lines must be skew: parallel lines have no one perpendicular, and intersecting ones meet in a point.
 */
export function commonPerpendicular(
  p: V3,
  u: V3,
  q: V3,
  v: V3,
): { ok: true; first: V3; second: V3 } | { ok: false; why: CommonPerpendicularFailure } {
  if (vIsZero(u) || vIsZero(v)) return { ok: false, why: 'coincident-ends' };
  const normal = vCross(u, v);
  if (vIsZero(normal)) return { ok: false, why: 'parallel' };
  const w = vSub(p, q);
  if (radIsZero(vDot(normal, w))) return { ok: false, why: 'intersecting' };
  const denominator = vDot(normal, normal);
  const uv = vDot(u, v);
  const uw = vDot(u, w);
  const vw = vDot(v, w);
  const s = radDiv(radSub(radMul(uv, vw), radMul(uw, vDot(v, v))), denominator);
  const t = radDiv(radSub(radMul(vDot(u, u), vw), radMul(uv, uw)), denominator);
  if (s === null || t === null) return { ok: false, why: 'inexpressible' };
  return { ok: true, first: vAdd(p, vScale(u, s)), second: vAdd(q, vScale(v, t)) };
}

/** The same, in words. */
export function commonPerpendicularFailureText(why: CommonPerpendicularFailure): string {
  switch (why) {
    case 'coincident-ends':
      return tr('Точки, задающие прямую, совпадают: прямая не задана');
    case 'parallel':
      return tr('Прямые параллельны: у них нет единственного общего перпендикуляра');
    case 'intersecting':
      return tr('Прямые пересекаются: отрезок общего перпендикуляра вырождается в их общую точку');
    case 'inexpressible':
      return tr('Основания общего перпендикуляра не удалось выразить точно');
  }
}
