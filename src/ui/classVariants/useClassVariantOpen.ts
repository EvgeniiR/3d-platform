/** A card enters document replacement only after its exact current selected argument republishes. */
import { useEffect, useRef, useState } from 'react';
import { appLocale } from '../../i18n/locale';
import { classVariantsService } from '../../app/classVariantsService';
import type { DocumentState } from '../../app/document';
import { classVariantCheckText, classVariantsRefusalText } from '../../tasks/classVariants';
import { storedVariant, storedVariantKey, type SetEntry } from '../../tasks/classVariantsSet';
import type { DialogCore } from './dialogCore';

export function useClassVariantOpen(core: DialogCore, entries: SetEntry[] | null, onOpenDocument?: (document: DocumentState) => void) {
  const { task, latest } = core;
  const rows = useRef(entries);
  rows.current = entries;
  const controller = useRef<AbortController | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    controller.current?.abort();
    setOpening(false);
    setError(null);
  }, [task]);
  useEffect(() => {
    controller.current?.abort();
    setOpening(false);
  }, [entries]);
  const openVariant = (index: number) => {
    const entry = rows.current?.[index];
    if (!entry || !onOpenDocument || opening) return;
    const key = storedVariantKey(entry.variant),
      locale = appLocale();
    const abort = new AbortController();
    controller.current?.abort();
    controller.current = abort;
    setOpening(true);
    setError(null);
    const source = entry.variant.seriesArgument
      ? {
          ...task,
          legacyVariants: undefined,
          preservation: { profile: 'selected-argument-series-v1' as const, original: entry.variant.seriesArgument },
        }
      : task.preservation
        ? task
        : { ...task, argument: undefined, unsupportedSelection: undefined, legacyVariants: true as const };
    const current = () =>
      !abort.signal.aborted &&
      latest.current.task === task &&
      appLocale() === locale &&
      Boolean(rows.current?.[index] && storedVariantKey(rows.current[index].variant) === key);
    void classVariantsService
      .open(source, storedVariant(entry.variant, entry.source), abort.signal)
      .then((result) => {
        if (!current()) return;
        setOpening(false);
        if (result.ok) onOpenDocument(result.document);
        else
          setError(
            'code' in result
              ? classVariantCheckText(result.code, result.reason)
              : classVariantsRefusalText(result.reason === 'capacity' ? 'argument-capacity' : 'argument-invalid'),
          );
      })
      .catch(() => {
        if (!current()) return;
        setOpening(false);
        setError(classVariantsRefusalText('argument-invalid'));
      });
  };
  return { openVariant, opening, openError: error, canOpen: Boolean(onOpenDocument) };
}
