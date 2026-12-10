/** Undo and redo, the walkthrough's return to its start, and the local history record beside the draft. */
import { sameSolidMeasure } from '../../solve/solidMeasureOptions';
import { tr } from '../../i18n/messages';

import { questionScene } from '../questionScene';
import { sameLessonDocument } from '../lessonChanges';
import { storedStatement } from '../document';
import type { DocumentState } from '../document';
import { validateDocumentState } from '../persist';
import { DRAFT_HISTORY_LIMIT, type DraftHistory, type DraftHistoryRecord, type DraftSnapshot } from '../history';
import { applyDocumentState } from './document';
import { EMPTY_HISTORY, appendBounded, draftSnapshot, remember } from '../history';
import { createInitialState } from './initial';
import { sameRoute } from './invariants';
import { undoableAs } from './messages';
import { followsAnswer, questionSceneOf, sameTaskSlots } from './question';
import { settledTransientState } from './transactions';
import type { AppState, RevealCheckpoint } from './types';

export type HistoryAction =
  /** One undoable step back to the drawing the walkthrough began with. */
  | { type: 'return-to-walkthrough-start' }
  | { type: 'undo' }
  /** «Вернуть как было» under a broken figure: every consecutive coordinate edit of vertices, taken back together. */
  | { type: 'undo-figure-edits' }
  | { type: 'redo' };

/**
 * “Return the drawing to the start of the walkthrough”: one ordinary undo step.
 *
 * It restores what the lesson is made of — the scene (the title stays what it is now), the
 * task and its data, the statement, the unit of length, whether the figure was edited by
 * hand — and not the set of class variants or the preparation (the view, the switches, the
 * size, the method: the walkthrough does not revert a method the teacher changed). The reveal
 * comes back with it when the method and route still match; otherwise the solution is shown
 * from its first step with the answer hidden. Whatever was half done is settled first, as an undo does.
 */
export function returnToWalkthroughStart(source: AppState): AppState {
  const checkpoint = source.lessonCheckpoint;
  if (checkpoint === null) return source;
  const state = settledTransientState(source);
  const start = checkpoint.document;
  if (sameLessonDocument(start, draftSnapshot(state)))
    return state.templateError === null
      ? state
      : {
          ...state,
          templateId: state.scene.template?.id ?? 'empty',
          templateParams: state.scene.template?.params ?? {},
          templateError: null,
        };
  const matches = state.solutionMethod === checkpoint.method && sameRoute(state.solutionRoute, checkpoint.route);
  const reveal: RevealCheckpoint = matches
    ? checkpoint.reveal
    : { solved: true, solutionStale: false, revealed: 0, revealedStage: 'full', activeStepId: null, hideAnswer: true };
  const scene = start.scene.title === state.scene.title ? start.scene : { ...start.scene, title: state.scene.title };
  return {
    ...state,
    revision: state.revision + 1,
    scene,
    templateId: scene.template?.id ?? 'empty',
    templateParams: scene.template?.params ?? {},
    templateError: null,
    taskKind: start.taskKind,
    solidMeasure: start.solidMeasure,
    slots: start.slots,
    activeSlot: null,
    statement: start.statement,
    scale: start.scale,
    figureEdited: start.figureEdited,
    history: remember(state.history, draftSnapshot(state)),
    lastEdit: null,
    ...reveal,
    followAnswer: false,
    stepPlaneId: null,
    message: { ...undoableAs(tr('Возвращено'), tr('Чертёж возвращён к началу разбора.')), lasting: true },
  };
}

/**
 * Whether two scenes differ only in where the figure's own vertices stand.
 *
 * A vertex given by coordinates is the one thing a teacher edits in the table or drags; the
 * snapshot compares names, constructions, sections, task and authored statement in full.
 * Generated statements compare by generator because their prose follows the geometry.
 */
