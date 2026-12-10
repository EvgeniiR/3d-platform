/** The reducer: every action goes through the transaction rules and the history before the invariants run over the result. */
import { questionScene } from '../questionScene';
import type { Action } from './actions';
import { baseReducer } from './base';
import { followsConstruction, withFitRequest } from './framing';
import { acknowledgeSavedDocument } from './document';
import {
  COALESCE_MS,
  EMPTY_HISTORY,
  RESET_HISTORY,
  draftSnapshot,
  editKey,
  finishTransientHistory,
  remember,
  rememberTransient,
  wholeGesture,
} from '../history';
import {
  withCaptureRefusal,
  withLastingNotice,
  withLessonCheckpoint,
  withPristineRevision,
  withReservedNames,
  withRevealInvariants,
  withStaleCause,
  withTeacherWalkthrough,
} from './invariants';
import { cancelPendingConstructions, hasPendingConstruction, hasProvisionalConstructionPoint } from './pending';
import { PREPARATION_ACTIONS, preparationChanged } from './presentation';
import { followsAnswer, keepingReveal, questionEdited, questionSceneOf, sameDocumentScene } from './question';
import {
  cancelDragTransaction,
  cancelPendingConstructionTransaction,
  continuesPendingConstruction,
  dragFinishMatches,
  dragMoveMatches,
  dragPhase,
  editStatementBelowProvisionalLine,
  editsStatementReference,
  statementEditReferencesAnyPoint,
  transactionForDragStart,
} from './transactions';
import type { AppState } from './types';
import { returnToWalkthroughStart, travel, undoFigureEdits } from './undo';
import { withSolutionProgress } from './progress';

export function reducer(state: AppState, action: Action): AppState {
  const next = settled(state, action);
  return followsConstruction(action) ? withFitRequest(state, next) : next;
}

function settled(state: AppState, action: Action): AppState {
  return withReservedNames(state, () =>
    withPristineRevision(
      state,
      withSolutionProgress(
        state,
        withLastingNotice(
          state,
          withStaleCause(
            state,
            withLessonCheckpoint(
              state,
              withRevealInvariants(withTeacherWalkthrough(state, withCaptureRefusal(state, reduce(state, action), action), action)),
            ),
          ),
        ),
        action,
      ),
      action,
    ),
  );
}

