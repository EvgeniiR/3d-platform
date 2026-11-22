import { tr } from '../i18n/messages';
/**
 * Intersections of lines with each other and with planes — exact, without epsilon.
 *
 * Two lines in space almost never intersect: they are either skew or parallel. Telling a
 * true intersection from an "almost" one is exactly what the exact arithmetic exists for:
 * we solve the system, get the nearest points on both lines and compare them with **exact**
 * equality. If they coincide, the intersection exists, and it is right there.
 *
 * Division in exact numbers is not always expressible (`radDiv` returns null when the
 * denominator holds more than four independent radicals), so a failure is split by cause:
 * it must not be silent, otherwise the teacher would conclude that the lines do not
 * intersect when the platform simply could not tell.
 */

import { RAD_ONE, radAbs, radCmp, radDiv, radFromInt, radIsZero, radMul, radSub } from '../math/rad';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vScale, vSub } from '../math/vec3';
import type { Plane } from './section';

export type CrossFailure = 'parallel' | 'skew' | 'inexpressible';

export type CrossOutcome = { ok: true; at: V3 } | { ok: false; why: CrossFailure };

/**
 * The intersection point of lines (p1, d1) and (p2, d2).
 *
 * The system is the same as for the common perpendicular of skew lines: we minimize the
 * distance between points of the lines. If the lines intersect, the minimum is zero and
 * both points coincide — that is what we check.
 */
export function crossLines(p1: V3, d1: V3, p2: V3, d2: V3): CrossOutcome {
  if (vIsZero(d1) || vIsZero(d2)) return { ok: false, why: 'parallel' };
  if (vIsZero(vCross(d1, d2))) return { ok: false, why: 'parallel' };

  const w = vSub(p1, p2);
  const a = vDot(d1, d1);
  const b = vDot(d1, d2);
  const c = vDot(d2, d2);
  const d = vDot(d1, w);
  const e = vDot(d2, w);

  const denominator = radSub(radMul(a, c), radMul(b, b));
  if (radIsZero(denominator)) return { ok: false, why: 'parallel' };

  const t = radDiv(radSub(radMul(b, e), radMul(c, d)), denominator);
  const s = radDiv(radSub(radMul(a, e), radMul(b, d)), denominator);
  if (t === null || s === null) return { ok: false, why: 'inexpressible' };

  const onFirst = vAdd(p1, vScale(d1, t));
  const onSecond = vAdd(p2, vScale(d2, s));
  // The points coincide ⇔ the lines intersect. The comparison is exact: the reduced difference
  // is zero if and only if no terms are left in it.
  return vEq(onFirst, onSecond) ? { ok: true, at: onFirst } : { ok: false, why: 'skew' };
}

/**
 * The intersection point of a line (p, d) with a plane.
 * A line lying in the plane counts as non-intersecting: the point is not uniquely defined.
 */
export function crossPlane(p: V3, d: V3, plane: Plane): CrossOutcome {
  if (vIsZero(d)) return { ok: false, why: 'parallel' };

  const denominator = vDot(plane.normal, d);
  if (radIsZero(denominator)) return { ok: false, why: 'parallel' };

  const t = radDiv(vDot(plane.normal, vSub(plane.point, p)), denominator);
  if (t === null) return { ok: false, why: 'inexpressible' };
  return { ok: true, at: vAdd(p, vScale(d, t)) };
}

/** A point and direction of the exact intersection line. Its origin is the foot from O. */
export function crossPlanes(
  a: Plane,
  b: Plane,
): { ok: true; origin: V3; step: V3 } | { ok: false; why: 'parallel' | 'coincident' | 'inexpressible' } {
  const direction = vCross(a.normal, b.normal);
  if (vIsZero(direction)) {
    const coincident = radIsZero(vDot(a.normal, vSub(b.point, a.point)));
    return { ok: false, why: coincident ? 'coincident' : 'parallel' };
  }
  const constants = vSub(vScale(b.normal, vDot(a.normal, a.point)), vScale(a.normal, vDot(b.normal, b.point)));
  const nearestFactor = radDiv(RAD_ONE, vDot(direction, direction));
  const step = [direction.x, direction.y, direction.z].reduce((largest, value) =>
    radCmp(radAbs(value), radAbs(largest)) > 0 ? value : largest,
  );
  const stepFactor = radDiv(RAD_ONE, step);
  if (nearestFactor === null || stepFactor === null) return { ok: false, why: 'inexpressible' };
  return {
    ok: true,
    origin: vScale(vCross(constants, direction), nearestFactor),
    step: vScale(direction, stepFactor),
  };
}

export function pointOnCrossing(line: { origin: V3; step: V3 }, offset: number): V3 {
  return vAdd(line.origin, vScale(line.step, radFromInt(offset)));
}

export function crossPlanesFailureText(why: 'parallel' | 'coincident' | 'inexpressible'): string {
  if (why === 'coincident') return tr('Плоскости совпадают.');
  if (why === 'parallel') return tr('Плоскости параллельны: общей прямой у них нет.');
  return tr('Точки общей прямой не удалось выразить точно.');
}

/** Why the intersection failed — in words, for the error message. */
export function crossFailureText(why: CrossFailure): string {
  switch (why) {
    case 'parallel':
      return tr('прямые параллельны или совпадают');
    case 'skew':
      return tr('прямые скрещиваются: они не параллельны и не лежат в одной плоскости');
    default:
      return tr('точку пересечения не удалось выразить точно');
  }
}
