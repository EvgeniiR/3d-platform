/** Rules that hold after every action whichever path produced it: reserved names, the lasting notice, the stale cause, the walkthrough checkpoint, the reveal and the pristine revision. */
import { questionScene } from '../questionScene';
import { describeLessonChanges } from '../lessonChanges';
import { withReservedPointNames } from '../../model/sceneObjects';
import type { Scene } from '../../model/types';
import { routeKey, type RouteCode } from '../../solve/routes';
import type { Action } from './actions';
import { draftSnapshot } from '../history';
import { PREPARATION_ACTIONS } from './presentation';
import { questionSceneOf, sameTaskSlots } from './question';
import type { AppState } from './types';
import { revealOf, sameReveal, walkthroughHandlers } from './walkthrough';

/**
 * The names a new point may not take while the task is solved: the labels the shown solution
 * writes for the points it builds (`AppState.reservedLabels`), on top of the scene's own.
 *
 * One seam for every way a point gets its letter — a free point, a point on a face, a midpoint,
 * an intersection, a circle's centre, a section's corner. `suggestAuxName` reads the names set
 * here, so a construction added later cannot forget to ask. Names the teacher types are not
 * policed. Nothing is reserved without a solution, so a task nobody solved names points as ever.
 */
export function withReservedNames<T>(state: AppState, run: () => T): T {
  return withReservedPointNames(state.solved ? state.reservedLabels : [], run);
}

export function sameRoute(one: RouteCode | undefined, two: RouteCode | undefined): boolean {
  return one && two ? routeKey(one) === routeKey(two) : one === two;
}

/** An unsuccessful capture attempt ends with accepted progress, cancellation or an explicit retry. */
export function withCaptureRefusal(before: AppState, after: AppState, action: Action): AppState {
  if (!after.message?.questionCapture || after.message !== before.message) return after;
  const explicitRequest = action.type === 'set-active-slot' && action.key === after.activeSlot;
  return explicitRequest || after.activeSlot === null || before.activeSlot !== after.activeSlot || before.slots !== after.slots
    ? { ...after, message: null }
    : after;
}

/**
 * A lasting notice (the take-back after a return to the start of a walkthrough) ends with the
 * walkthrough or with the next change of what the lesson holds — and not on a timer.
 */
export function withLastingNotice(before: AppState, after: AppState): AppState {
  if (after === before || !after.message?.lasting || after.message !== before.message) return after;
  const left = before.walkthrough !== null && after.walkthrough === null;
  return left || documentContentChanged(before, after) ? { ...after, message: null } : after;
}

/**
 * Say what made the solution stale (`AppState.solutionStaleCause`), once, at the action that did.
 *
 * It is the same difference the card and the exit offer already describe: between the lesson
 * as it stood when the solution last agreed with it — the start of the walkthrough when one has
 * just been left, the state before the action otherwise — and the lesson now. A difference that
 * names only objects added or restyled is the drawing; anything else, or a later action that
 * changes the question after the drawing did, is the question.
 */
export function withStaleCause(before: AppState, after: AppState): AppState {
  if (after === before) return after;
  if (!after.solutionStale) return after.solutionStaleCause === null ? after : { ...after, solutionStaleCause: null };
  const becameStale = !before.solutionStale;
  if (!becameStale && !documentContentChanged(before, after)) return after;
  const left = before.walkthrough !== null && after.walkthrough === null && before.lessonCheckpoint !== null;
  const base = left ? before.lessonCheckpoint!.document : draftSnapshot(before);
  const changes = describeLessonChanges(base, draftSnapshot(after));
  const drawingOnly =
    changes !== null &&
    changes.problem.length === 0 &&
    changes.changed.length === 0 &&
    changes.moved.length === 0 &&
    changes.removed.length === 0;
  const cause = drawingOnly && (becameStale || before.solutionStaleCause === 'drawing') ? 'drawing' : 'question';
  return after.solutionStaleCause === cause ? after : { ...after, solutionStaleCause: cause };
}

/**
 * Keep the checkpoint of the walkthrough (D-099) up to date after every action.
 *
 * While walking, the checkpoint's reveal follows the shown one whenever the question is again
 * the checkpoint's own and the method and route are unchanged. So an edit of the question
 * that restarts the steps leaves the checkpoint at the step reached before it, and a return
 * brings back the solution and that step, while whatever the teacher reveals on the
 * untouched question moves the checkpoint with it. A drag is judged at its end, not at every
 * frame: the key of a question is not computed while a pointer moves.
 *
 * Outside the walkthrough a checkpoint exists only as the offer to remove what was built. It
 * lasts until the document's content changes by any other action; preparation (view switches,
 * the method) is not content.
 */
export function withLessonCheckpoint(before: AppState, after: AppState): AppState {
  const checkpoint = after.lessonCheckpoint;
  if (checkpoint === null || after === before) return after;
  if (after.walkthrough === null) {
    return after.lessonCheckpoint === before.lessonCheckpoint && documentContentChanged(before, after)
      ? { ...after, lessonCheckpoint: null }
      : after;
  }
  if (after.dragging) return after;
  if (after.solutionMethod !== checkpoint.method || !sameRoute(after.solutionRoute, checkpoint.route)) return after;
  const start = checkpoint.document;
  if (after.taskKind !== start.taskKind || !sameTaskSlots(after.slots, start.slots)) return after;
  if (questionScene(questionSceneOf(after, after)) !== questionScene(questionSceneOf(after, start))) return after;
  const reveal = revealOf(after);
  return sameReveal(reveal, checkpoint.reveal) ? after : { ...after, lessonCheckpoint: { ...checkpoint, reveal } };
}

