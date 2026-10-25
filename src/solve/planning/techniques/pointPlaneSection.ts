/**
 * The perpendicular section of `distance.point-plane`: a plane through the point perpendicular to a line of the target plane cuts
 * it in a trace; the perpendicular from the point to the trace, lying in a plane perpendicular to the target, is
 * perpendicular to the target. This is the vertical section of a prism or box, the axial section of a pyramid and the
 * apothem plane of a regular pyramid with one argument.
 */
import { stableKey } from '../../claim/identity';
import { planeTriple } from '../../claim/planes';
import type { LineRef, PointId, Triple } from '../../claim/types';
import { DistanceComposition } from '../distanceComposition';
import { metricLine } from '../metricDemands';
import { ensureMember } from '../schoolConstructions';
import { altitudeFoot, byNaturalOrder, pointsAtRight, spanning } from './distanceSupport';
import type { StructuralIndex } from '../structure/types';
import type { MetricSpine } from '../metricDemands';

/** Sections offered: every examined role is another plan in the family's pool, so the best few only. */
const ROLES = 2;

export interface SectionRole {
  /** A line of the target plane perpendicular to the section plane. */
  readonly normal: LineRef;
  /** The section plane, through the point. */
  readonly section: Triple;
  /** The trace of the target plane in the section plane. */
  readonly trace: LineRef;
}

/** Section roles in board order, a section and its trace once each. */
export function* sectionRoles(point: PointId, plane: string, index: StructuralIndex): Generator<SectionRole> {
    const inPlane = index.pointsIn(plane),
      order = byNaturalOrder(index),
      given = inPlane.filter((id) => index.domain.includes(id));
    if (inPlane.includes(point)) return;
    const triple: readonly string[] = planeTriple(index.base, plane) ?? [],
      edges = new Set(index.structure.faces.flatMap((face) => face.map((a, i) => stableKey(metricLine(a, face[(i + 1) % face.length])))));
    const found: (SectionRole & { readonly rank: readonly number[] })[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < given.length; i++)
      for (let j = i + 1; j < given.length; j++) {
        const normal = metricLine(given[i], given[j]),
          carrier = stableKey(index.onLine(normal).slice().sort());
        if (seen.has(carrier)) continue;
        seen.add(carrier);
        const level = pointsAtRight(index, point, normal)
          .filter((id) => id !== point)
          .sort(order);
        // The section plane: the point and two more points at right angles to the line, the first non-collinear pair.
        const first = level[0],
          second = level.find((id) => first !== undefined && id !== first && spanning(index, point, first, id));
        if (first === undefined || second === undefined) continue;
        const section: Triple = [point, first, second];
        const trace = index
          .pointsIn(section)
          .filter((id) => inPlane.includes(id))
          .sort(order);
        if (trace.length < 2) continue;
        const virtual = [...section, trace[0], trace[1]].filter((id) => index.virtual.has(index.canonical(id))).length,
          // Points of the target plane beyond its defining triple need a parallel-membership argument of their own.
          loose = [...normal, trace[0], trace[1]].filter((id) => !triple.includes(id)).length;
        found.push({
          normal,
          section,
          trace: metricLine(trace[0], trace[1]),
          rank: [loose + virtual, level.indexOf(first) + level.indexOf(second), edges.has(stableKey(normal)) ? 0 : 1],
        });
      }
    found.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2]);
    // One role per section and trace: the normals of the same section differ only in which edge is named.
    const planes = new Set<string>();
    for (const role of found) {
      const plane = stableKey([role.section, role.trace]);
      if (planes.has(plane)) continue;
      planes.add(plane);
      yield role;
      if (planes.size >= ROLES) return;
    }
}

/** Builds one section role into the spine; false when it is not derivable. */
export function buildSectionDistance(s: MetricSpine, point: PointId, plane: string, role: SectionRole): boolean {
    const points = [...role.section, ...role.trace].map((id) => (id === point ? point : s.indexPoint(id)));
    if (points.some((id) => id === null)) return false;
    const [a, b, c, e0, e1] = points as PointId[];
    const section = s.carrier([a, b, c]),
      trace = metricLine(e0, e1),
      plan = new DistanceComposition(s.base, s);
    for (const id of trace) if (!s.guarded((t) => ensureMember(t, id, plane)) || !s.guarded((t) => ensureMember(t, id, section))) return false;
    for (const id of role.normal) if (!s.guarded((t) => ensureMember(t, id, plane))) return false;
    if (!s.normal(role.normal, section)) return false;
    const foot = altitudeFoot(plan, point, trace);
    return !!foot && plan.perpendicularSection(point, foot, trace, section, plane, role.normal);
}
