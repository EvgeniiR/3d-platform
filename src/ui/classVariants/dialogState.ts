import type { ClassVariantsPreservation } from '../../app/classVariantsTypes';
/**
 * The state machine behind the «Варианты задачи» dialog, as a pure reducer: what the opening search is doing, what
 * edit is under way, what the number-of-variants field has asked for, and what the dialog has said. The hooks that
 * run the engine (`useClassVariantSearch.ts`, `useClassVariantEdits.ts`) only dispatch into it; everything that
 * decides whether a late answer still counts lives here, so it is tested without React.
 *
 * Two kinds of late answers are rejected here:
 *  - a search runs under a `run` number; progress and results of a run that is no longer the live one (the task or
 *    the number changed, a stored set appeared, the dialog closed) change nothing;
 *  - the number field carries a `revision` that every keystroke raises; a debounced request made for an older
 *    revision is dropped, and a request is attempted once per revision.
 * The edits of a stored set (replace, fill, search again) are cancelled with an `AbortController` instead, because
 * the engine takes a signal; `operation` here only says which one is under way.
 */

import { VARIANTS_COUNT, type ClassVariantsSet } from '../../app/document';
import {
  MIN_VARIANTS,
  type ClassVariant,
  type ClassVariantsRefusal,
  type ClassVariantsResult,
  type ClassVariantsTask,
} from '../../tasks/classVariants';
import { DEFAULT_CLASS_VARIANTS_SETTINGS, settingsOf, type ClassVariantsSettings } from '../../tasks/classVariantsSet';

/** What the opening search (no stored set) has come to. */
export type Search =
  | { phase: 'running'; accepted: number; target: number }
  | {
      phase: 'done';
      variants: ClassVariant[];
      count: number;
      task: ClassVariantsTask;
      preservation?: ClassVariantsPreservation;
      limit?: ClassVariantsRefusal;
      argumentMisses?: number;
    }
  /** Fewer than the minimum were found (`too-few`): shown, so that the teacher can add their own. */
  | {
      phase: 'few';
      variants: ClassVariant[];
      count: number;
      task: ClassVariantsTask;
      preservation?: ClassVariantsPreservation;
      limit?: ClassVariantsRefusal;
      argumentMisses?: number;
    }
  | { phase: 'refused'; code: ClassVariantsRefusal }
  | { phase: 'error' };

/** The edit of a stored set that is under way; at most one at a time. */
type Operation = { kind: 'replace' | 'fill' | 'add' } | { kind: 'again'; accepted: number; target: number };

/**
 * The notice under the toolbar: what the last edit did, or why it did nothing. `jump` makes the first line a button
 * that goes to the card the notice is about (an own variant that was added with warnings).
 */
type Notice = { tone: 'info' | 'warning'; lines: string[]; jump?: string };

/** What «Undo the last change» goes back to: the set before the edit, and the set the edit made. */
interface LastEdit {
  previous: ClassVariantsSet | null;
  result: ClassVariantsSet | null;
}

/** The number-of-variants field: the text, and the request the teacher's typing has made of the dialog. */
interface CountField {
  text: string;
  /** Raised by every change of the text. */
  revision: number;
  /** A debounced request, valid for one revision. */
  request: { value: number; revision: number } | null;
  /** The revision whose request has been tried, so that rendering again cannot retry a refused one. */
  attempted: number | null;
}

export interface DialogState {
  /** The print choices before there is a stored set; once there is one, the set holds them. */
  local: ClassVariantsSettings;
  count: CountField;
  search: Search;
  /** The live search, or `null` when none is wanted. */
  run: number | null;
  /** Runs started so far. */
  runs: number;
  /** The teacher asked to take what the live search has found. */
  stopping: boolean;
  /** The task and number the last search finished for: it does not run again for them. */
  searched: { task: ClassVariantsTask; count: number } | null;
  operation: Operation | null;
  adding: boolean;
  notice: Notice | null;
  lastEdit: LastEdit | null;
  /** The card an own variant was added as: the dialog goes to it. */
  focusKey: string | null;
  /** Raised when the cache learned something about a stored set that is being checked. */
  recheck: number;
  /** The stored set the dialog last looked at, and the one it itself wrote and awaits to see come back. */
  seenStored: ClassVariantsSet | null;
  expectedStored: ClassVariantsSet | null | undefined;
}

