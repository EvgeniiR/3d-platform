/** The pointer drag and the unfinished construction as transactions: which actions belong to one, how it is cancelled, and how it is kept out of the document. */
import { findPoint } from '../../model/sceneObjects';
import type { Sketch } from '../../model/types';
import type { StatementReference } from '../document';
import type { Action } from './actions';
import { draftSnapshot, rememberTransient } from '../history';
import { cancelPendingConstructions, hasPendingConstruction, hasProvisionalConstructionPoint, keepsPendingConstruction } from './pending';
import { sameDocumentScene } from './question';
import { canonicalSketchDragTarget, liveSketchDragTarget } from './sketch';
import type { AppState, DragTransaction } from './types';

/**
 * Which of the four drag-lifecycle actions this is, scene or sketch alike.
 *
 * Both drag families end up here for the same reason: begin snapshots history once, the
 * per-frame moves never touch it, cancel rewinds to that snapshot, and end turns it into
 * an ordinary revision only if the gesture actually changed anything. One phase table
 * keeps that rule single-sourced instead of duplicated per family.
 */
export function dragPhase(type: Action['type']): 'start' | 'move' | 'end' | 'cancel' | null {
  switch (type) {
    case 'drag-start':
    case 'sketch-drag-start':
      return 'start';
    case 'drag-move':
    case 'sketch-drag-move':
    case 'sketch-circle-transform-move':
    case 'sketch-blob-reshape-move':
      return 'move';
    case 'drag-end':
    case 'sketch-drag-end':
      return 'end';
    case 'drag-cancel':
    case 'sketch-drag-cancel':
      return 'cancel';
    default:
      return null;
  }
}

export function transactionForDragStart(state: AppState, action: Action): DragTransaction | null {
  if (action.type === 'drag-start') {
    return findPoint(state.scene, action.id) ? { kind: 'exact', id: action.id } : null;
  }
  if (action.type === 'sketch-drag-start' && liveSketchDragTarget(state.scene.sketch, action.target)) {
    return { kind: 'sketch', target: action.target };
  }
  return null;
}

export function dragMoveMatches(sketch: Sketch, transaction: DragTransaction, action: Action): boolean {
  if (transaction.kind === 'exact') {
    return action.type === 'drag-move' && action.id === transaction.id;
  }
  switch (action.type) {
    case 'sketch-drag-move':
      if (!liveSketchDragTarget(sketch, action.target)) return false;
      return canonicalSketchDragTarget(action.target) === canonicalSketchDragTarget(transaction.target);
    case 'sketch-circle-transform-move':
      return transaction.target.kind === 'circle' && transaction.target.id === action.id;
    case 'sketch-blob-reshape-move':
      return transaction.target.kind === 'blob' && transaction.target.id === action.id;
    default:
      return false;
  }
}

export function dragFinishMatches(transaction: DragTransaction, action: Action): boolean {
  return transaction.kind === 'exact'
    ? action.type === 'drag-end' || action.type === 'drag-cancel'
    : action.type === 'sketch-drag-end' || action.type === 'sketch-drag-cancel';
}

export function cancelDragTransaction(state: AppState): AppState {
  if (!state.dragging) return state;
  const last = state.history.past[state.history.past.length - 1];
  if (!last) return { ...state, dragging: false, dragTransaction: null, lastEdit: null };
  return {
    ...state,
    scene: last.scene,
    figureEdited: last.figureEdited,
    dragging: false,
    dragTransaction: null,
    history: { ...state.history, past: state.history.past.slice(0, -1) },
    lastEdit: null,
  };
}

export function cancelPendingConstructionTransaction(state: AppState): AppState {
  if (!hasPendingConstruction(state)) return state;
  const provisional = hasProvisionalConstructionPoint(state);
  const cancelled = cancelPendingConstructions(state);
  if (!provisional) return cancelled;
  const origin = state.history.past[state.history.past.length - 1];
  if (!origin || !sameDocumentScene(origin.scene, cancelled.scene)) return cancelled;
  return {
    ...cancelled,
    scene: origin.scene,
    figureEdited: origin.figureEdited,
    history: { ...state.history, past: state.history.past.slice(0, -1) },
    lastEdit: state.lastEdit,
  };
}

/**
 * Actions that answer "how does the next point land" — or nothing at all — and touch neither
 * the scene nor the history.
 *
 * The guard below exists to protect one thing: the private top history slot owned by a
 * provisional endpoint, which any unrelated *document* edit would bury. These actions make
 * no such edit, so settling the construction for them buys nothing and costs the teacher
 * their work — turning «Привязка к сетке» on halfway through a polyline used to delete its
 * first endpoint and drop the whole chain, which is the opposite of what a switch standing
 * over the drawing promises. A background progress publication changes no geometry or history.
 * The status timer has always been on this list for the same
 * reason: the four-second message clear must not erase a first endpoint while the teacher is
 * still choosing the second one.
 *
 * `set-sketch-draw-kind` belongs here too: choosing «Луч» in the middle of a polyline is a
 * choice about the *next* edge, and `continueSketchLine` reads the kind when it adds one.
 */
const TRANSACTION_NEUTRAL: readonly Action['type'][] = [
  'set-message',
  'set-face-snap',
  'set-sketch-anchor-snap',
  'set-sketch-grid-snap',
  'set-sketch-draw-kind',
  // Label reports, progress publication and a card fold touch neither geometry nor history.
  'sync-solution-labels',
  'set-solution-progress',
  'set-walkthrough-view',
];

