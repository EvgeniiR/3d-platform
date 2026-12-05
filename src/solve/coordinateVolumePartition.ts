/** Exact complementary tetrahedron and pyramid parts. */
import { contourCornerIds, convexHullFaces } from '../geometry/hull';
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

function edgeShares(apex: Pt, ends: readonly Pt[], candidates: readonly Pt[]) {
  const cut: Pt[] = [];
  const shares: Rad[] = [];
  for (const end of ends) {
    const direction = vSub(end.position, apex.position);
    const square = vLenSq(direction);
    const found = candidates
      .map((p) => ({ p, t: radDiv(vDot(vSub(p.position, apex.position), direction), square) }))
      .find(
        ({ p, t }) => t && radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 && vEq(p.position, vAdd(apex.position, vScale(direction, t))),
      );
    if (!found?.t) return null;
    cut.push(found.p);
    shares.push(found.t);
  }
  return new Set(cut.map((p) => p.id)).size === ends.length ? { cut, shares } : null;
}

function hullVolume(points: readonly Pt[]) {
  const hull = convexHullFaces(points);
  const positions = new Map(points.map((p) => [p.id, p.position]));
  return hull.warning ? null : measuresOfPolyhedron(hull.faces.map((face) => face.map((id) => positions.get(id)!)))?.volume;
}

/** Certify the fractions against all three hull volumes independently of the shortcut. */
function checkedPartition(apex: Pt, ends: readonly Pt[], cut: readonly Pt[], shares: readonly Rad[], fraction: Rad) {
  const whole = [apex, ...ends];
  const small = [apex, ...cut];
  const remainder = [...ends, ...cut];
  const allVolume = hullVolume(whole);
  const smallVolume = hullVolume(small);
  const remainderVolume = hullVolume(remainder);
  if (
    !allVolume ||
    !smallVolume ||
    !remainderVolume ||
    !radEq(smallVolume, radMul(allVolume, fraction)) ||
    !radEq(remainderVolume, radMul(allVolume, radSub(RAD_ONE, fraction)))
  )
    return null;
  return { whole, cut, small, remainder, shares, fraction };
}

/** In a polygonal pyramid, admit a cut only when one homothety maps the entire base contour onto it. */
function homotheticPyramidPartition(first: readonly Pt[], second: readonly Pt[]): CoordinateVolumePartition | null {
  const [small, remainder] = first.length < second.length ? [first, second] : [second, first];
  const sides = small.length - 1;
  if (sides < 4 || remainder.length !== 2 * sides || remainder.length > 40) return null;
  const shared = small.filter((point) => remainder.some((other) => other.id === point.id && vEq(other.position, point.position)));
  if (shared.length !== sides) return null;
  const apex = small.find((point) => !shared.includes(point))!;
  const base = remainder.filter((point) => !shared.some((other) => other.id === point.id));
  if (base.length !== sides || base.some((point) => point.id === apex.id)) return null;
  const match = edgeShares(apex, base, shared);
  if (!match || !match.shares.every((share) => radEq(share, match.shares[0]))) return null;
  const hull = convexHullFaces([apex, ...base]);
  const baseFace = hull.faces.find((face) => face.length === sides && !face.includes(apex.id));
  if (hull.warning || !baseFace) return null;
  const ends = baseFace.map((id) => base.find((p) => p.id === id)!);
  if (contourCornerIds([{ ids: baseFace, positions: ends.map((p) => p.position) }]).size !== sides) return null;
  const cut = ends.map((end) => match.cut[base.indexOf(end)]);
  const scale = match.shares[0];
  return checkedPartition(apex, ends, cut, match.shares, radMul(scale, radMul(scale, scale)));
}

/** Certify the complementary bodies by a convex boundary and strict edge positions. */
export function coordinateVolumePartition(first: readonly Pt[], second: readonly Pt[]): CoordinateVolumePartition | null {
  if (first.length !== 4 && second.length !== 4) return homotheticPyramidPartition(first, second);
  const union = [...first, ...second].filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i);
  if (union.length > 10) return null;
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
      const ends = whole.filter((p) => p.id !== apex.id);
      const match = edgeShares(
        apex,
        ends,
        small.filter((p) => p.id !== apex.id),
      );
      if (!match) continue;
      const { cut, shares } = match;
      const remainder = [...ends, ...cut];
      if (!same(small, [apex, ...cut]) || !same(small === first ? second : first, remainder)) continue;
      const checked = checkedPartition(apex, ends, cut, shares, shares.reduce(radMul, RAD_ONE));
      if (checked) return checked;
    }
  }
  return null;
}
