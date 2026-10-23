import { useEffect, useMemo, useState } from 'react';
import { classVariantsService } from '../../app/classVariantsService';
import type { TeacherVariantWarning } from '../../tasks/classVariants';
import { paramsKey, warningKey, type SetEntry } from '../../tasks/classVariantsSet';
import type { DialogCore } from './dialogCore';

/** Warnings use the original teacher checker, outside React rendering. */
export function useClassVariantWarnings(core: DialogCore, entries: SetEntry[] | null) {
  const { task, cache, latest } = core;
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<typeof entries>(null);
  const signatures = useMemo(
    () =>
      (entries ?? []).map((entry, index) =>
        warningKey(
          paramsKey(entry.variant.params),
          (entries ?? []).filter((_, at) => at !== index).map((other) => paramsKey(other.variant.params)),
        ),
      ),
    [entries],
  );
  const missing = useMemo(
    () => (entries ?? []).flatMap((entry, index) => (entry.source === 'teacher' && !cache.warnings.has(signatures[index]) ? [index] : [])),
    [entries, signatures, cache, revision],
  );
  useEffect(() => {
    if (!entries || !missing.length) return;
    const abort = new AbortController();
    setError(null);
    void classVariantsService
      .warnings(task, entries, missing, abort.signal)
      .then((result) => {
        if (abort.signal.aborted || latest.current.task !== task) return;
        for (const { index, warnings } of result) cache.warnings.set(signatures[index], warnings);
        setRevision((value) => value + 1);
      })
      .catch(() => {
        if (!abort.signal.aborted && latest.current.task === task) setError(entries);
      });
    return () => abort.abort();
  }, [task, entries, missing, signatures, cache, revision]);
  const warningsByCard = useMemo(() => {
    const map = new Map<string, TeacherVariantWarning[]>();
    for (const [index, entry] of (entries ?? []).entries())
      if (entry.source === 'teacher') map.set(paramsKey(entry.variant.params), cache.warnings.get(signatures[index]) ?? []);
    return map;
  }, [entries, signatures, cache, revision]);
  return {
    warningsByCard,
    warningsPending: missing.length > 0,
    warningsError: entries !== null && error === entries,
    retryWarnings: () => {
      setError(null);
      setRevision((value) => value + 1);
    },
  };
}