/**
 * A change of what the lesson holds, judged by identity so it costs nothing per action: the
 * scene (its title is a label, not content), the task and its data, the statement, the unit of
 * length, whether the figure was edited by hand. The set of class variants is not drawing.
 */
function documentContentChanged(one: AppState, two: AppState): boolean {
  const sceneChanged =
    one.scene !== two.scene &&
    (Object.keys(one.scene) as (keyof Scene)[]).some((key) => key !== 'title' && one.scene[key] !== two.scene[key]);
  return (
    sceneChanged ||
    one.taskKind !== two.taskKind ||
    one.solidMeasure !== two.solidMeasure ||
    one.slots !== two.slots ||
    one.statement !== two.statement ||
    one.scale !== two.scale ||
    one.figureEdited !== two.figureEdited
  );
}

/**
 * The rules of the reveal that hold after every action, whichever path produced it.
 *
 * Dozens of transitions clear `solved`, collapse the steps or hide the answer — an edit of
 * the question, a new solve, a method switch, an opened document. Each of them would
 * otherwise have to remember the transient states that only make sense on top:
 *
 *   · following the answer needs a solved task whose answer is shown, so it ends the
 *     moment either stops being true (D-024);
 *   · only the last revealed step can wait at its question, and only while the lesson
 *     asks for two presses, so nothing revealed or the option turned off means `'full'`;
 *   · a step's plane on the flat drawing belongs to a step on screen, so it goes with the
 *     revealed steps and the saved base comes back.
 */
export function withRevealInvariants(state: AppState): AppState {
  const followAnswer = state.followAnswer && state.solved && !state.hideAnswer;
  const revealedStage = state.revealed > 0 && state.presentation.stepReveal === 'question' ? state.revealedStage : 'full';
  const stepPlaneId = state.solved && state.revealed > 0 ? state.stepPlaneId : null;
  return followAnswer === state.followAnswer && revealedStage === state.revealedStage && stepPlaneId === state.stepPlaneId
    ? state
    : { ...state, followAnswer, revealedStage, stepPlaneId };
}

/**
 * Carry `AppState.pristineRevision` across one action.
 *
 * Every other rule of the reducer is about what an action does; this one is about which
 * revision it leaves behind, so it looks only at the two states and the action's type and
 * holds for every path through `reduce` at once. The first revision of a document is the
 * document as created, whichever way it came; a restored draft past it is pristine only
 * on the word of its local companion.
 */
export function withPristineRevision(before: AppState, after: AppState, action: Action): AppState {
  const pristineRevision =
    after.revision === 1
      ? 1
      : action.type === 'apply-document'
        ? action.pristineRevision === after.revision
          ? after.revision
          : null
        : after.documentId !== before.documentId
          ? null
          : after.revision === before.revision
            ? before.pristineRevision
            : PREPARATION_ACTIONS.has(action.type) && before.pristineRevision === before.revision
              ? after.revision
              : null;
  return after.pristineRevision === pristineRevision ? after : { ...after, pristineRevision };
}

const OWNS_THE_REVEAL = new Set<string>(Object.keys(walkthroughHandlers));

/**
 * The teacher's own walkthrough (D-104) and the reveal it carries.
 *
 * The teacher's steps do not depend on the question, so an edit of the question — a point dragged, a dimension
 * typed, an undo, a rebuilt figure — must leave what the class has been shown alone, however many reducer
 * paths clear `revealed` for the solver's sake. One guard here replaces a condition in each of them: whatever
 * is not a walkthrough action leaves the reveal as it stood, clamped to the steps there are now (an undo can
 * take a step from under it). A document replacement ends the walkthrough and with it the teacher's source.
 */
export function withTeacherWalkthrough(before: AppState, after: AppState, action: Action): AppState {
  if (after.walkthrough === null) {
    return after.walkthroughSource === 'solver'
      ? after
      : {
          ...after,
          walkthroughSource: 'solver',
          revealed: 0,
          revealedStage: 'full',
          activeStepId: null,
          stepPlaneId: null,
          hideAnswer: true,
        };
  }
  if (after.walkthroughSource !== 'teacher') return after;
  const continues =
    before.walkthroughSource === 'teacher' &&
    before.walkthrough !== null &&
    before.documentId === after.documentId &&
    !OWNS_THE_REVEAL.has(action.type);
  const from = continues ? before : after;
  const steps = after.scene.teacherSolution?.steps ?? [];
  const revealed = Math.min(from.revealed, steps.length);
  const activeStepId = steps.some((step) => step.id === from.activeStepId) ? from.activeStepId : null;
  const revealedStage = revealed > 0 ? from.revealedStage : 'full';
  const next = {
    solved: false,
    solutionStale: false,
    followAnswer: false,
    revealed,
    revealedStage,
    activeStepId,
    hideAnswer: from.hideAnswer,
  };
  const unchanged = (Object.keys(next) as (keyof typeof next)[]).every((key) => after[key] === next[key]);
  return unchanged ? after : { ...after, ...next };
}