function onlyVertexCoordinatesDiffer(earlier: DraftSnapshot, later: DraftSnapshot): boolean {
  const flattened = (snapshot: DraftSnapshot): string =>
    JSON.stringify([
      {
        ...snapshot.scene,
        points: snapshot.scene.points.map((point) =>
          point.role === 'vertex' && point.def.kind === 'coords' ? { ...point, def: { kind: 'coords' } } : point,
        ),
      },
      snapshot.taskKind,
      snapshot.solidMeasure,
      snapshot.slots,
      snapshot.statement.mode === 'scene' && snapshot.statement.generator?.kind === 'scene'
        ? storedStatement(snapshot.statement)
        : snapshot.statement,
      snapshot.scale,
    ]);
  return earlier.scene.points.length === later.scene.points.length && flattened(earlier) === flattened(later);
}

/**
 * Takes back the whole editing session of the figure's vertices, not the last number typed.
 *
 * «Вернуть как было» under a figure that has broken is a promise about the figure: coordinates
 * are typed one at a time, so one undo step brought back the last of three numbers and left
 * the cube a non-cube. The session is the run of steps, ending at the present, that moved
 * vertices and did nothing else (`onlyVertexCoordinatesDiffer`); the figure returns to the
 * state before the first of them. The steps are put back together, so a redo is one press.
 * Where the latest step was not a vertex edit — the figure was broken some other way — the
 * button still does what it did: one step back.
 */
export function undoFigureEdits(state: AppState): AppState {
  let steps = 0;
  let later = draftSnapshot(state);
  for (let index = state.history.past.length - 1; index >= 0; index -= 1) {
    const earlier = state.history.past[index];
    if (!onlyVertexCoordinatesDiffer(earlier, later)) break;
    steps += 1;
    later = earlier;
  }
  let result = travel(state, 'undo');
  for (let taken = 1; taken < steps; taken += 1) result = travel(result, 'undo');
  if (steps <= 1) return result;
  return { ...result, history: { past: result.history.past, future: appendBounded(state.history.future, draftSnapshot(state)) } };
}

export function travel(state: AppState, direction: 'undo' | 'redo'): AppState {
  const from = direction === 'undo' ? state.history.past : state.history.future;
  if (from.length === 0) return state;

  const entry = from[from.length - 1];
  const rest = from.slice(0, -1);
  const current = draftSnapshot(state);
  const history: DraftHistory =
    direction === 'undo'
      ? {
          past: rest.slice(-DRAFT_HISTORY_LIMIT),
          future: appendBounded(state.history.future, current),
        }
      : {
          past: appendBounded(state.history.past, current),
          future: rest.slice(-DRAFT_HISTORY_LIMIT),
        };

  // The solution belongs to the figure, the task and the data. If an undo step does not touch
  // them — which is what switching the unit of length looks like — it is honest to keep showing the solution.
  // Visibility flags change the prepared drawing, not the mathematical question. They
  // are ordinary undoable document edits, so an undo/redo that only changes `hidden`
  // must preserve an already computed solution just like the original hide/show action.
  // The sketch is the same story: it is illustration, not the question,
  // so an undo/redo that only changes `scene.sketch` must not touch a computed solution.
  // An undo or redo while following an answer that only moves values back or forth is a
  // change of values like any other, and the answer follows it too (D-024).
  const keepsAnswer =
    ((entry.scene === state.scene || questionScene(questionSceneOf(state, entry)) === questionScene(questionSceneOf(state, state))) &&
      entry.taskKind === state.taskKind &&
      sameSolidMeasure(entry.solidMeasure, state.solidMeasure) &&
      sameTaskSlots(entry.slots, state.slots)) ||
    followsAnswer(state, state, entry);

  return {
    ...state,
    revision: state.revision + 1,
    scene: entry.scene,
    // The figure editor's template and size fields follow the scene they describe, as they do for an
    // opened document (`applyDocumentState`): after taking back a replacement of the figure the
    // chooser must not keep naming the figure that has just left, nor a refused size typed over it.
    templateId: entry.scene.template?.id ?? 'empty',
    templateParams: entry.scene.template?.params ?? {},
    templateError: null,
    taskKind: entry.taskKind,
    solidMeasure: entry.solidMeasure,
    slots: entry.slots,
    // History restores authored data, never a question-capture session (D-042).
    activeSlot: null,
    statement: entry.statement,
    scale: entry.scale,
    figureEdited: entry.figureEdited,
    // A history written before the field existed (`undefined`) has no opinion on it: the set stays.
    classVariants: entry.classVariants === undefined ? state.classVariants : entry.classVariants,
    history,
    lastEdit: null,
    dragging: false,
    dragTransaction: null,
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    solved: keepsAnswer ? state.solved : false,
    solutionStale: keepsAnswer ? state.solutionStale : state.solved || state.solutionStale,
    revealed: keepsAnswer ? state.revealed : 0,
    activeStepId: keepsAnswer ? state.activeStepId : null,
    message: null,
  };
}

