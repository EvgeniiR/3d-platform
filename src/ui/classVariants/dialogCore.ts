import { appLocale } from '../../i18n/locale';
import { argumentSelectionKey } from '../../solve/argumentSelection/codec';
/**
 * What the pieces of the «Варианты задачи» dialog share: the task it works on, the cache of what has been checked
 * for that task, the dialog state (`dialogState.ts`) and the choices in force.
 */

import { useCallback, useMemo, useReducer, useRef, type RefObject } from 'react';
import type { ClassVariantsSet } from '../../app/document';
import { classVariantsBasis, type ClassVariantsTask } from '../../tasks/classVariants';
import { createVariantCache, settingsOf, type ClassVariantsSettings, type VariantCache } from '../../tasks/classVariantsSet';
import { dialogReducer, initialDialogState, type DialogAction, type DialogState } from './dialogState';

/**
 * What makes the task a different task for the dialog: the question's basis, and the values of the lengths and the
 * quantity — the basis leaves the varied lengths out, but a search made for another original is another search.
 * A change of the document object that leaves all of this alone (a title saved, a revision acknowledged) is none.
 */
function taskKey(task: ClassVariantsTask): string {
  // Names outside the task fields still appear in the figure token and on the printed drawing.
  // They change presentation, not the stored mathematical basis or the generator's sequence.
  return `${classVariantsBasis(task)}|${JSON.stringify([
    task.scene.template?.params ?? null,
    task.scale,
    task.scene.points.map((point) => point.name),
    appLocale(),
    task.documentToken ?? null,
    task.argument ? argumentSelectionKey(task.argument) : null,
    task.preservation ? argumentSelectionKey(task.preservation.original) : null,
    task.legacyVariants ?? false,
  ])}`;
}

/**
 * The one place that holds the dialog's current values for code that runs after an await or a timer. Rendering gives
 * such code a closure over an older render; this is what is true now. `state` is advanced by `send` at the moment of
 * the dispatch (the reducer is pure, so React arrives at the same state at the next render); `stored` and `settings`
 * are the props as of the latest render.
 */
interface Latest {
  task: ClassVariantsTask;
  state: DialogState;
  stored: ClassVariantsSet | null;
  settings: ClassVariantsSettings;
}

export interface DialogCore {
  state: DialogState;
  /** Dispatches into the reducer and returns the state after it. */
  send: (action: DialogAction) => DialogState;
  latest: RefObject<Latest>;
  /** The task the dialog works on, held steady while it means the same (`taskKey`). */
  task: ClassVariantsTask;
  /**
   * Whether the task last changed only because the dialog's own first write gave the set its preservation policy.
   * That is not another question: what was under way, offered or said stays.
   */
  adopted: boolean;
  basis: string;
  cache: VariantCache;
  stored: ClassVariantsSet | null;
  /** The set's choices when there is a stored set, else the ones made before. */
  settings: ClassVariantsSettings;
}

export function useDialogCore(liveTask: ClassVariantsTask, stored: ClassVariantsSet | null): DialogCore {
  // The task is the board's, held steady while it means the same: a search restarts, and the checked variants are
  // forgotten, only when the task really changed — an undo on the board included.
  const locale = appLocale();
  const policy = stored?.preservation;
  const legacy = stored !== null && !policy;
  const effective = useMemo(
    () => ({ ...liveTask, preservation: policy, legacyVariants: legacy ? (true as const) : undefined }),
    [liveTask, policy, legacy],
  );
  const key = useMemo(() => taskKey(effective), [effective, locale]);
  const [state, dispatch] = useReducer(dialogReducer, stored, initialDialogState);
  const held = useRef({ key, task: effective, adopted: false, cache: createVariantCache() });
  if (held.current.key !== key) {
    // The first write of a set found by the search stores its policy, so the effective task gains `preservation`.
    const own =
      stored !== null &&
      state.expectedStored === stored &&
      held.current.task.preservation === undefined &&
      !held.current.task.legacyVariants &&
      taskKey({ ...effective, preservation: undefined, legacyVariants: undefined }) === held.current.key;
    // What was checked for the task it stored holds for the set: only another task forgets it.
    held.current = { key, task: effective, adopted: own, cache: own ? held.current.cache : createVariantCache() };
  }
  const task = held.current.task;
  const cache = held.current.cache;
  const basis = useMemo(() => classVariantsBasis(task), [task]);

  const settings = stored ? settingsOf(stored) : state.local;
  const latest = useRef<Latest>({ state, stored, settings, task });
  latest.current.task = task;
  latest.current.stored = stored;
  latest.current.settings = settings;
  const send = useCallback((action: DialogAction): DialogState => {
    latest.current.state = dialogReducer(latest.current.state, action);
    dispatch(action);
    return latest.current.state;
  }, []);

  return { state, send, latest, task, adopted: held.current.adopted, basis, cache, stored, settings };
}
