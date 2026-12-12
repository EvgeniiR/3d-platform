/** Handlers that replace or label the document, and its projection to and from `DocumentState`. */
import { tr } from '../../i18n/messages';

import { defaultParams, getTemplate } from '../../model/templates';
import type { Scene } from '../../model/types';
import { findLibraryTask, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { storedStatement } from '../document';
import {
  DEFAULT_PRESENTATION,
  DOCUMENT_FORMAT,
  DOCUMENT_VERSION,
  type ClassVariantsSet,
  createDocumentId,
  type DocumentState,
} from '../document';
import { canonicalDocument } from '../persist';
import { PLAIN_SCALE, sameScale, type MeasureScale } from '../../math/dimension';
import { createSceneStatement } from '../../tasks/statement';
import type { DraftHistory } from '../history';
import { EMPTY_HISTORY } from '../history';
import { note } from './messages';
import { defaultModeFor, modeForView } from './modes';
import { hasProvisionalConstructionPoint } from './pending';
import { emptySlots } from './slots';
import { settledTransientState } from './transactions';
import { defaultMethodFor } from '../../solve/methodSupport';
import type { AppState, Handlers } from './types';

export type DocumentAction =
  | { type: 'set-scale'; scale: MeasureScale }
  /**
   * Stores, replaces or (with `null`) forgets the set of problem variants. An ordinary document edit: undoable,
   * saved and synchronised. `settings` marks a change of the print choices alone, which folds into one undo step
   * while the teacher clicks through them.
   */
  | { type: 'set-class-variants'; set: ClassVariantsSet | null; settings?: true }
  | { type: 'load-library-task'; task: LibraryTask }
  | { type: 'load-scene'; scene: Scene; title?: string }
  /**
   * `pristineRevision` is what the local companion of a restored draft knows about it (see
   * `restoredPristineRevision`); any other opening leaves it out.
   */
  | { type: 'apply-document'; document: DocumentState; history?: DraftHistory; pristineRevision?: number | null }
  /**
   * A completed save carries the original document identity and revision. Copies may
   * return a different identity, so the saved payload cannot identify the source.
   */
  | { type: 'apply-saved'; document: DocumentState; base: number; sourceDocumentId: string; sourceTitle?: string }
  | { type: 'set-scene-title'; title: string }
  | { type: 'set-message'; message: string | null; undo?: boolean; label?: string };

/** Lesson content can change independently of display preferences and solution disclosure. */
export function contentChanged(before: AppState, after: AppState): boolean {
  return (
    after.scene !== before.scene ||
    after.taskKind !== before.taskKind ||
    after.solidMeasure !== before.solidMeasure ||
    after.slots !== before.slots ||
    after.statement !== before.statement ||
    after.scale !== before.scale ||
    after.figureEdited !== before.figureEdited ||
    after.classVariants !== before.classVariants
  );
}

/**
 * A save acknowledges the current lesson; it does not reopen its stored projection.
 * The producer changes only identity, revision, provenance and title. In particular,
 * toDocumentState settles transient geometry, so adopting its scene would discard a
 * live endpoint or drag even when no durable revision has changed.
 * The source identity belongs to the save request; saved copies may have a new id.
 */
export function acknowledgeSavedDocument(
  state: AppState,
  document: DocumentState,
  base: number,
  sourceDocumentId: string,
  sourceTitle?: string,
): AppState {
  if (state.documentId !== sourceDocumentId) return state;
  const newer = state.revision !== base;
  if (newer && sourceTitle === undefined) {
    // Keep newer work distinct from both the acknowledged and current revisions.
    return { ...state, revision: Math.max(state.revision, document.revision) + 1 };
  }
  const titleChanged = state.scene.title !== document.scene.title && (!newer || state.scene.title === sourceTitle);
  const scene = titleChanged ? { ...state.scene, title: document.scene.title } : state.scene;
  let history = state.history;
  if (titleChanged && (state.dragging || hasProvisionalConstructionPoint(state))) {
    // The private transaction origin must keep the saved title on cancel or no-op end.
    // Ordinary Undo snapshots remain unchanged: they still describe the teacher's edits.
    const origin = history.past.at(-1);
    if (origin) {
      history = {
        ...history,
        past: [...history.past.slice(0, -1), { ...origin, scene: { ...origin.scene, title: document.scene.title } }],
      };
    }
  }
  return {
    ...state,
    documentId: document.documentId,
    revision: newer ? Math.max(state.revision, document.revision) + 1 : document.revision,
    provenance: document.provenance,
    libraryTaskId: document.provenance.libraryTaskId,
    scene,
    history,
  };
}

/**
 * The projection of the state into a document.
 *
 * What is written differs from what was typed only by converting expressions to a
 * language-independent notation: «2,5» in the field stays what the teacher sees, while «2.5» goes into the file.
 */
export function toDocumentState(state: AppState): DocumentState {
  const settled = settledTransientState(state);
  return canonicalDocument({
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    documentId: settled.documentId,
    revision: settled.revision,
    scene: settled.scene,
    taskKind: settled.taskKind,
    ...(settled.solidMeasure ? { solidMeasure: settled.solidMeasure } : {}),
    solutionMethod: settled.solutionMethod,
    ...(settled.solutionRoute ? { solutionRoute: settled.solutionRoute } : {}),
    ...(settled.classVariants ? { classVariants: settled.classVariants } : {}),
    ...(settled.solutionProgress ? { solutionProgress: settled.solutionProgress } : {}),
    slots: settled.slots,
    statement: storedStatement(settled.statement),
    scale: settled.scale,
    provenance: settled.provenance,
    figureEdited: settled.figureEdited,
    presentation: settled.presentation,
  });
}

/**
 * The document arrives already validated: `parseDocument` lets through neither a foreign
 * task field nor a reference to a nonexistent point. So there are no filters or silent
 * substitutions here — they would hide an error the user has already been told about.
 */
export function applyDocumentState(state: AppState, document: DocumentState): AppState {
  const kind = document.taskKind;
  const slots = { ...emptySlots(kind), ...document.slots };
  const next: AppState = {
    ...state,
    documentId: document.documentId,
    revision: document.revision,
    scene: document.scene,
    // No template means the empty template, never the previous document's one.
    templateId: document.scene.template?.id ?? 'empty',
    templateParams: document.scene.template?.params ?? {},
    templateError: null,
    taskKind: kind,
    solidMeasure: document.solidMeasure,
    solutionMethod: document.solutionMethod,
    methodDefaulted: false,
    solutionRoute: document.solutionRoute,
    classVariants: document.classVariants ?? null,
    solutionProgress: document.solutionProgress ?? null,
    slots,
    /**
     * An opened document does not switch on the choosing of task data.
     *
     * A page reload and «Новая задача» come here too, and the board met the teacher with a
     * mode they had not asked for: the banner over the drawing demanded a point be chosen, and a
     * click on the figure landed in the statement instead of selecting the object. Waiting for
     * data is the state of a task begun, and the user must be the one to begin it.
     */
    activeSlot: null,
    statement:
      document.statement.mode === 'generated'
        ? { mode: 'plain', text: '', edited: false, ...(document.statement.parts ? { parts: document.statement.parts } : {}) }
        : document.statement,
    scale: document.scale,
    provenance: document.provenance,
    libraryTaskId: document.provenance.libraryTaskId,
    solved: false,
    solutionStale: false,
    revealed: 0,
    revealedStage: 'full',
    activeStepId: null,
    hideAnswer: true,
    followAnswer: false,
    walkthrough: null,
    walkthroughSource: 'solver',
    lessonCheckpoint: null,
    stepPlaneId: null,
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    dragging: false,
    dragTransaction: null,
    refitToken: state.refitToken + 1,
    figureEdited: document.figureEdited,
    message: null,
    history: EMPTY_HISTORY,
    lastEdit: null,
    lastConstruction: null,
    created: null,
    // The prepared showing is immediately usable; saved solution disclosure waits for fresh validation.
    presentation: document.presentation ?? DEFAULT_PRESENTATION,
    // Adapt the current tool to the projected view. The application-level open action
    // selects that view's default tool explicitly in `apply-document`.
    mode: modeForView(state.mode, (document.presentation ?? DEFAULT_PRESENTATION).centerView),
    // Workspace-only, like `mode` above: an opened document never arrives with the previous
    // one's figure-focus choice.
    sketchFocus: 'sketch',
  };
  if (document.statement.mode !== 'generated') return next;
  const generator = document.statement.generator;
  if (generator.kind === 'scene') return { ...next, statement: createSceneStatement(next, kind, { commonGivens: generator.commonGivens }) };
  const task = findLibraryTask(generator.taskId);
  if (!task) throw new Error(tr('Источник автоматического условия не поддерживается.'));
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  return { ...next, statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator } };
}