export type DialogAction =
  | { type: 'local-settings'; patch: Partial<ClassVariantsSettings> }
  | { type: 'count-typed'; text: string }
  | { type: 'count-reset'; value: number }
  | { type: 'count-requested'; value: number; revision: number }
  | { type: 'count-attempted'; revision: number }
  | { type: 'search-started'; count: number }
  | { type: 'search-progress'; run: number; accepted: number; target: number }
  | { type: 'search-stop' }
  | { type: 'search-finished'; run: number; outcome: Search; task: ClassVariantsTask; count: number }
  | { type: 'search-dropped' }
  | { type: 'search-failed'; run: number; task: ClassVariantsTask; count: number }
  | { type: 'search-retry' }
  | { type: 'rechecked' }
  | { type: 'operation-started'; operation: Operation }
  | { type: 'operation-progress'; accepted: number; target: number }
  | { type: 'operation-ended' }
  | { type: 'notice'; notice: Notice | null }
  | { type: 'adding'; open: boolean }
  | { type: 'edited'; edit: LastEdit }
  | { type: 'undone' }
  | { type: 'focus'; key: string | null }
  | { type: 'store-expected'; set: ClassVariantsSet | null }
  | { type: 'stored-changed'; stored: ClassVariantsSet | null; settingsCount: number }
  | { type: 'task-changed' };

export function initialDialogState(stored: ClassVariantsSet | null): DialogState {
  const settings = stored ? settingsOf(stored) : DEFAULT_CLASS_VARIANTS_SETTINGS;
  return {
    local: DEFAULT_CLASS_VARIANTS_SETTINGS,
    count: { text: String(settings.count), revision: 0, request: null, attempted: null },
    search: { phase: 'running', accepted: 0, target: settings.count },
    run: null,
    runs: 0,
    stopping: false,
    searched: null,
    operation: null,
    adding: false,
    notice: null,
    lastEdit: null,
    focusKey: null,
    recheck: 0,
    seenStored: stored,
    expectedStored: undefined,
  };
}

/** A number of variants typed into the field, or `null` when it is not a whole number in range. */
export function parseCount(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return value >= VARIANTS_COUNT.min && value <= VARIANTS_COUNT.max ? value : null;
}

/**
 * What a finished search shows. `stopped`: the teacher asked to take the latest fully validated choice, so an abort
 * is an answer. Later choices may replace earlier entries when the strict selection bar is reached. An abort for
 * any other reason shows nothing (`null`).
 */
export function settleSearch(result: ClassVariantsResult, stopped: boolean, count: number, task: ClassVariantsTask): Search | null {
  const argumentMisses = Object.entries(result.stats.argument?.failures ?? {}).reduce(
    (sum, [reason, count]) => (reason === 'harder-arithmetic' ? sum : sum + count),
    0,
  );
  const fields = {
    count,
    task,
    ...(result.preservation ? { preservation: result.preservation } : {}),
    ...(argumentMisses ? { argumentMisses } : {}),
  };
  if (result.ok) return { phase: 'done', variants: result.variants, ...fields };
  if (result.code === 'aborted' && !stopped) return null;
  const variants = result.variants ?? [];
  if (result.code === 'aborted' || result.code === 'too-few' || (result.code.startsWith('argument-') && variants.length > 0))
    return {
      phase: variants.length >= MIN_VARIANTS ? 'done' : 'few',
      variants,
      ...fields,
      ...(result.code !== 'aborted' && result.code !== 'too-few' ? { limit: result.code } : {}),
    };
  return { phase: 'refused', code: result.code };
}

/** Whether `run` is the search the dialog still wants. */
export function isLiveRun(state: DialogState, run: number): boolean {
  return state.run === run;
}

