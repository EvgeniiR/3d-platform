/**
 * `distance.point-plane`: the distance of a point to a plane by the cheapest argument that applies: the foot the figure already
 * has (a vertex over a vertex, the apex over the centre, a midpoint) or a perpendicular section (a vertical plane of a prism, the
 * axial plane or the apothem plane of a pyramid). One plan per question: each plan in a family's pool
 * takes a share of the shared search budget.
 */
import type { MetricSpine } from '../metricDemands';
import { techniqueRoleKey } from './plan';
import { buildFootDistance } from './pointPlaneFoot';
import { buildSectionDistance, sectionRoles } from './pointPlaneSection';
import { defineTechnique, type TechniqueRole } from './types';

export const pointPlane = defineTechnique<TechniqueRole>({
  id: 'distance.point-plane',
  goals: ['distance-point-plane'],
  argument: 'geometry',
  *roles(goal) {
    if (goal.kind === 'distance-point-plane') yield { key: techniqueRoleKey(goal.point), constructions: 0 };
  },
  build(goal, _role, s) {
    if (goal.kind !== 'distance-point-plane') return false;
    const { point, plane } = goal;
    const variants: ((t: MetricSpine) => boolean)[] = [
      (t) => buildFootDistance(t, point, plane),
      ...[...sectionRoles(point, plane, s.index)].map((role) => (t: MetricSpine) => buildSectionDistance(t, point, plane, role)),
    ];
    let best = -1,
      cheapest = Infinity;
    variants.forEach((variant, at) => {
      const { value, cost } = s.probe(variant);
      if (value && cost < cheapest) [best, cheapest] = [at, cost];
    });
    return best >= 0 && variants[best](s);
  },
});
