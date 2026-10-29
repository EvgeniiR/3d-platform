import { activeCompetitionScope } from '../../claim/competitionScope';
/**
 * The common perpendicular of two skew lines through a plane: one line is perpendicular to a plane that contains the other. The
 * perpendicular is the altitude, inside that plane, from the point where the first line meets it to the second line; it is
 * perpendicular to the first line because that line is perpendicular to every line of the plane.
 */
import { stableKey } from '../../claim/identity';
import type { LineRef, PointId, Triple } from '../../claim/types';
import { canonicalLine } from '../../claim/identity';
const metricLine = (...ends: [string, string]) => canonicalLine(ends);
import type { StructuralIndex } from '../structure/types';
import { byNaturalOrder, naturalRank, spanning } from './distanceSupport';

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
      const foot = index
        .onLine(normal)
        .filter((id) => members.includes(id))
        .sort(order)[0];
      if (!perpendicular || foot === undefined) continue;
      // The ends of a constructed foot that the plane does not name need an argument of their own.
      const definition = index.virtual.get(index.canonical(foot)),
        loose = definition && 'a' in definition ? [definition.a, definition.b].filter((id) => !plane.includes(id)).length : 0;
      found.push({
        normal,
        carrier,
        plane,
        foot,
        signature: stableKey([normal, carrier, [...members].sort()]),
        rank: [loose + naturalRank(index, foot) + naturalRank(index, third), index.all.indexOf(third)],
      });
    }
  }
  found.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1]);
  // One role per plane: the best-ranked third point names it.
  const planes = new Set<string>();
  let offered = 0;
  for (const { rank: _rank, signature, ...role } of found) {
    const identity = activeCompetitionScope()?.generation ? stableKey([role.normal, role.carrier, role.plane, role.foot]) : signature;
    if (planes.has(identity)) continue;
    planes.add(identity);
    yield role;
    if (++offered >= ROLES && !activeCompetitionScope()?.generation) return;
  }
}
