import type { SolidMeasureOptions } from '../solve/solidMeasureOptions';
import type { MeasureScale } from '../math/dimension';
import { getTemplate } from '../model/templates';
import type { Scene } from '../model/types';
import type { SlotValue, TaskKind } from '../solve/types';
import type { ClassVariantsSet, StatementState, StoredStatementState } from './document';
import type { Action } from './store/actions';
import type { AppState } from './store/types';

/** One undoable mathematical state. Presentation-only state never enters undo. */
export interface DraftSnapshot {
  scene: Scene;
  taskKind: TaskKind;
  solidMeasure?: SolidMeasureOptions;
  slots: Record<string, SlotValue>;
  statement: StatementState;
  scale: MeasureScale;
  figureEdited: boolean;
  /**
   * The stored set of problem variants as it stood (`null`: none). Absent in a history record written before the
   * field existed, which undo reads as «leave the set as it is».
   */
  classVariants?: ClassVariantsSet | null;
}

export interface DraftHistory {
  past: DraftSnapshot[];
  future: DraftSnapshot[];
}

/** Local-only companion to the current draft; it is never embedded in a document. */
export interface DraftHistoryRecord {
  version: 1;
  documentId: string;
  revision: number;
  history: {
    past: (Omit<DraftSnapshot, 'statement'> & { statement: StoredStatementState })[];
    future: (Omit<DraftSnapshot, 'statement'> & { statement: StoredStatementState })[];
  };
  /**
   * Only presentation had changed since the document was created, as of `revision`
   * (`AppState.pristineRevision`). Absent in records written before it existed, which is
   * read as «unknown» and so as work.
   */
  pristine?: boolean;
}

export const DRAFT_HISTORY_LIMIT = 30;

/** How many milliseconds apart successive edits of one field still count as a single edit. */
export const COALESCE_MS = 600;

export const EMPTY_HISTORY: DraftHistory = { past: [], future: [] };

/** The lesson's document as one value: what undo remembers and what the walkthrough's checkpoint compares. */
export function draftSnapshot(state: AppState): DraftSnapshot {
  return {
    scene: state.scene,
    taskKind: state.taskKind,
    ...(state.solidMeasure ? { solidMeasure: state.solidMeasure } : {}),
    slots: state.slots,
    statement: state.statement,
    scale: state.scale,
    figureEdited: state.figureEdited,
    classVariants: state.classVariants,
  };
}

export function remember(history: DraftHistory, entry: DraftSnapshot): DraftHistory {
  return { past: appendBounded(history.past, entry), future: [] };
}

/** Append to either history stack without trusting its incoming size. */
export function appendBounded(entries: readonly DraftSnapshot[], entry: DraftSnapshot): DraftSnapshot[] {
  return [...entries, entry].slice(-DRAFT_HISTORY_LIMIT);
}

/** A provisional construction keeps redo alive until it is actually completed. */
export function rememberTransient(history: DraftHistory, entry: DraftSnapshot): DraftHistory {
  return { past: [...history.past, entry], future: history.future };
}

/** Commit a formerly private history origin only after its gesture/construction succeeds. */
export function finishTransientHistory(history: DraftHistory): DraftHistory {
  const past = history.past.length > DRAFT_HISTORY_LIMIT ? history.past.slice(history.past.length - DRAFT_HISTORY_LIMIT) : history.past;
  return { past, future: [] };
}

/** Actions after which the past loses its meaning: this is not an edit but another task. */
export const RESET_HISTORY = new Set<Action['type']>(['apply-document', 'load-library-task', 'load-scene', 'reset-figure']);

/** The edit key: successive changes of one field fold into a single undo step. */
export function editKey(action: Action, state: AppState): string | null {
  switch (action.type) {
    case 'set-point-coord':
      return `coord:${action.id}:${action.axis}`;
    case 'set-point-param':
      return `param:${action.id}:${action.key}`;
    // A size is typed character by character while the figure is rebuilt on each — it should
    // undo in one press, like editing a coordinate.
    case 'set-template-param':
      return getTemplate(state.templateId)?.params.find((parameter) => parameter.key === action.key)?.kind === 'choice'
        ? null
        : `template:${action.key}`;
    case 'rename-point':
      return `name:${action.id}`;
    case 'rename-plane':
      return `plane-name:${action.id}`;
    case 'set-scene-title':
      return 'title';
    case 'set-class-variants':
      return action.settings ? 'class-variants-settings' : null;
    case 'set-plain-statement':
      return 'statement:plain';
    case 'set-scene-statement':
      return 'statement:scene';
    case 'set-statement-parts':
      return action.typingPart === undefined ? null : `statement:part:${action.typingPart}`;
    case 'rename-sketch-point':
      return `sketch-name:${action.id}`;
    case 'edit-sketch-label':
      return `sketch-label-text:${action.id}`;
    case 'relabel-sketch-blob':
      return `sketch-blob-label:${action.id}`;
    case 'caption-sketch-line':
      return `sketch-line-caption:${action.id}`;
    case 'relabel-sketch-angle':
      return `sketch-angle-label:${action.id}`;
    case 'set-sketch-label-offset':
      return action.axis === 'both' ? null : `sketch-label-offset:${action.kind}:${action.id}:${action.axis}:${action.editKey ?? 'legacy'}`;
    case 'set-sketch-circle-geometry':
      return action.editKey === undefined ? null : `sketch-circle-geometry:${action.id}:${action.editKey}`;
    case 'set-sketch-blob-geometry':
      return action.editKey === undefined ? null : `sketch-blob-geometry:${action.id}:${action.editKey}`;
    case 'set-section-shift':
      return action.gesture === undefined ? null : `section-shift:${action.id}:${action.gesture}`;
    case 'teacher-step-text':
      return `teacher:${action.id}:${action.field}${action.gesture === undefined ? '' : `:${action.gesture}`}`;
    case 'teacher-step-line':
      return `teacher:${action.id}:line${action.index}${action.gesture === undefined ? '' : `:${action.gesture}`}`;
    case 'teacher-answer':
      return `teacher:answer:${action.field}${action.gesture === undefined ? '' : `:${action.gesture}`}`;
    case 'nudge-sketch-objects':
      return (
        `sketch-nudge:${action.refs
          .map((ref) => `${ref.kind}:${ref.id}`)
          .sort()
          .join(',')}` + `:${Math.sign(action.dx)},${Math.sign(action.dy)}`
      );
    default:
      return null;
  }
}

/**
 * Edits whose key names one explicit gesture: coalesced for the whole of it, however long
 * the teacher holds the slider or pauses between arrow presses. The time window is for
 * typing, where nothing marks where one edit ends; a gesture marks it itself, and a key it
 * wrote can never be written by the next one.
 */
export function wholeGesture(action: Action): boolean {
  switch (action.type) {
    case 'set-section-shift':
    case 'teacher-step-text':
    case 'teacher-step-line':
    case 'teacher-answer':
      return action.gesture !== undefined;
    default:
      return false;
  }
}
