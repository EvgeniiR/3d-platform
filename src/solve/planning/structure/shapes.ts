/** Exact shape questions about points of an index. They propose roles (which triangle is equilateral); a theorem still proves them. */
import { radEq, radIsZero } from '../../../math/rad';
import { vLenSq, vSub } from '../../../math/vec3';
import type { PointId } from '../../claim/types';
import type { StructuralIndex } from './types';

/** Whether the three points, at their exact positions, are the vertices of an equilateral triangle. */
export function equilateralTriangle(index: StructuralIndex, [a, b, c]: readonly [PointId, PointId, PointId]): boolean {
  const [p, q, r] = [a, b, c].map((point) => index.position(point));
  if (!p || !q || !r) return false;
  const side = vLenSq(vSub(p, q));
  return !radIsZero(side) && radEq(side, vLenSq(vSub(q, r))) && radEq(side, vLenSq(vSub(r, p)));
}
