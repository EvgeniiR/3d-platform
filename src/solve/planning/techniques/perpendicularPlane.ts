/**
 * `angle.lines.perpendicular-plane`: two lines are perpendicular because one of them lies in a plane the other is perpendicular
 * to (a line normal to two intersecting lines of the plane, the height of a pyramid, a square's diagonal). The plane is found
 * in the admitted source domain; its normal, incidence and direction witnesses remain open checked obligations. It serves
 * direction-perpendicularity questions and angles between lines that turn out to be 90 degrees.
 */
import { radIsZero } from '../../../math/rad';
import { vDot, vSub } from '../../../math/vec3';
import type { LineRef } from '../../claim/types';
import { canonicalLine } from '../../claim/identity';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueGoal, type TechniqueRole } from './types';

const metricLine = (...points: [string, string]) => canonicalLine(points);

interface PairRole extends TechniqueRole {
  readonly first: LineRef;
  readonly second: LineRef;
}

/** The two lines of the question, when the question is about the perpendicularity of directions. */
function pairOf(goal: TechniqueGoal): { readonly first: LineRef; readonly second: LineRef; readonly angle: boolean } | null {
  if (goal.kind === 'perpendicular' && goal.goal.kind === 'orthogonal-directions')
    return { first: goal.goal.first, second: goal.goal.second, angle: false };
  if (goal.kind === 'angle' && goal.target.kind === 'lines') return { first: goal.target.first, second: goal.target.second, angle: true };
  return null;
}

export const perpendicularPlane = defineGoalTechnique<PairRole>({
  language: 'goal-graph',
  id: 'angle.lines.perpendicular-plane',
  goals: ['perpendicular', 'angle'],
  argument: 'geometry',
  *roles(goal, index) {
    const pair = pairOf(goal);
    if (!pair) return;
    // The lines keep the order of the question: the step that concludes names them as the statement does.
    const [first, second] = [metricLine(...pair.first), metricLine(...pair.second)];
    if (![...first, ...second].every((id) => index.position(id))) return;
    const [a, b, c, d] = [...first, ...second].map((id) => index.position(id)!);
    if (!radIsZero(vDot(vSub(b, a), vSub(d, c)))) return;
    yield { key: techniqueRoleKey(...first, ...second), constructions: 0, first, second };
  },
  propose(goal, role) {
    const pair = pairOf(goal);
    if (!pair) return null;
    const perpendicular = { kind: 'orthogonal-directions' as const, first: role.first, second: role.second };
    const root = pair.angle && goal.kind === 'angle' ? { kind: 'angle' as const, target: goal.target } : perpendicular;
    return {
      root,
      auxiliaries: {},
      planes: {},
      rows: pair.angle
        ? [
            {
              target: root,
              obligation: {
                binding: { kind: 'angle.lines-directions', first: role.first, second: role.second },
                premises: [perpendicular],
                conditions: [],
              },
            },
          ]
        : [],
    };
  },
});
