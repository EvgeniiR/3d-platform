import { useClassVariantOpen } from './useClassVariantOpen';
/**
 * Everything the «Варианты задачи» dialog shows and does, as one model: the sources of the list (the search or the
 * stored set), the edits, and the values derived for the screen. `ClassVariantsModal.tsx` only draws it.
 */

import { useMemo } from 'react';
import type { DocumentState, ClassVariantsSet } from '../../app/document';
import { classVariantsEligibility, classVariantsLengths, type ClassVariantsTask } from '../../tasks/classVariants';
import { cardPlan, shortfall } from '../../tasks/classVariantsSet';
import { hasLabel, scaleLabelPlain } from '../../math/dimension';
import { useDialogCore } from './dialogCore';
import { useClassVariantEdits } from './useClassVariantEdits';
import { useClassVariantSearch } from './useClassVariantSearch';
import { useClassVariantWarnings } from './useClassVariantWarnings';

export function useClassVariantDialog(
  liveTask: ClassVariantsTask,
  stored: ClassVariantsSet | null,
  onStore: (set: ClassVariantsSet | null, options?: { settings?: true }) => void | { payloadBytes: number; cloudFits: boolean },
  onOpenDocument?: (document: DocumentState) => void,
) {
  const core = useDialogCore(liveTask, stored);
  const { state, send, task, settings } = core;
  const { search, status, entries, stopSearch, workerError, retryWorker } = useClassVariantSearch(core);
  const edits = useClassVariantEdits(core, entries, onStore);
  const open = useClassVariantOpen(core, entries, onOpenDocument);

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

  const { warningsByCard, warningsPending, warningsError, retryWarnings } = useClassVariantWarnings(core, entries);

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
    warningsPending,
    workerError: workerError || warningsError,
    retryWorker: () => {
      retryWorker();
      if (warningsError) retryWarnings();
    },
    stopSearch,
    clearFocus: () => send({ type: 'focus', key: null }),
    ...edits,
    ...open,
    busy: edits.busy ?? (open.opening ? ('open' as const) : null),
    printable: edits.printable && !warningsPending && !warningsError,
    printNow: () => {
      if (!warningsPending && !warningsError) edits.printNow();
    },
  };
}

export type ClassVariantDialog = ReturnType<typeof useClassVariantDialog>;
