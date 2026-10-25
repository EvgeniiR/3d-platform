/**
 * `distance.point-line`: the distance of a point to a line as the altitude of the right triangle whose right angle at the point
 * the figure already has. One plan per question: each plan in a family's pool takes a share of the shared search budget.
 */
import { figureCapabilities } from '../../rules/figureCapabilities';
import { DistanceComposition } from '../distanceComposition';
import { lengthDemand, metricLine } from '../metricDemands';
import { techniqueRoleKey } from './plan';
import { defineTechnique, type TechniqueRole } from './types';

export const pointLine = defineTechnique<TechniqueRole>({
  id: 'distance.point-line',
  goals: ['distance-point-line'],
  argument: 'geometry',
  *roles(goal) {
    if (goal.kind === 'distance-point-line') yield { key: techniqueRoleKey(goal.point, ...goal.line), constructions: 0 };
  },
  build(goal, _role, s) {
    if (goal.kind !== 'distance-point-line') return false;
    const { point } = goal,
      line = metricLine(...goal.line);
    // A regular prism keeps its reviewed teaching: the technique's proof there is not shorter.
    if (line.includes(point) || figureCapabilities(s.base.figure)?.kind === 'regular-prism') return false;
    const plan = new DistanceComposition(s.base, s);
    if (!plan.isRight([point, line[0]], [point, line[1]]) || !plan.right(point, line[0], line[1])) return false;
    const foot = plan.rightAltitude(point, line[0], line[1]);
    if (!foot) return false;
    s.add({ kind: 'distance.to-line', point, line, foot }, [{ kind: 'foot-line', point, line, foot }, lengthDemand(point, foot)]);
    return true;
  },
});
