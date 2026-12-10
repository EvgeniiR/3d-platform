/** Comparing the mathematical question before and after an action: which value edits preserve answer following and which invalidate a solution. */
import { sameSolidMeasure } from '../../solve/solidMeasureOptions';
import { questionScene, questionShape } from '../questionScene';
import { questionView } from '../lessonAdditions';
import { solutionProgressCompatibility, solutionSourceScene } from '../solutionProgress';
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
 * for one reason: a token naming a drawn object makes it part of a retained original
 * question (`excludedLessonAdditions`), inside a walkthrough or a saved selected argument.
 */
type QuestionParts = Pick<AppState, 'scene' | 'taskKind' | 'solidMeasure' | 'slots' | 'statement'>;

/**
 * The scene the question is read from for these parts, in the walkthrough that `state` is in:
 * a matching saved source keeps its original membership; otherwise the ordinary walkthrough
 * projection applies (D-024). Every comparison uses the valid before-state binding and the same
 * membership for both sides, so newly reached objects still invalidate the question.
 */
export function questionSceneOf(state: AppState, parts: QuestionParts): Scene {
  const progress = state.solutionProgress;
  if (progress && solutionProgressCompatibility(progress, state, solutionSourceScene(state, progress.source)) === 'ready') {
    return solutionSourceScene({ ...state, ...parts }, progress.source);
  }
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
 * question and ends answer following.
 */
export function followsAnswer(state: AppState, from: QuestionParts, to: QuestionParts): boolean {
  if (
    !state.followAnswer ||
    from.taskKind !== to.taskKind ||
    !sameSolidMeasure(from.solidMeasure, to.solidMeasure) ||
    !sameTaskSlots(from.slots, to.slots)
  )
    return false;
  const before = questionSceneOf(state, from);
  const after = questionSceneOf(state, to);
  return before === after || questionShape(before) === questionShape(after);
}

/**
 * The answer and the reveal exactly as they stood before a value edit that answer following
 * accepts. The solution itself is not stored: it is recomputed from the new values by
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
    followAnswer: state.followAnswer,
  };
}

/**
 * Whether an action changed the exact scene the question is read from.
 *
 * A retained original source also follows statement references outside the walkthrough:
 * naming an annotation changes nothing in the scene and everything in what the question reaches.
 * Without retained progress the ordinary scene and walkthrough boundaries remain unchanged.
 */
export function questionEdited(state: AppState, next: AppState): boolean {
  if (
    next.scene === state.scene &&
    !((state.walkthrough !== null || state.solutionProgress !== null) && next.statement !== state.statement)
  )
    return false;
  return questionScene(questionSceneOf(state, next)) !== questionScene(questionSceneOf(state, state));
}
