/**
 * Where the variants on the dialog's list come from: the opening search while nothing is stored, or the check of the
 * stored set. The state it moves through is in `dialogState.ts`.
 */

import { useEffect, useMemo, useRef } from 'react';
import { generateClassVariants } from '../../tasks/classVariants';
import { checkMissing, paramsKey, storedSetStatus, type SetEntry } from '../../tasks/classVariantsSet';
import type { DialogCore } from './dialogCore';
import { hasSearched, isLiveRun, settleSearch } from './dialogState';

export function useClassVariantSearch(core: DialogCore) {
  const { state, send, latest, task, basis, cache, stored } = core;
  const { search } = state;
  const count = state.local.count;
  const searching = stored === null;
  const controller = useRef<AbortController | null>(null);

  // The search runs while nothing is stored. Having searched for this task and this count, it does not run again.
  useEffect(() => {
    if (!searching || hasSearched(latest.current.state, task, count)) return undefined;
    const abort = new AbortController();
    controller.current = abort;
    const { run } = send({ type: 'search-started', count });
    if (run === null) return undefined;
    void generateClassVariants(task, {
      count,
      signal: abort.signal,
      onProgress: (progress) => send({ type: 'search-progress', run, accepted: progress.accepted, target: progress.target }),
    }).then((result) => {
      if (!isLiveRun(latest.current.state, run)) return;
      const outcome = settleSearch(result, latest.current.state.stopping, count, task);
      if (!outcome) return;
      if (outcome.phase === 'done' || outcome.phase === 'few') {
        for (const variant of outcome.variants) cache.checked.set(paramsKey(variant.params), variant);
      }
      send({ type: 'search-finished', run, outcome, task, count });
    });
    return () => {
      send({ type: 'search-dropped' });
      abort.abort();
      controller.current = null;
    };
  }, [task, count, searching, cache]);

  /** «Stop and take what is found»: aborts the search and keeps the variants accepted so far. */
  const stopSearch = () => {
    send({ type: 'search-stop' });
    controller.current?.abort();
  };

  // A stored set is checked (cheaply: from what the cache knows), and what is missing is solved in turns.
  const status = useMemo(() => (stored ? storedSetStatus(stored, basis, cache) : null), [stored, basis, cache, state.recheck]);
  useEffect(() => {
    if (!status || status.kind !== 'checking') return undefined;
    const check = new AbortController();
    void checkMissing(task, status.missing, cache, check.signal).then(() => {
      if (!check.signal.aborted) send({ type: 'rechecked' });
    });
    return () => check.abort();
  }, [status, task, cache]);

  // The list of variants the dialog shows, whichever source it comes from.
  const entries = useMemo<SetEntry[] | null>(() => {
    if (stored) return status?.kind === 'ready' ? status.entries : null;
    // A search made for the task as it was is not a set for the task as it is, and one made for another number of
    // variants is not an answer to the number now in the field: for the render between a changed number and the
    // restart of the search the line over the variants would speak of the old search as if it were the new one.
    if ((search.phase === 'done' || search.phase === 'few') && search.task === task && search.count === count)
      return search.variants.map((variant) => ({ variant, source: 'generated' as const }));
    return null;
  }, [stored, status, search, task, count]);

  return { search, status, entries, stopSearch };
}
