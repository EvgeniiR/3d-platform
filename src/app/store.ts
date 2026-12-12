/**
 * The state of the board and every action over it.
 *
 * This file is the public surface; the work lives in `store/`: the state and action types, one
 * module of handlers per area (figure, objects, tools, sections, sketch, task, walkthrough,
 * presentation, document, solution progress), and the layers around them (transactions, invariants, undo) that
 * `reducer` composes. Importers keep using this path.
 */
export type { Action } from './store/actions';
export type { AppState, InteractionMode, PolyhedronTaskKind, RepeatableConstructionKind, SketchDragTarget } from './store/types';
export type { CenterView } from './document';
export { draftSnapshot } from './history';
export { createInitialState } from './store/initial';
export { describeLoss, isLossless, rebuildLoss } from './store/rebuild';
export { reducer } from './store/reducer';
export { settledTransientState } from './store/transactions';
export { SHIFTED_SECTION_TASK, shiftedSectionReason } from './store/sections';
export { applyDocumentState, contentChanged, toDocumentState } from './store/document';
export {
  canRedo,
  canUndo,
  emptyDraftHistoryRecord,
  restoreDraftHistory,
  restoredPristineRevision,
  toDraftHistoryRecord,
} from './store/undo';
