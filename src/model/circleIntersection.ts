import { tr } from '../i18n/messages';
/** Exact intersection of a complete spatial line with a face circle. */
import { lineSphereIntersections, type OrderedIntersections } from '../geometry/lineSphere';
import { radDiv, radEq, radIsZero, radNeg, radSign } from '../math/rad';
import { type V3, vAdd, vDot, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import type { ResolvedCircle } from './circles';

export type CircleIntersectionOutcome =
  { ok: true; intersections: OrderedIntersections } | { ok: false; reason: string };

/** Two results are ordered by the parameter along A → B; a unique result is first. */
export function intersectLineCircle(circle: NonNullable<ResolvedCircle['geometry']>, a: V3, b: V3): CircleIntersectionOutcome {
  const fail = (): CircleIntersectionOutcome => ({ ok: false, reason: tr('Точки пересечения прямой с окружностью не выражаются точно') });
  try {
    const direction = vSub(b, a);
    if (vIsZero(direction)) return { ok: false, reason: tr('Для прямой нужны две различные точки') };
    if (vIsZero(circle.normal) || radSign(circle.radiusSq) <= 0) {
      return { ok: false, reason: tr('Окружность вырождена') };
    }
    const offset = vSub(a, circle.center);
    const planeDirection = vDot(circle.normal, direction);
    const planeOffset = vDot(circle.normal, offset);
    if (!radIsZero(planeDirection)) {
      const t = radDiv(radNeg(planeOffset), planeDirection);
      if (!t) return fail();
      const position = vAdd(a, vScale(direction, t));
      return {
        ok: true,
        intersections: radEq(vLenSq(vSub(position, circle.center)), circle.radiusSq) ? [{ branch: 'first', position }] : [],
      };
    }
    if (!radIsZero(planeOffset)) return { ok: true, intersections: [] };
    const intersections = lineSphereIntersections(circle, a, direction);
    return intersections === null ? fail() : { ok: true, intersections };
  } catch {
    // Exact sign and division can refuse overly complex radical fields as well.
    return fail();
  }
}
