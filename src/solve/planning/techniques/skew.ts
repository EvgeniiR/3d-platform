/**
 * `distance.skew`: the distance between two skew lines by the cheapest argument that applies. One plan per question: each plan in
 * a family's pool takes a share of the shared search budget.
 */
import type { MetricSpine } from '../metricDemands';
import { techniqueRoleKey } from './plan';
import { buildPerpendicular, perpendicularRoles } from './skewPerpendicular';
import { defineTechnique, type TechniqueRole } from './types';

export const skew = defineTechnique<TechniqueRole>({
  id: 'distance.skew',
  goals: ['distance-lines'],
  argument: 'geometry',
  *roles(goal) {
    if (goal.kind === 'distance-lines') yield { key: techniqueRoleKey(...goal.first, ...goal.second), constructions: 0 };
  },
  build(goal, _role, s) {
    if (goal.kind !== 'distance-lines') return false;
    const variants: ((t: MetricSpine) => boolean)[] = [
      ...[...perpendicularRoles(goal.first, goal.second, s.index)].map((role) => (t: MetricSpine) => buildPerpendicular(t, role)),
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
