/** Comparing the mathematical question before and after an action: what the exploration follows and what invalidates a solution. */
import { questionScene, questionShape } from '../questionScene';
import { questionView } from '../lessonAdditions';
import type { Scene } from '../../model/types';
import { sameSlotValue, type SlotValue } from '../../solve/types';
import type { AppState } from './types';

/** Structural equality is only needed at gesture boundaries, never per pointer frame. */
export function sameDocumentScene(one: Scene, two: Scene): boolean {
  return one === two || JSON.stringify(one) === JSON.stringify(two);
}

/** Persisted history is parsed into fresh arrays, so task input equality must be structural. */
export function sameTaskSlots(one: Record<string, SlotValue>, two: Record<string, SlotValue>): boolean {
  const oneKeys = Object.keys(one).sort();
  const twoKeys = Object.keys(two).sort();
  return oneKeys.length === twoKeys.length && oneKeys.every((key, index) => key === twoKeys[index] && sameSlotValue(one[key], two[key]));
}

/**
 * The parts of a state that make up the mathematical question. The statement is among them
 * for one reason: inside the walkthrough a token that names an object the teacher drew
 * makes that object part of the question (`excludedLessonAdditions`).
 */
type QuestionParts = Pick<AppState, 'scene' | 'taskKind' | 'slots' | 'statement'>;

/**
 * The scene the question is read from for these parts, in the walkthrough that `state` is in:
 * the scene itself outside it, and inside it without the drawing the question does not name
 * (D-024). Every comparison of two questions in this file goes through here, so none of them
 * can take a lesson addition for an edit of the question.
 */
export function questionSceneOf(state: AppState, parts: QuestionParts): Scene {
  return questionView({ walkthrough: state.walkthrough, lessonCheckpoint: state.lessonCheckpoint, ...parts });
}

/**
 * Whether an edit that changed the question from `from` to `to` only moved its values
 * while the teacher follows the answer (D-024).
 *
 * The task and its data must be the same — compared by content, because a rebuild of the
 * figure for a new dimension hands back fresh slot arrays holding the very same points —
 * and the scene must keep its shape: the same points attached to the same objects, the
 * same constructions, the same template (`questionShape`). Anything else is a different
 * question and ends the exploration the ordinary way.
 */
export function followsExploration(state: AppState, from: QuestionParts, to: QuestionParts): boolean {
  if (!state.exploring || from.taskKind !== to.taskKind || !sameTaskSlots(from.slots, to.slots)) return false;
  const before = questionSceneOf(state, from);
  const after = questionSceneOf(state, to);
  return before === after || questionShape(before) === questionShape(after);
}

/**
 * The answer and the reveal exactly as they stood before a value edit the exploration
 * follows. The solution itself is not stored: it is recomputed from the new values by
 * whoever draws it, so keeping `solved` is what keeps it live.
 */
export function keepingReveal(next: AppState, state: AppState): AppState {
  return {
    ...next,
    solved: state.solved,
    solutionStale: state.solutionStale,
    revealed: state.revealed,
    revealedStage: state.revealedStage,
    activeStepId: state.activeStepId,
    hideAnswer: state.hideAnswer,
    exploring: state.exploring,
  };
}

/**
 * Whether an action changed the exact scene the question is read from.
 *
 * Outside the walkthrough that is a change of the scene whose key differs, as ever. Inside it
 * the statement counts as well: a token that names an object drawn during the walkthrough
 * changes nothing in the scene and everything in what the question reaches.
 */
export function questionEdited(state: AppState, next: AppState): boolean {
  if (next.scene === state.scene && !(state.walkthrough !== null && next.statement !== state.statement)) return false;
  return questionScene(questionSceneOf(state, next)) !== questionScene(questionSceneOf(state, state));
}