export function canUndo(state: AppState): boolean {
  return state.history.past.length > 0;
}

export function canRedo(state: AppState): boolean {
  return state.history.future.length > 0;
}

/** Serialize the bounded undo stack beside the local draft, never inside it. */
export function toDraftHistoryRecord(state: AppState): DraftHistoryRecord {
  const settled = settledTransientState(state);
  return {
    version: 1,
    documentId: settled.documentId,
    revision: settled.revision,
    history: {
      past: settled.history.past.map((entry) => ({ ...entry, statement: storedStatement(entry.statement) })),
      future: settled.history.future.map((entry) => ({ ...entry, statement: storedStatement(entry.statement) })),
    },
    pristine: settled.pristineRevision === settled.revision,
  };
}

export function emptyDraftHistoryRecord(document: DocumentState): DraftHistoryRecord {
  return {
    version: 1,
    documentId: document.documentId,
    revision: document.revision,
    history: EMPTY_HISTORY,
  };
}

/**
 * Validate local history against the already validated current document.
 * A stale or damaged companion is disposable; the document itself still opens.
 */
export function restoreDraftHistory(document: DocumentState, raw: DraftHistoryRecord | null): DraftHistory {
  if (
    !raw ||
    raw.version !== 1 ||
    raw.documentId !== document.documentId ||
    raw.revision !== document.revision ||
    !raw.history ||
    !Array.isArray(raw.history.past) ||
    !Array.isArray(raw.history.future)
  )
    return EMPTY_HISTORY;

  const validate = (entry: DraftHistoryRecord['history']['past'][number]): DraftSnapshot | null => {
    if (!entry || typeof entry !== 'object' || typeof entry.figureEdited !== 'boolean') return null;
    const checked = validateDocumentState({
      ...document,
      scene: entry.scene,
      taskKind: entry.taskKind,
      solidMeasure: entry.solidMeasure,
      slots: entry.slots,
      statement: entry.statement,
      scale: entry.scale,
      figureEdited: entry.figureEdited,
      classVariants: entry.classVariants,
    });
    return checked
      ? {
          scene: checked.scene,
          taskKind: checked.taskKind,
          ...(checked.solidMeasure ? { solidMeasure: checked.solidMeasure } : {}),
          slots: checked.slots,
          statement: applyDocumentState(createInitialState(), checked).statement,
          scale: checked.scale,
          figureEdited: checked.figureEdited,
          // A set that does not read is no set (the document parser dropped it); `undefined` is a record that predates the field.
          classVariants: entry.classVariants === undefined ? undefined : (checked.classVariants ?? null),
        }
      : null;
  };

  const past = raw.history.past.slice(-DRAFT_HISTORY_LIMIT).map(validate);
  const future = raw.history.future.slice(-DRAFT_HISTORY_LIMIT).map(validate);
  if (past.some((entry) => entry === null) || future.some((entry) => entry === null)) return EMPTY_HISTORY;
  return { past: past as DraftSnapshot[], future: future as DraftSnapshot[] };
}

/**
 * What the local companion knows about a restored draft: its revision when the record was
 * written for exactly this revision of this document and says only presentation had changed
 * by then, otherwise `null`. The draft and its companion are written side by side but not
 * in one transaction, so a record for another revision is no evidence at all.
 */
export function restoredPristineRevision(document: DocumentState, raw: DraftHistoryRecord | null): number | null {
  return raw?.version === 1 && raw.documentId === document.documentId && raw.revision === document.revision && raw.pristine === true
    ? document.revision
    : null;
}
