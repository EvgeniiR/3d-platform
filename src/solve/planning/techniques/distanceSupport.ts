/** Pure ordering and geometric proposals, never proof construction. */
import { vCross, vDot, vIsZero, vSub } from '../../../math/vec3';
import { radIsZero } from '../../../math/rad';
import type { LineRef, PointId } from '../../claim/types';
import type { StructuralIndex } from '../structure/types';
/** Board order of index points: given points, then edge midpoints, then centres. */
export function naturalRank(index: StructuralIndex, id: PointId): number {
  const definition = index.virtual.get(index.canonical(id));
  return definition ? (definition.kind === 'midpoint' ? 1 : 2) : 0;
}
export const byNaturalOrder = (index: StructuralIndex) => (a: PointId, b: PointId) =>
  naturalRank(index, a) - naturalRank(index, b) || index.all.indexOf(a) - index.all.indexOf(b);

/** Exactly: the three index points are not collinear. */
export function spanning(index: StructuralIndex, a: PointId, b: PointId, c: PointId): boolean {
  const [p, q, r] = [a, b, c].map((id) => index.position(id));
  return !!p && !!q && !!r && !vIsZero(vCross(vSub(q, p), vSub(r, p)));
}

/** Index points that lie at right angles to `direction` as seen from `origin` (the plane through `origin` perpendicular to it). */
export function pointsAtRight(index: StructuralIndex, origin: PointId, direction: LineRef): PointId[] {
  const [o, a, b] = [origin, ...direction].map((id) => index.position(id));
  if (!o || !a || !b) return [];
  const d = vSub(b, a);
  return index.all.filter((id) => {
    const at = index.position(id);
    return !!at && radIsZero(vDot(vSub(at, o), d));
  });
}
