/**
 * `angle.lines.perpendicular-plane`: two lines are perpendicular because one of them lies in a plane the other is perpendicular
 * to (a line normal to two intersecting lines of the plane, the height of a pyramid, a square's diagonal). The plane is found
 * by the prover's structural techniques from the index (`orthogonal`), which write the argument; this technique offers it as a
 * plan to the families that ask whether two directions are perpendicular and to the angle between lines that turns out to be 90 degrees.
 */
import type { LineRef } from '../../claim/types';
import { metricLine, orthogonalDemand, type MetricSpine } from '../metricDemands';
import { defineTechnique, techniqueRoleKey, type TechniqueGoal, type TechniqueRole } from './types';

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

export const perpendicularPlane = defineTechnique<PairRole>({
  id: 'angle.lines.perpendicular-plane',
  goals: ['perpendicular', 'angle'],
  argument: 'geometry',
  *roles(goal, index) {
    const pair = pairOf(goal);
    if (!pair) return;
    // The lines keep the order of the question: the step that concludes names them as the statement does.
    const [first, second] = [metricLine(...pair.first), metricLine(...pair.second)];
    if (![...first, ...second].every((id) => index.position(id))) return;
    yield { key: techniqueRoleKey(...first, ...second), constructions: 0, first, second };
  },
  build(goal, role, s: MetricSpine) {
    const pair = pairOf(goal);
    // A pair that is not perpendicular is no argument: the angle between lines is then read in a triangle.
    if (!pair || !s.orthogonal(role.first, role.second)) return false;
    if (pair.angle)
      s.add({ kind: 'angle.lines-directions', first: role.first, second: role.second }, [orthogonalDemand(role.first, role.second)]);
    return true;
  },
});
