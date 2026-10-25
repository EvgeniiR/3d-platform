/**
 * `angle.line-plane.foot-projection`: the angle between a line and a plane read in the right triangle of a point P of the
 * line, its foot F on the plane and the point A where the line meets the plane. The line is the question's own, or a
 * parallel of it through two index points. Roles come from the structural index (a point of the plane on a carrier, another
 * point of the carrier whose foot on the plane is an index point); the prover justifies each one.
 */
import { compare, stableKey } from '../../claim/identity';
import type { LineRef, PointId } from '../../claim/types';
import { readsByTangent } from '../../rules/angleMetric';
import type { ClaimDemand } from '../demandTypes';
import { lengthDemand, metricLine, orthogonalDemand } from '../metricDemands';
import { containedIn, ensureMember, parallelDemand } from '../schoolConstructions';
import type { StructuralIndex } from '../structure/types';
import { carried } from './parallelCarrier';
import { defineTechnique, techniqueRoleKey, type TechniqueRole } from './types';

interface ProjectionRole extends TechniqueRole {
  /** The point where the carrier meets the plane, the point above it and the foot of that point. */
  readonly at: PointId;
  readonly far: PointId;
  readonly foot: PointId;
}

const sameLine = (a: LineRef, b: LineRef) => stableKey(metricLine(...a)) === stableKey(metricLine(...b));

function* projectionRoles(index: StructuralIndex, question: LineRef, plane: string): Iterable<ProjectionRole> {
  const target = metricLine(...question);
  if (!target.every((id) => index.position(id))) return;
  const inPlane = new Set(index.pointsIn(plane));
  const virtual = (id: PointId) => (index.virtual.has(id) ? 1 : 0);
  const found: (ProjectionRole & { readonly rank: readonly number[] })[] = [];
  const carriers: LineRef[] = [target];
  for (const other of index.parallels(target)) carriers.push(metricLine(...other));
  for (const carrier of carriers) {
    const points = index.onLine(carrier);
    // A carrier inside the plane makes the angle zero; the perpendicular case has its own reading.
    if (points.filter((id) => inPlane.has(id)).length !== 1) continue;
    const at = points.find((id) => inPlane.has(id))!;
    for (const far of points) {
      if (far === at || inPlane.has(far) || !index.inside(far)) continue;
      const foot = index.foot(far, plane);
      if (!foot || foot === far || foot === at || !index.inside(foot)) continue;
      const moved = sameLine(carrier, target) ? 0 : 1;
      const constructions = virtual(at) + virtual(far) + virtual(foot);
      // The question's own line through given points is the plain right triangle the figure planners already tell.
      if (!moved && !constructions) continue;
      found.push({
        key: techniqueRoleKey(at, far, foot),
        constructions,
        at,
        far,
        foot,
        rank: [constructions, moved, virtual(foot), virtual(far)],
      });
    }
  }
  found.sort((p, q) => {
    for (let i = 0; i < p.rank.length; i++) if (p.rank[i] !== q.rank[i]) return p.rank[i] - q.rank[i];
    return compare(p.key, q.key);
  });
  yield* found;
}

export const footProjection = defineTechnique<ProjectionRole>({
  id: 'angle.line-plane.foot-projection',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind === 'angle' && goal.target.kind === 'line-plane') yield* projectionRoles(index, goal.target.line, goal.target.plane);
  },
  build(goal, role, s) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'line-plane') return false;
    const { plane } = goal.target;
    const [at, far] = [s.indexPoint(role.at), s.indexPoint(role.far)];
    if (!at || !far) return false;
    const question = metricLine(...goal.target.line),
      sight = metricLine(at, far);
    // The ray AP lies on the question's line, or on a parallel to it.
    let realized: ClaimDemand[];
    if ([at, far].every((point) => s.index.onLine(question).includes(point))) {
      if (![at, far].every((point) => s.membership(point, { kind: 'line', line: question }))) return false;
      realized = [at, far].map((point): ClaimDemand => ({ kind: 'on-line', point, line: question }));
    } else {
      if (!carried(s, question, sight)) return false;
      realized = [parallelDemand(question, sight)];
    }
    if (!ensureMember(s, at, plane)) return false;
    const foot = s.foot(far, plane);
    if (!foot || foot === far || foot === at) return false;
    const height = metricLine(far, foot);
    const member: ClaimDemand = { kind: 'in-plane', point: at, plane };
    // An angle the answer writes with arctg is read from the legs; any other by the sine of the height over the segment.
    if (readsByTangent(s.snapshot, at, height[0], height[1], foot)) {
      const leg = metricLine(at, foot);
      if (!containedIn(s, leg, plane)) return false;
      s.add({ kind: 'perpendicular.plane-direction', normal: height, line: leg, plane }, [
        { kind: 'line-perp-plane', line: height, plane },
        { kind: 'line-in-plane', line: leg, plane },
      ]);
      if (!s.ensureLength(at, foot) || !s.ensureLength(far, foot)) return false;
      const legs = [orthogonalDemand([foot, at], [foot, far]), lengthDemand(at, foot), lengthDemand(far, foot)];
      s.add({ kind: 'angle.right-tangent', at, a: height[0], b: height[1], right: foot }, legs);
      s.add({ kind: 'angle.line-plane-projection', line: question, plane, at, far, foot }, [
        member,
        ...realized,
        { kind: 'foot-plane', point: far, plane, foot },
        { kind: 'angle', target: { kind: 'rays', at, first: far, second: foot } },
      ]);
      return true;
    }
    if (!s.ensureLength(far, foot) || !s.ensureLength(at, far)) return false;
    s.add({ kind: 'distance.perpendicular', point: far, plane, foot }, [
      { kind: 'in-plane', point: foot, plane },
      { kind: 'line-perp-plane', line: height, plane },
      lengthDemand(far, foot),
    ]);
    s.add({ kind: 'angle.line-plane-distance', line: question, plane, at, far }, [
      member,
      ...realized,
      { kind: 'distance-sq', point: far, plane },
      lengthDemand(at, far),
    ]);
    return true;
  },
});
