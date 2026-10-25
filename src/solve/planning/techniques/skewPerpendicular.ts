/**
 * The common perpendicular of two skew lines through a plane: one line is perpendicular to a plane that contains the other. The
 * perpendicular is the altitude, inside that plane, from the point where the first line meets it to the second line; it is
 * perpendicular to the first line because that line is perpendicular to every line of the plane.
 */
import { stableKey } from '../../claim/identity';
import type { LineRef, PointId, Triple } from '../../claim/types';
import { DistanceComposition } from '../distanceComposition';
import { lengthDemand, metricLine, orthogonalDemand, type MetricSpine } from '../metricDemands';
import type { StructuralIndex } from '../structure/types';
import { altitudeFoot, byNaturalOrder, naturalRank, pointInPlane, pointOnLine, spanning } from './distanceSupport';

/** Planes offered per orientation: every examined role is another build, and one plan is kept. */
const ROLES = 2;

export interface PerpendicularRole {
  /** The line perpendicular to the plane. */
  readonly normal: LineRef;
  /** The line of the plane; the perpendicular is dropped to it. */
  readonly carrier: LineRef;
  /** The plane: the carrier and a third point. */
  readonly plane: Triple;
  /** Where the normal meets the plane. */
  readonly foot: PointId;
}

/** Planes through one line perpendicular to the other, the board's choices first (given points, then midpoints, then centres). */
export function* perpendicularRoles(first: LineRef, second: LineRef, index: StructuralIndex): Generator<PerpendicularRole> {
  const order = byNaturalOrder(index),
    found: (PerpendicularRole & { readonly rank: readonly number[]; readonly signature: string })[] = [];
  for (const [normal, carrier] of [
    [metricLine(...first), metricLine(...second)],
    [metricLine(...second), metricLine(...first)],
  ] as const) {
    for (const third of [...index.all].sort(order)) {
      if (index.onLine(carrier).includes(third) || !spanning(index, carrier[0], carrier[1], third)) continue;
      const plane: Triple = [carrier[0], carrier[1], third],
        members = index.pointsIn(plane);
      const perpendicular = index.normals(plane).some((n) => normal.every((id) => index.onLine(n.line).includes(id)));
      const foot = index.onLine(normal).filter((id) => members.includes(id)).sort(order)[0];
      if (!perpendicular || foot === undefined) continue;
      // The ends of a constructed foot that the plane does not name need an argument of their own.
      const definition = index.virtual.get(index.canonical(foot)),
        loose = definition && 'a' in definition ? [definition.a, definition.b].filter((id) => !plane.includes(id)).length : 0;
      found.push({ normal, carrier, plane, foot, signature: stableKey([normal, carrier, [...members].sort()]), rank: [loose + naturalRank(index, foot) + naturalRank(index, third), index.all.indexOf(third)] });
    }
  }
  found.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1]);
  // One role per plane: the best-ranked third point names it.
  const planes = new Set<string>();
  let offered = 0;
  for (const { rank: _rank, signature, ...role } of found) {
    if (planes.has(signature)) continue;
    planes.add(signature);
    yield role;
    if (++offered >= ROLES) return;
  }
}

/** Builds the role into the spine; false when it is not derivable. */
export function buildPerpendicular(s: MetricSpine, role: PerpendicularRole): boolean {
  const third = s.indexPoint(role.plane[2]);
  if (!third) return false;
  const plane = s.carrier([role.plane[0], role.plane[1], third]);
  const foot = pointOnLine(s, role.foot, role.normal);
  if (!foot || pointInPlane(s, role.foot, plane) !== foot || !s.normal(role.normal, plane)) return false;
  const plan = new DistanceComposition(s.base, s);
  if (!plan.lineIn(role.carrier, plane)) return false;
  const q = altitudeFoot(plan, foot, role.carrier, true);
  if (!q || !plan.lineIn(metricLine(foot, q), plane)) return false;
  const dropped = metricLine(foot, q);
  s.add({ kind: 'perpendicular.plane-direction', normal: role.normal, line: dropped, plane }, [
    { kind: 'line-perp-plane', line: role.normal, plane },
    { kind: 'line-in-plane', line: dropped, plane },
  ]);
  s.add({ kind: 'distance.lines-common-perpendicular', first: role.normal, second: role.carrier, p: foot, q }, [
    { kind: 'on-line', point: foot, line: role.normal },
    { kind: 'on-line', point: q, line: role.carrier },
    lengthDemand(foot, q),
    orthogonalDemand(dropped, role.normal),
    orthogonalDemand(dropped, role.carrier),
  ]);
  return true;
}