function reduce(state: AppState, action: Action): AppState {
  // Acknowledgments own no gesture or history entry; do not settle or reject them through
  // the ordinary editing guards below.
  if (action.type === 'apply-saved')
    return acknowledgeSavedDocument(state, action.document, action.base, action.sourceDocumentId, action.sourceTitle);

  if (action.type === 'undo' || action.type === 'redo' || action.type === 'undo-figure-edits') {
    // History never resumes an explicit remaining-question capture, including gesture cancellation.
    if (state.activeSlot !== null) state = { ...state, activeSlot: null };
    // A provisional point has its origin in the private transient history slot. Consume
    // that slot without creating a redo entry: otherwise Redo could resurrect the
    // invisible, orphaned endpoint after the construction was cancelled. A pending
    // construction made only from existing content has no such private document change;
    // finish it and continue with the ordinary Undo/Redo in the same command.
    if (hasProvisionalConstructionPoint(state)) return cancelPendingConstructionTransaction(state);
    const settled = hasPendingConstruction(state) ? cancelPendingConstructions(state) : state;
    if (settled.dragging) return cancelDragTransaction(settled);
    return action.type === 'undo-figure-edits' ? undoFigureEdits(settled) : travel(settled, action.type);
  }

  // Like undo, the return is one command that settles whatever is half done and is one step of
  // the history; it is handled before the guards below that would refuse or cancel around it.
  if (action.type === 'return-to-walkthrough-start') return returnToWalkthroughStart(state);

  if (hasProvisionalConstructionPoint(state) && editsStatementReference(action) && state.pendingSketchAnglePointIds.length === 0) {
    // The statement survives cancellation, whereas this endpoint deliberately does not.
    // Reject the dependency at the reducer boundary even if a stale picker exposes it.
    if (statementEditReferencesAnyPoint(action, state.pendingSegmentPointIds)) return state;
    return editStatementBelowProvisionalLine(state, action, reducer);
  }

  // A provisional endpoint owns the private top history slot. Settle that transaction
  // before *any* unrelated action can append a task/slot edit above it, evict it at the
  // history cap, or preserve an orphan in a later Undo/Redo snapshot. The requested
  // action is then applied normally to the clean origin state.
  if (hasPendingConstruction(state) && !continuesPendingConstruction(state, action)) {
    state = cancelPendingConstructionTransaction(state);
  }

  const phase = dragPhase(action.type);
  // A pointer drag owns the document until end/cancel. Keyboard shortcuts or a stale UI
  // action cannot create a second history origin inside that transaction. Carrying reveal
  // progress over to a recomputed solution is not an edit: while the teacher follows the
  // answer, the solution is recomputed on every snapped step of the drag.
  if (
    state.dragging &&
    phase === null &&
    action.type !== 'set-message' &&
    action.type !== 'sync-step-progress' &&
    action.type !== 'sync-solution-labels' &&
    action.type !== 'set-solution-progress'
  ) {
    return state;
  }
  // A drag is one undo step for the whole movement: the snapshot is pushed by its start,
  // the intermediate frames do not touch the history.
  if (phase === 'start') {
    if (state.dragging) return state;
    const dragTransaction = transactionForDragStart(state, action);
    if (!dragTransaction) return state;
    return {
      ...baseReducer(state, action),
      dragTransaction,
      history: rememberTransient(state.history, draftSnapshot(state)),
      lastEdit: null,
    };
  }
  if (phase === 'move') {
    return state.dragging && state.dragTransaction && dragMoveMatches(state.scene.sketch, state.dragTransaction, action)
      ? baseReducer(state, action)
      : state;
  }
  // The gesture was interrupted: the point returns to where it was picked up and no undo step
  // remains — the document is byte-for-byte what it was before the press.
  if (phase === 'cancel') {
    return state.dragTransaction && dragFinishMatches(state.dragTransaction, action) ? cancelDragTransaction(state) : state;
  }
  if (phase === 'end') {
    if (!state.dragging || !state.dragTransaction || !dragFinishMatches(state.dragTransaction, action)) return state;
    const next = baseReducer(state, action);
    const last = next.history.past[next.history.past.length - 1];
    // Dragged and put back in place: the scene is the same, nothing to undo.
    if (last && sameDocumentScene(last.scene, next.scene)) {
      return {
        ...next,
        scene: last.scene,
        history: { ...next.history, past: next.history.past.slice(0, -1) },
      };
    }
    if (!last) return next;
    // Classify the result by the actual mathematical projection, not by the action name:
    // a mixed action may change sketch presentation and exact geometry together. A drag
    // never changes what a point is attached to, so answer following survives it.
    if (questionScene(questionSceneOf(state, last)) === questionScene(questionSceneOf(state, next))) {
      return { ...next, revision: state.revision + 1, history: finishTransientHistory(next.history) };
    }
    return followsAnswer(state, { ...state, scene: last.scene }, next)
      ? keepingReveal({ ...next, revision: state.revision + 1, history: finishTransientHistory(next.history) }, state)
      : {
          ...next,
          revision: state.revision + 1,
          history: finishTransientHistory(next.history),
          solved: false,
          solutionStale: state.solved || state.solutionStale,
          revealed: 0,
          activeStepId: null,
        };
  }

  const next = baseReducer(state, action);
  const hadProvisional = hasProvisionalConstructionPoint(state);
  const hasProvisional = hasProvisionalConstructionPoint(next);
  // The first auto-created endpoint is provisional workspace state. Keep its origin in a
  // private history slot, without a revision, solution invalidation or clearing redo.
  if (!hadProvisional && hasProvisional && next.scene !== state.scene) {
    return {
      ...next,
      revision: state.revision,
      solved: state.solved,
      solutionStale: state.solutionStale,
      revealed: state.revealed,
      activeStepId: state.activeStepId,
      history: rememberTransient(state.history, draftSnapshot(state)),
      lastEdit: null,
    };
  }
  if (hadProvisional && !hasProvisional) {
    const origin = state.history.past[state.history.past.length - 1];
    if (origin && sameDocumentScene(origin.scene, next.scene)) {
      const cancelled = {
        ...next,
        scene: origin.scene,
        figureEdited: origin.figureEdited,
        history: { ...state.history, past: state.history.past.slice(0, -1) },
        lastEdit: null,
      };
      return preparationChanged(state, next) ? { ...cancelled, revision: state.revision + 1 } : { ...cancelled, revision: state.revision };
    }
    if (origin) {
      const invalidates = questionScene(questionSceneOf(state, origin)) !== questionScene(questionSceneOf(state, next));
      return invalidates
        ? {
            ...next,
            revision: state.revision + 1,
            history: finishTransientHistory(state.history),
            lastEdit: null,
            solved: false,
            solutionStale: state.solved || state.solutionStale,
            revealed: 0,
            activeStepId: null,
          }
        : {
            ...next,
            revision: state.revision + 1,
            history: finishTransientHistory(state.history),
            lastEdit: null,
          };
    }
  }
  if (RESET_HISTORY.has(action.type)) {
    // Another task is not the one the walkthrough began with: it ends, and its start is forgotten.
    const replaced =
      next.walkthrough === null && next.lessonCheckpoint === null ? next : { ...next, walkthrough: null, lessonCheckpoint: null };
    // Replacing a document resets its history unless an explicit companion was restored.
    if (action.type === 'apply-document' && action.history) return replaced;
    return replaced.scene === state.scene ? replaced : { ...replaced, history: EMPTY_HISTORY, lastEdit: null };
  }

  // Showing preparation is saved together with the task, so it changes the revision — otherwise
  // autosave would not notice it. But toggling the «grid» is not the same as solving the
  // task differently: it deserves no undo step and does not spoil the solution.
  if (PREPARATION_ACTIONS.has(action.type)) {
    if (next === state) return state;
    return preparationChanged(state, next) ? { ...next, revision: state.revision + 1 } : next;
  }

  if (action.type === 'set-solution-progress') {
    return next.solutionProgress === state.solutionProgress ? next : { ...next, revision: state.revision + 1 };
  }

  const documentChanged =
    next.scene !== state.scene ||
    next.taskKind !== state.taskKind ||
    next.solidMeasure !== state.solidMeasure ||
    next.slots !== state.slots ||
    next.statement !== state.statement ||
    next.scale !== state.scale ||
    next.figureEdited !== state.figureEdited ||
    next.classVariants !== state.classVariants;
  const revised = documentChanged ? { ...next, revision: state.revision + 1 } : next;
  if (!documentChanged) return revised;

  // The quantity is not included: it changes the record of the answer, not the task itself,
  // and the solution is recomputed synchronously, never going stale. Visibility too: taking
  // a construction off the drawing before the walkthrough at the board does not mean solving the
  // task differently, and losing the finished solution at exactly that moment would be the
  // worst answer to «hide». The sketch is the third such exception: it illustrates the statement and does not solve it.
  const invalidatesSolution =
    questionEdited(state, next) ||
    next.taskKind !== state.taskKind ||
    next.slots !== state.slots ||
    next.solidMeasure !== state.solidMeasure;
  // Answer following keeps the answer through a change of values alone;
  // the solution is recomputed from them where it is drawn (D-024).
  const consistent = !invalidatesSolution
    ? revised
    : followsAnswer(state, state, next)
      ? keepingReveal(revised, state)
      : {
          ...revised,
          solved: false,
          solutionStale: state.solved || state.solutionStale,
          revealed: 0,
          activeStepId: null,
        };

  const key = editKey(action, state);
  const now = Date.now();
  if (key !== null && state.lastEdit?.key === key && (wholeGesture(action) || now - state.lastEdit.time < COALESCE_MS)) {
    // A gesture that came back to where it started leaves nothing to undo, and an Undo
    // that seems to do nothing reads as a broken button. So the step it opened is closed.
    const origin = state.history.past[state.history.past.length - 1];
    if (wholeGesture(action) && origin && sameDocumentScene(origin.scene, consistent.scene)) {
      return { ...consistent, history: { ...state.history, past: state.history.past.slice(0, -1) }, lastEdit: null };
    }
    return { ...consistent, lastEdit: { key, time: now } };
  }
  return {
    ...consistent,
    history: remember(state.history, draftSnapshot(state)),
    lastEdit: key === null ? null : { key, time: now },
  };
}
