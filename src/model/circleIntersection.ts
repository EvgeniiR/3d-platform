import { tr } from '../i18n/messages';
/** Exact intersection of a complete spatial line with a face circle. */
import { radAdd, radDiv, radEq, radIsZero, radMul, radNeg, radSign, radSqrt, radSub } from '../math/rad';
import { type V3, vAdd, vDot, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import type { ResolvedCircle } from './circles';

export type CircleIntersectionBranch = 'first' | 'second';
export type CircleIntersectionOutcome =
  | { ok: true; intersections: { branch: CircleIntersectionBranch; position: V3 }[] }
  | { ok: false; reason: string };

/** Two results are ordered by the parameter along A → B; a unique result is first. */
export function intersectLineCircle(
  circle: NonNullable<ResolvedCircle['geometry']>, a: V3, b: V3,
): CircleIntersectionOutcome {
  const fail = (): CircleIntersectionOutcome => ({ ok: false, reason: tr("Точки пересечения прямой с окружностью не выражаются точно") });
  try {
    const direction = vSub(b, a);
    if (vIsZero(direction)) return { ok: false, reason: tr("Для прямой нужны две различные точки") };
    if (vIsZero(circle.normal) || radSign(circle.radiusSq) <= 0) {
      return { ok: false, reason: tr("Окружность вырождена") };
    }
    const offset = vSub(a, circle.center);
    const planeDirection = vDot(circle.normal, direction);
    const planeOffset = vDot(circle.normal, offset);
    if (!radIsZero(planeDirection)) {
      const t = radDiv(radNeg(planeOffset), planeDirection);
      if (!t) return fail();
      const position = vAdd(a, vScale(direction, t));
      return { ok: true, intersections: radEq(vLenSq(vSub(position, circle.center)), circle.radiusSq)
        ? [{ branch: 'first', position }] : [] };
    }
    if (!radIsZero(planeOffset)) return { ok: true, intersections: [] };
    // A*t² + 2*B*t + C = 0. This half-discriminant avoids gratuitous factors of four.
    const coefficient = vLenSq(direction);
    const projection = vDot(direction, offset);
    const constant = radSub(vLenSq(offset), circle.radiusSq);
    const discriminant = radSub(radMul(projection, projection), radMul(coefficient, constant));
    const sign = radSign(discriminant);
    if (sign < 0) return { ok: true, intersections: [] };
    const root = radSqrt(discriminant);
    if (!root) return fail();
    const first = radDiv(radSub(radNeg(projection), root), coefficient);
    if (!first) return fail();
    const firstPoint = { branch: 'first' as const, position: vAdd(a, vScale(direction, first)) };
    if (sign === 0) return { ok: true, intersections: [firstPoint] };
    const second = radDiv(radAdd(radNeg(projection), root), coefficient);
    if (!second) return fail();
    return { ok: true, intersections: [firstPoint, { branch: 'second', position: vAdd(a, vScale(direction, second)) }] };
  } catch {
    // Exact sign and division can refuse overly complex radical fields as well.
    return fail();
  }
}
