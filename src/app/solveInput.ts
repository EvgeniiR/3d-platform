import type { SolveInput } from '../solve/types';
import type { Scene } from '../model/types';
import { assembleSolveInput, solveParts, type SolveParts } from '../tasks/taskSolveInput';
import { questionView } from './lessonAdditions';
import type { AppState } from './store';

type SolveInputState = Pick<
  AppState,
  'scene' | 'walkthrough' | 'lessonCheckpoint' | 'taskKind' | 'solidMeasure' | 'slots' | 'statement' | 'scale'
>;

/**
 * The exact task the solvers and the method list receive: the shared assembly
 * (`assembleSolveInput`) over `questionView`, so the workspace and the proofs of the walkthrough
 * rule read the same thing. Outside the walkthrough the view is the scene itself and nothing is
 * filtered; inside it, what the teacher drew after the walkthrough began and the question does
 * not name is absent (D-024).
 */
export function buildSolveInput(
  state: SolveInputState,
  parts: SolveParts = solveParts(state.scene),
  view: Scene = questionView(state),
): SolveInput {
  return assembleSolveInput(state, { parts, view });
}
