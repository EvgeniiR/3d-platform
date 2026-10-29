/** Open common-perpendicular schemes for two skew lines. */
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from './types';
import { perpendicularRoles, type PerpendicularRole } from './skewPerpendicular';
import { distanceScheme, line, length, on, contained, orthogonal } from './distanceSchemes';
interface Role extends TechniqueRole {
  readonly witness: PerpendicularRole;
}
export const skew = defineGoalTechnique<Role>({
  language: 'goal-graph',
  id: 'distance.skew',
  goals: ['distance-lines'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'distance-lines') return;
    for (const witness of perpendicularRoles(goal.first, goal.second, index))
      yield { key: techniqueRoleKey(...witness.normal, ...witness.carrier, ...witness.plane, witness.foot), constructions: 1, witness };
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'distance-lines') return null;
    const s = distanceScheme(index, work),
      r = role.witness;
    r.plane.forEach((p) => s.objects.point(p));
    const plane = s.objects.plane(r.plane),
      p = s.objects.point(r.foot),
      q = s.altitude(p, r.carrier),
      dropped = line(p, q);
    s.normal(r.normal, r.plane);
    s.add(orthogonal(dropped, r.normal), { kind: 'perpendicular.plane-direction', normal: r.normal, line: dropped, plane }, [
      { kind: 'line-perp-plane', line: r.normal, plane },
      contained(dropped, plane),
    ]);
    const root = { kind: 'distance-between-lines-sq' as const, first: goal.first, second: goal.second };
    s.add(root, { kind: 'distance.lines-common-perpendicular', first: r.normal, second: r.carrier, p, q }, [
      on(p, r.normal),
      on(q, r.carrier),
      length(p, q),
      orthogonal(dropped, r.normal),
      orthogonal(dropped, r.carrier),
    ]);
    return s.finish(root);
  },
});
