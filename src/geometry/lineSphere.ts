import { radAdd, radDiv, radMul, radNeg, radSign, radSqrt, radSub, type Rad } from '../math/rad';
import { vAdd, vDot, vLenSq, vScale, vSub, type V3 } from '../math/vec3';

export type OrderedIntersections = { branch: 'first' | 'second'; position: V3 }[];

/**
 * Intersect the line origin + t·direction with |X − center|² = radiusSq, with nonzero direction.
 * Results are ordered by t, a tangent has only the first branch, and null means the exact arithmetic ran out.
 */
export function lineSphereIntersections(
  { center, radiusSq }: { center: V3; radiusSq: Rad },
  origin: V3,
  direction: V3,
): OrderedIntersections | null {
  try {
    // A t² + 2 B t + C = 0. B² − AC is a quarter of the usual discriminant.
    const offset = vSub(origin, center);
    const coefficient = vLenSq(direction);
    const projection = vDot(direction, offset);
    const constant = radSub(vLenSq(offset), radiusSq);
    const discriminant = radSub(radMul(projection, projection), radMul(coefficient, constant));
    const sign = radSign(discriminant);
    if (sign < 0) return [];
    const root = radSqrt(discriminant);
    if (!root) return null;
    const first = radDiv(radSub(radNeg(projection), root), coefficient);
    if (!first) return null;
    const hits: OrderedIntersections = [{ branch: 'first', position: vAdd(origin, vScale(direction, first)) }];
    if (sign > 0) {
      const second = radDiv(radAdd(radNeg(projection), root), coefficient);
      if (!second) return null;
      hits.push({ branch: 'second', position: vAdd(origin, vScale(direction, second)) });
    }
    return hits;
  } catch {
    // Exact sign and division can refuse overly complex radical fields.
    return null;
  }
}