function transactionNeutral(action: Action): boolean {
  return TRANSACTION_NEUTRAL.includes(action.type);
}

/**
 * Whether this action is another step of every unfinished construction currently owned
 * by the workspace. Invalid mixed pending state deliberately matches nothing: it is
 * safer to cancel both partial gestures than let one borrow the other's history origin.
 */
export function continuesPendingConstruction(state: AppState, action: Action): boolean {
  // Transaction-neutral actions never settle a construction: see `TRANSACTION_NEUTRAL`.
  if (transactionNeutral(action)) return true;
  // Going into «Обзор» and coming back is no act upon a construction: see `keepsPendingConstruction`.
  if (action.type === 'set-mode' && keepsPendingConstruction(state, action)) return true;
  const statementEdit = editsStatementReference(action);
  let pending = false;
  if (state.pendingSegmentStart !== null) {
    pending = true;
    if (
      !statementEdit &&
      ![
        'pick-point',
        'pick-segment',
        'pick-face',
        'pick-body-surface',
        'pick-circle',
        'pick-axis',
        'pick-grid',
        'pick-plane',
        'finish-segment-at',
        'cancel-segment',
      ].includes(action.type)
    )
      return false;
  }
  if (state.pendingSketchLineStart !== null) {
    pending = true;
    if (!statementEdit && !['sketch-draw-point', 'sketch-draw-at', 'cancel-sketch-line'].includes(action.type)) return false;
  }
  if (state.pendingSketchAnglePointIds.length > 0) {
    pending = true;
    if (!['sketch-angle-pick', 'cancel-sketch-angle'].includes(action.type)) return false;
  }
  return pending;
}

/**
 * A durable projection never owns a pointer gesture or an unfinished auto-created
 * endpoint. Restoring the private origin also removes its uncommitted history slot, so
 * document and companion history always describe the same settled revision.
 */
export function settledTransientState(state: AppState): AppState {
  const withoutDrag = state.dragging ? cancelDragTransaction(state) : state;
  return hasPendingConstruction(withoutDrag) ? cancelPendingConstructionTransaction(withoutDrag) : withoutDrag;
}

export function editsStatementReference(action: Action): boolean {
  return action.type === 'set-scene-statement' || action.type === 'replace-statement-reference' || action.type === 'set-statement-parts';
}

/** A private exact endpoint cannot become a durable statement dependency before its line exists. */
export function statementEditReferencesAnyPoint(action: Action, blockedIds: readonly string[]): boolean {
  if (blockedIds.length === 0) return false;
  const blocked = new Set(blockedIds);
  if (action.type === 'set-statement-parts') {
    return (action.parts ?? []).some(
      (part) => part.kind === 'proof' && part.operands.some((points) => points.some((id) => blocked.has(id))),
    );
  }
  const references: StatementReference[] =
    action.type === 'set-scene-statement'
      ? action.nodes.flatMap((node) => (node.kind === 'reference' ? [node.reference] : []))
      : action.type === 'replace-statement-reference'
        ? [action.reference]
        : [];
  return references.some((reference) => {
    switch (reference.kind) {
      case 'point':
        return blocked.has(reference.pointId);
      case 'line':
        return blocked.has(reference.a) || blocked.has(reference.b);
      case 'face':
        return reference.refs.some((id) => blocked.has(id));
      default:
        return false;
    }
  });
}

/**
 * Commit a statement-reference edit underneath a provisional line transaction.
 *
 * The auto-created first endpoint owns the private top history entry. Appending an
 * ordinary statement edit above that entry would make both cancellation and completion
 * mistake the statement snapshot for the line's origin. Detach the private entry, run
 * the edit against the settled document, then resume the exact same transient scene on
 * a fresh origin containing the edited statement. The two edits consequently remain
 * independent: cancelling the line keeps the reference, while completing it makes the
 * line the next Undo step.
 */
export function editStatementBelowProvisionalLine(
  state: AppState,
  action: Action,
  reduceAction: (state: AppState, action: Action) => AppState,
): AppState {
  const origin = state.history.past[state.history.past.length - 1];
  if (!origin) {
    // Unreachable for reducer-produced state. Prefer a settled construction over
    // manufacturing an orphan if damaged external state is ever passed directly.
    return reduceAction(cancelPendingConstructions(state), action);
  }

  const settled: AppState = {
    ...cancelPendingConstructions(state),
    scene: origin.scene,
    figureEdited: origin.figureEdited,
    history: { ...state.history, past: state.history.past.slice(0, -1) },
    // The transient line is rebased after every contenteditable input event. Keep the
    // public edit session across that private rebase so typing a statement remains one
    // Undo step instead of consuming one history entry per character.
    lastEdit: state.lastEdit,
  };
  const edited = reduceAction(settled, action);
  if (edited === settled) return state;

  return {
    ...edited,
    scene: state.scene,
    figureEdited: state.figureEdited,
    pendingSegmentStart: state.pendingSegmentStart,
    pendingSegmentPointIds: state.pendingSegmentPointIds,
    segmentFromContext: state.segmentFromContext,
    mode: state.mode,
    pendingSketchLineStart: state.pendingSketchLineStart,
    pendingSketchLinePointIds: state.pendingSketchLinePointIds,
    pendingSketchAnglePointIds: state.pendingSketchAnglePointIds,
    message: state.message,
    history: rememberTransient(edited.history, draftSnapshot(edited)),
  };
}
