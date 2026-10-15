/**
 * Everything the «Варианты задачи» dialog shows and does, as one model: the sources of the list (the search or the
 * stored set), the edits, and the values derived for the screen. `ClassVariantsModal.tsx` only draws it.
 */

import { useMemo } from 'react';
import type { ClassVariantsSet } from '../../app/document';
import {
  checkTeacherVariant,
  classVariantsEligibility,
  classVariantsLengths,
  type ClassVariantsTask,
  type TeacherVariantWarning,
} from '../../tasks/classVariants';
import { cardPlan, paramsKey, shortfall, warningKey } from '../../tasks/classVariantsSet';
import { hasLabel, scaleLabelPlain } from '../../math/dimension';
import { useDialogCore } from './dialogCore';
import { useClassVariantEdits } from './useClassVariantEdits';
import { useClassVariantSearch } from './useClassVariantSearch';

export function useClassVariantDialog(
  liveTask: ClassVariantsTask,
  stored: ClassVariantsSet | null,
  onStore: (set: ClassVariantsSet | null, options?: { settings?: true }) => void,
) {
  const core = useDialogCore(liveTask, stored);
  const { state, send, task, cache, settings } = core;
  const { search, status, entries, stopSearch } = useClassVariantSearch(core);
  const edits = useClassVariantEdits(core, entries, onStore);

  const lengths = useMemo(() => classVariantsLengths(task), [task]);
  const unit = hasLabel(task.scale) ? scaleLabelPlain(task.scale, 1) : '';
  const manualNumbers = useMemo(() => {
    const eligibility = classVariantsEligibility(task);
    return eligibility.ok && eligibility.manualNumbers;
  }, [task]);

  const searchProgress = !stored && search.phase === 'running' ? search : null;
  /** The progress of the search the dialog is waiting for, whichever kind it is. */
  const progress = edits.again ?? searchProgress;
  const viewSet = entries ? edits.current() : null;
  const plan = useMemo(() => (viewSet ? cardPlan(viewSet) : []), [viewSet]);

  // The warnings of the teacher's own variants, derived from their numbers: worked out once for the numbers and the
  // other answers of the set, kept for the life of the dialog.
  const warningsByCard = useMemo(() => {
    const byCard = new Map<string, TeacherVariantWarning[]>();
    for (const entry of entries ?? []) {
      if (entry.source !== 'teacher') continue;
      const key = paramsKey(entry.variant.params);
      const others = (entries ?? []).filter((other) => other !== entry);
      const signature = warningKey(
        key,
        others.map((other) => paramsKey(other.variant.params)),
      );
      let warnings = cache.warnings.get(signature);
      if (!warnings) {
        const checked = checkTeacherVariant(
          task,
          entry.variant.params,
          others.map((other) => other.variant.params),
          others.map((other) => other.variant),
        );
        warnings = checked.ok ? checked.warnings : [];
        cache.warnings.set(signature, warnings);
      }
      byCard.set(key, warnings);
    }
    return byCard;
  }, [entries, task, cache]);

  return {
    task,
    settings,
    countText: state.count.text,
    notice: state.notice,
    adding: state.adding,
    focusKey: state.focusKey,
    search,
    status,
    entries,
    found: entries?.length ?? 0,
    viewSet,
    gap: viewSet ? shortfall(viewSet) : 0,
    plan,
    pages: Math.ceil(plan.length / settings.perPage),
    stale: stored !== null && status?.kind === 'stale',
    progress,
    lengths,
    unit,
    manualNumbers,
    warningsByCard,
    stopSearch,
    setAdding: (open: boolean) => send({ type: 'adding', open }),
    clearFocus: () => send({ type: 'focus', key: null }),
    ...edits,
  };
}

export type ClassVariantDialog = ReturnType<typeof useClassVariantDialog>;
