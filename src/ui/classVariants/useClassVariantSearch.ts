/** Worker-backed opening search and validation of a stored set. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { classVariantsService } from '../../app/classVariantsService';
import { storedVariantKey, storedSetStatus, type SetEntry } from '../../tasks/classVariantsSet';
import type { DialogCore } from './dialogCore';
import { hasSearched, isLiveRun, settleSearch } from './dialogState';

export function useClassVariantSearch(core: DialogCore) {
  const { state, send, latest, task, basis, cache, stored } = core;
  const { search } = state;
  const count = state.local.count;
  const searching = stored === null;
  const controller = useRef<AbortController | null>(null);
  const [checkError, setCheckError] = useState<typeof task | null>(null);
  useEffect(() => {
    if (!searching || hasSearched(latest.current.state, task, count)) return;
    const abort = new AbortController();
    controller.current = abort;
    const { run } = send({ type: 'search-started', count });
    if (run === null) return;
    const current = () =>
      latest.current.task === task &&
      latest.current.state.local.count === count &&
      latest.current.stored === null &&
      isLiveRun(latest.current.state, run);
    void classVariantsService
      .generate(task, {
        count,
        signal: abort.signal,
        onProgress: (progress) => {
          if (current() && !abort.signal.aborted)
            send({ type: 'search-progress', run, accepted: progress.accepted, target: progress.target });
        },
      })
      .then((result) => {
        if (!current()) return;
        const outcome = settleSearch(result, latest.current.state.stopping, count, task);
        if (!outcome) return;
        if (outcome.phase === 'done' || outcome.phase === 'few')
          for (const variant of outcome.variants) cache.checked.set(storedVariantKey(variant), variant);
        send({ type: 'search-finished', run, outcome, task, count });
      })
      .catch(() => {
        if (current() && !abort.signal.aborted) send({ type: 'search-failed', run, task, count });
      });
    return () => {
      send({ type: 'search-dropped' });
      abort.abort();
      controller.current = null;
    };
  }, [task, count, searching, cache, state.recheck]);
  const stopSearch = () => {
    send({ type: 'search-stop' });
    controller.current?.abort();
  };

  const status = useMemo(() => (stored ? storedSetStatus(stored, basis, cache) : null), [stored, basis, cache, state.recheck]);
  useEffect(() => {
    if (!status || status.kind !== 'checking') return;
    const abort = new AbortController();
    setCheckError(null);
    const missing = status.missing.filter(
      (stored) => !cache.checked.has(storedVariantKey(stored)) && !cache.failed.has(storedVariantKey(stored)),
    );
    void classVariantsService
      .validate(task, missing, {
        signal: abort.signal,
        onChecked: (index, checked) => {
          if (abort.signal.aborted || latest.current.task !== task || latest.current.stored !== stored) return;
          const key = storedVariantKey(missing[index]);
          if (checked.ok) cache.checked.set(key, checked.variant);
          else cache.failed.add(key);
        },
      })
      .then(() => {
        if (!abort.signal.aborted && latest.current.task === task && latest.current.stored === stored) send({ type: 'rechecked' });
      })
      .catch(() => {
        if (!abort.signal.aborted && latest.current.task === task && latest.current.stored === stored) setCheckError(task);
      });
    return () => abort.abort();
  }, [status, task, cache]);
  const retryWorker = () => {
    if (search.phase === 'error') send({ type: 'search-retry' });
    else if (checkError === task) {
      setCheckError(null);
      send({ type: 'rechecked' });
    }
  };
  const entries = useMemo<SetEntry[] | null>(() => {
    if (stored) return status?.kind === 'ready' ? status.entries : null;
    if ((search.phase === 'done' || search.phase === 'few') && search.task === task && search.count === count)
      return search.variants.map((variant) => ({ variant, source: 'generated' as const }));
    return null;
  }, [stored, status, search, task, count]);
  return { search, status, entries, stopSearch, retryWorker, workerError: search.phase === 'error' || checkError === task };
}