export const documentHandlers: Handlers<DocumentAction> = {
  'apply-saved': (state, action) =>
    acknowledgeSavedDocument(state, action.document, action.base, action.sourceDocumentId, action.sourceTitle),

  // The quantity changes the record of the answer, not the task: the solution is recomputed
  // in place, and the revealed steps are carried over onto the new list by their stable ids.
  'set-scale': (state, action) => {
    return sameScale(action.scale, state.scale) ? state : { ...state, scale: action.scale };
  },

  'set-class-variants': (state, action) => {
    return JSON.stringify(action.set) === JSON.stringify(state.classVariants) ? state : { ...state, classVariants: action.set };
  },

  'load-library-task': (state, action) => {
    const loaded = loadLibraryTask(action.task);
    if (!loaded.ok) return { ...state, message: note(loaded.error) };
    const template = getTemplate(action.task.template.id);
    const slots = { ...emptySlots(action.task.kind), ...loaded.loaded.slots };
    return {
      ...state,
      documentId: createDocumentId(),
      revision: 1,
      scene: loaded.loaded.scene,
      templateId: action.task.template.id,
      templateParams: template ? { ...defaultParams(template), ...action.task.template.params } : { ...action.task.template.params },
      templateError: null,
      taskKind: action.task.kind,
      solidMeasure: undefined,
      solutionMethod: loaded.loaded.method,
      methodDefaulted: true,
      // A task of the book may pin the route its textbook argument takes.
      solutionRoute: loaded.loaded.route,
      classVariants: null,
      solutionProgress: null,
      slots,
      activeSlot: null,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: action.task.id } },
      scale: PLAIN_SCALE,
      provenance: { source: 'library', templateId: action.task.template.id, libraryTaskId: action.task.id },
      libraryTaskId: action.task.id,
      solved: false,
      solutionStale: false,
      revealed: 0,
      activeStepId: null,
      hideAnswer: true,
      mode: defaultModeFor(state.presentation.centerView),
      pendingSegmentStart: null,
      segmentFromContext: undefined,
      pendingSegmentPointIds: [],
      pendingSketchLineStart: null,
      pendingSketchLinePointIds: [],
      pendingSketchAnglePointIds: [],
      dragging: false,
      dragTransaction: null,
      refitToken: state.refitToken + 1,
      figureEdited: false,
      message: null,
      lastConstruction: null,
      created: null,
    };
  },

  'load-scene': (state, action) => {
    const scene = action.scene;
    const next: AppState = {
      ...state,
      documentId: createDocumentId(),
      revision: 1,
      scene,
      solidMeasure: undefined,
      solutionMethod: defaultMethodFor(state.taskKind),
      methodDefaulted: true,
      solutionRoute: undefined,
      classVariants: null,
      solutionProgress: null,
      slots: emptySlots(state.taskKind),
      activeSlot: null,
      // A scene without a template (a polyhedron given by coordinates) is the empty template's
      // figure; keeping the previous scene's template here named the wrong figure in the overview.
      templateId: scene.template?.id ?? 'empty',
      templateParams: scene.template?.params ?? {},
      templateError: null,
      solved: false,
      solutionStale: false,
      revealed: 0,
      activeStepId: null,
      hideAnswer: true,
      statement: { mode: 'plain', text: '', edited: false },
      provenance: { source: 'import', templateId: scene.template?.id ?? null, libraryTaskId: null },
      libraryTaskId: null,
      pendingSegmentStart: null,
      segmentFromContext: undefined,
      pendingSegmentPointIds: [],
      pendingSketchLineStart: null,
      pendingSketchLinePointIds: [],
      pendingSketchAnglePointIds: [],
      dragging: false,
      dragTransaction: null,
      refitToken: state.refitToken + 1,
      figureEdited: false,
      message: action.title ? note(action.title) : null,
      lastConstruction: null,
      created: null,
    };
    return { ...next, statement: createSceneStatement(next) };
  },

  'apply-document': (state, action) => {
    return {
      ...applyDocumentState(state, action.document),
      history: action.history ?? EMPTY_HISTORY,
      // An opened task is an opened page: the tool is no part of the document (neither of
      // it nor of `PresentationState`), so the default of whichever drawing the task opens
      // is taken. The previous tool belonged to what was on screen a minute ago, and the
      // new drawing may have no button for it at all.
      mode: defaultModeFor((action.document.presentation ?? DEFAULT_PRESENTATION).centerView),
    };
  },

  'set-scene-title': (state, action) => {
    return state.scene.title === action.title ? state : { ...state, scene: { ...state.scene, title: action.title } };
  },

  'set-message': (state, action) => {
    return {
      ...state,
      message: action.message === null ? null : { text: action.message, undo: action.undo, label: action.label },
    };
  },
};
