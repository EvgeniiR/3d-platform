/** Exact affine determinant cancellation for complementary tetrahedron parts. */
import { convexHullFaces } from '../geometry/hull';
import { RAD_ONE, radDiv, radEq, radMul, radSign, radSub, type Rad } from '../math/rad';
import { vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import type { Pt } from './types';

export interface CoordinateVolumePartition {
  readonly whole: readonly Pt[];
  readonly cut: readonly Pt[];
  readonly small: readonly Pt[];
  readonly remainder: readonly Pt[];
  readonly shares: readonly Rad[];
  readonly fraction: Rad;
}
const same = (a: readonly Pt[], b: readonly Pt[]) =>
  a.length === b.length && a.every((p) => b.some((q) => p.id === q.id && vEq(p.position, q.position)));

/** A source-bound convex boundary and three strict edge positions certify the complementary bodies. */
export function coordinateVolumePartition(first: readonly Pt[], second: readonly Pt[]): CoordinateVolumePartition | null {
  const union = [...first, ...second].filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i);
  if (union.length > 10 || (first.length !== 4 && second.length !== 4)) return null;
  const hull = convexHullFaces(union);
  if (hull.warning || hull.faces.length !== 4) return null;
  const at = new Map(union.map((p) => [p.id, p.position]));
  const ids = [
    ...new Set(
      hull.faces.flatMap((face) =>
        face.filter(
          (id, i) =>
            !vIsZero(
              vCross(
                vSub(at.get(face[(i + face.length - 1) % face.length])!, at.get(id)!),
                vSub(at.get(face[(i + 1) % face.length])!, at.get(id)!),
              ),
            ),
        ),
      ),
    ),
  ];
  if (ids.length !== 4) return null;
  const whole = ids.map((id) => union.find((p) => p.id === id)!);
  for (const small of [first, second]) {
    if (small.length !== 4) continue;
    for (const apex of whole) {
      if (!small.some((p) => p.id === apex.id)) continue;
      const ends = whole.filter((p) => p.id !== apex.id),
        cut: Pt[] = [],
        shares: Rad[] = [];
      for (const end of ends) {
        const direction = vSub(end.position, apex.position),
          square = vLenSq(direction);
        const found = small
          .filter((p) => p.id !== apex.id)
          .map((p) => ({ p, t: radDiv(vDot(vSub(p.position, apex.position), direction), square) }))
          .find(
            ({ p, t }) =>
              t && radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 && vEq(p.position, vAdd(apex.position, vScale(direction, t))),
          );
        if (!found?.t) break;
        cut.push(found.p);
        shares.push(found.t);
      }
      if (cut.length !== 3 || new Set(cut.map((p) => p.id)).size !== 3) continue;
      const remainder = [...ends, ...cut];
      if (!same(small, [apex, ...cut]) || !same(small === first ? second : first, remainder)) continue;
      const fraction = shares.reduce(radMul, RAD_ONE);
      // A separate hull decomposition checks the partition and its determinant coefficient.
      const volume = (points: readonly Pt[]) => {
        const hull = convexHullFaces(points);
        const positions = new Map(points.map((p) => [p.id, p.position]));
        return hull.warning ? null : measuresOfPolyhedron(hull.faces.map((face) => face.map((id) => positions.get(id)!)))?.volume;
      };
      const allVolume = volume(whole),
        smallVolume = volume(small),
        remainderVolume = volume(remainder);
      if (
        !allVolume ||
        !smallVolume ||
        !remainderVolume ||
        !radEq(smallVolume, radMul(allVolume, fraction)) ||
        !radEq(remainderVolume, radMul(allVolume, radSub(RAD_ONE, fraction)))
      )
        continue;
      return { whole: [apex, ...ends], cut, small: [apex, ...cut], remainder, shares, fraction };
    }
  }
  return null;
}