/** Whether the opening search has already answered for this task and number, so that it must not run again. */
export function hasSearched(state: DialogState, task: ClassVariantsTask, count: number): boolean {
  return state.searched !== null && state.searched.task === task && state.searched.count === count;
}

/**
 * A change of the stored set that the dialog did not write itself (an undo on the board, a replaced document): it
 * cancels what is under way and what the field asked for, even if it restores the same count.
 */
export function isExternalStoredChange(state: DialogState, stored: ClassVariantsSet | null): boolean {
  return state.seenStored !== stored && state.expectedStored !== stored;
}

/**
 * Whether a write of `targetCount` should put the number into the field: the field must still hold the number
 * that was in force when the work began (`source`), unchanged since, and the write must change the number.
 */
export function adoptsCount(
  state: DialogState,
  targetCount: number,
  settingsCount: number,
  source: { revision: number; count: number },
): boolean {
  return targetCount !== settingsCount && source.revision === state.count.revision && parseCount(state.count.text) === source.count;
}

function typed(count: CountField, text: string): CountField {
  return { ...count, text, revision: count.revision + 1, request: null };
}

function resetCount(state: DialogState, value: number): DialogState {
  return { ...state, count: { ...typed(state.count, String(value)), attempted: null } };
}

export function dialogReducer(state: DialogState, action: DialogAction): DialogState {
  switch (action.type) {
    case 'local-settings':
      return { ...state, local: { ...state.local, ...action.patch } };
    case 'count-typed':
      return { ...state, count: typed(state.count, action.text) };
    case 'count-reset':
      return resetCount(state, action.value);
    case 'count-requested':
      return action.revision === state.count.revision
        ? { ...state, count: { ...state.count, request: { value: action.value, revision: action.revision } } }
        : state;
    case 'count-attempted':
      return { ...state, count: { ...state.count, attempted: action.revision } };

    case 'search-started': {
      const run = state.runs + 1;
      return { ...state, run, runs: run, stopping: false, search: { phase: 'running', accepted: 0, target: action.count } };
    }
    case 'search-progress':
      if (action.run !== state.run || state.search.phase !== 'running') return state;
      return { ...state, search: { phase: 'running', accepted: action.accepted, target: action.target } };
    case 'search-stop':
      return state.run === null ? state : { ...state, stopping: true };
    case 'search-finished':
      if (action.run !== state.run) return state;
      return { ...state, search: action.outcome, searched: { task: action.task, count: action.count } };
    case 'search-failed':
      return action.run === state.run
        ? { ...state, search: { phase: 'error' }, searched: { task: action.task, count: action.count } }
        : state;
    case 'search-retry':
      return { ...state, searched: null, recheck: state.recheck + 1 };
    case 'search-dropped':
      return state.run === null ? state : { ...state, run: null, stopping: false };
    case 'rechecked':
      return { ...state, recheck: state.recheck + 1 };

    case 'operation-started':
      return { ...state, operation: action.operation, notice: null };
    case 'operation-progress':
      if (state.operation?.kind !== 'again') return state;
      return { ...state, operation: { kind: 'again', accepted: action.accepted, target: action.target } };
    case 'operation-ended':
      return state.operation === null ? state : { ...state, operation: null };

    case 'notice':
      return { ...state, notice: action.notice };
    case 'adding':
      return state.adding === action.open ? state : { ...state, adding: action.open };
    case 'edited':
      return { ...state, lastEdit: action.edit };
    case 'undone':
      return { ...state, lastEdit: null, notice: null };
    case 'focus':
      return { ...state, focusKey: action.key };

    case 'store-expected':
      return { ...state, expectedStored: action.set };
    case 'stored-changed': {
      if (state.seenStored === action.stored) return state;
      const seen = { ...state, seenStored: action.stored };
      if (state.expectedStored === action.stored) return { ...seen, expectedStored: undefined };
      return { ...resetCount(seen, action.settingsCount), operation: null };
    }
    case 'task-changed':
      if (state.operation === null && !state.adding && state.notice === null && state.lastEdit === null) return state;
      return { ...state, operation: null, adding: false, notice: null, lastEdit: null };
  }
}
