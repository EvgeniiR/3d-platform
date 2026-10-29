/** A point-line distance is an open altitude of a source right triangle. */
import { radIsZero } from '../../../math/rad';
import { vDot, vSub } from '../../../math/vec3';
import { figureCapabilities } from '../../rules/figureCapabilities';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from './types';
import { distanceScheme, line, length } from './distanceSchemes';
export const pointLine = defineGoalTechnique<TechniqueRole>({
  language: 'goal-graph',
  id: 'distance.point-line',
  goals: ['distance-point-line'],
  argument: 'geometry',
  *roles(goal, index) {
    if (
      goal.kind !== 'distance-point-line' ||
      goal.line.includes(goal.point) ||
      figureCapabilities(index.base.figure)?.kind === 'regular-prism'
    )
      return;
    const p = index.position(goal.point),
      a = index.position(goal.line[0]),
      b = index.position(goal.line[1]);
    if (p && a && b && radIsZero(vDot(vSub(a, p), vSub(b, p)))) yield { key: techniqueRoleKey(goal.point, ...goal.line), constructions: 1 };
  },
  propose(goal, _role, index, work) {
    if (goal.kind !== 'distance-point-line') return null;
    const s = distanceScheme(index, work),
      carrier = line(...goal.line),
      foot = s.altitude(goal.point, carrier);
    const root = { kind: 'distance-to-line-sq' as const, point: goal.point, line: carrier };
    s.add(root, { kind: 'distance.to-line', point: goal.point, line: carrier, foot }, [
      { kind: 'foot-line', point: goal.point, line: carrier, foot },
      length(goal.point, foot),
    ]);
    return s.finish(root);
  },
});
