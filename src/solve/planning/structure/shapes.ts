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

/** Two equal diagonals of lateral rectangles meet at an apex above or below their opposite endpoints. */
export function isoscelesPrismDiagonals(index: StructuralIndex, apex: PointId, [a, b]: readonly [PointId, PointId]): boolean {
  const { rings, normals } = index.structure;
  return rings.some(({ cycle, base, regular }) => {
    const at = cycle.indexOf(apex);
    if (at < 0 || !base || !regular || cycle.includes(a) || cycle.includes(b)) return false;
    const neighbours = [cycle[(at + cycle.length - 1) % cycle.length], cycle[(at + 1) % cycle.length]];
    const foot = (end: PointId) => normals.find(({ line, ring }) => line.includes(end) && ring === cycle)?.foot;
    return [a, b].map(foot).every((point, end, feet) => point !== undefined && neighbours.includes(point) && point !== feet[1 - end]);
  });
}
