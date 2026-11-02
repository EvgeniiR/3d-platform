/**
 * What the teacher does to the list of variants, and the number-of-variants field that drives it: every edit is an
 * ordinary write of the set to the document (`onStore`), and the ones that need the engine (replace a variant, fill
 * up to a raised number, search again for a changed task) run under an `AbortController`. The state they move
 * through is in `dialogState.ts`.
 */

import { useEffect, useRef } from 'react';
import { CLASS_VARIANTS_LIMITS, type ClassVariantsSet } from '../../app/document';
import { classVariantsService } from '../../app/classVariantsService';
import { tr } from '../../i18n/messages';
import { classVariantCheckText, classVariantsRefusalText, MIN_VARIANTS } from '../../tasks/classVariants';
import {
  cardPlan,
  excludedParams,
  hasRoom,
  newSet,
  paramsKey,
  storedVariant,
  storedVariantKey,
  warningKey,
  withCount,
  withOwnVariant,
  withReplacedVariant,
  withSettings,
  withoutVariant,
  type ClassVariantsSettings,
  type SetEntry,
} from '../../tasks/classVariantsSet';
import type { DialogCore } from './dialogCore';
import { adoptsCount, isExternalStoredChange, parseCount } from './dialogState';

/** The search restarts this long after the last keystroke in the number-of-variants field. */
const RESTART_DELAY_MS = 400;

export function useClassVariantEdits(
  core: DialogCore,
  entries: SetEntry[] | null,
  onStore: (set: ClassVariantsSet | null, options?: { settings?: true }) => void | { payloadBytes: number; cloudFits: boolean },
) {
  const { state, send, latest, task, adopted, cache, stored, settings } = core;
  const { count: field, operation: running } = state;
  const busy = running && running.kind !== 'again' ? running.kind : null;
  const again = running?.kind === 'again' ? running : null;
  const controller = useRef<AbortController | null>(null);

  // Writes to the document go through `store`: it remembers the set it wrote, so that the dialog can tell its own
  // write coming back from an undo on the board.
  const store = (
    set: ClassVariantsSet | null,
    options?: { settings?: true },
    source = { revision: latest.current.state.count.revision, count: latest.current.settings.count },
  ) => {
    const target = set?.count ?? state.local.count;
    if (adoptsCount(latest.current.state, target, latest.current.settings.count, source)) send({ type: 'count-reset', value: target });
    send({ type: 'store-expected', set });
    const capacity = onStore(set, options);
    if (capacity && !capacity.cloudFits)
      send({
        type: 'notice',
        notice: {
          tone: 'warning',
          lines: [
            tr('Набор сохранён локально, но документ превышает облачный предел. Уменьшите число вариантов перед отправкой в облако.'),
          ],
        },
      });
  };
  /** The revision of the number field and the count in force when an edit begins: the edit's answer may still set the number only if both still hold. */
  const countSource = () => ({ revision: latest.current.state.count.revision, count: latest.current.settings.count });

  const applySettings = (patch: Partial<ClassVariantsSettings>) => {
    if (stored) store(withSettings(stored, patch), { settings: true });
    else send({ type: 'local-settings', patch });
  };
  const changeCount = (text: string) => send({ type: 'count-typed', text });

  // Debounce the teacher's request, independently of the count committed by earlier work.
  const parsedCount = parseCount(field.text);
  const countError = parsedCount === null;
  useEffect(() => {
    const parsed = parseCount(field.text);
    if (parsed === null) return undefined;
    const revision = latest.current.state.count.revision;
    const timer = setTimeout(() => send({ type: 'count-requested', value: parsed, revision }), RESTART_DELAY_MS);
    return () => clearTimeout(timer);
  }, [field.text]);

  // Own commits may finish an older request. Undo or an external set replacement cancels pending intent and work,
  // even if it restores the same numeric count.
  useEffect(() => {
    if (isExternalStoredChange(latest.current.state, stored)) controller.current?.abort();
    send({ type: 'stored-changed', stored, settingsCount: settings.count });
  }, [stored]);

  // What was under way, offered or said belongs to the task it was done for.
  useEffect(() => {
    if (adopted) return;
    controller.current?.abort();
    send({ type: 'task-changed' });
  }, [task]);
  useEffect(() => () => controller.current?.abort(), []);

  // A request is consumed only once it can start. A refusal keeps its revision attempted, so rendering again cannot
  // start an endless retry; editing the number creates a new one.
  useEffect(() => {
    const { count: now } = latest.current.state;
    const request = now.request;
    if (
      !request ||
      request.revision !== now.revision ||
      request.value === settings.count ||
      running ||
      (stored && !entries) ||
      now.attempted === request.revision
    )
      return;
    send({ type: 'count-attempted', revision: request.revision });
    applyCount(request.value);
  }, [field.request, settings.count, running, stored, entries]);

  /** The set as it stands, to be edited: the stored one, or the one the search found. `null` while there is nothing to edit. */
  const current = (): ClassVariantsSet | null =>
    stored ??
    (entries
      ? newSet(
          task,
          state.local,
          entries,
          state.search.phase === 'done' || state.search.phase === 'few' ? state.search.preservation : undefined,
        )
      : null);

  /** Writes an edit to the document, and remembers what it replaced for «Undo the last change». */
  const commit = (next: ClassVariantsSet, source?: { revision: number; count: number }) => {
    const { count: _count, ...printSettings } = latest.current.settings;
    next = withSettings(next, printSettings);
    send({ type: 'edited', edit: { previous: latest.current.stored, result: next } });
    store(next, undefined, source);
  };

  /** Whether the document still holds the set an edit began from (or one equal to it), so that the answer may be written. */
  const sameOperationSource = (source: ClassVariantsSet | null): boolean => {
    const now = latest.current.stored;
    return (
      now === source ||
      (now !== null &&
        source !== null &&
        now.basis === source.basis &&
        now.count === source.count &&
        now.variants === source.variants &&
        now.excluded === source.excluded)
    );
  };

  const begin = (kind: 'replace' | 'fill' | 'again' | 'add', target = 0): AbortController => {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    send({ type: 'operation-started', operation: kind === 'again' ? { kind, accepted: 0, target } : { kind } });
    return next;
  };
  const warn = (line: string) => send({ type: 'notice', notice: { tone: 'warning', lines: [line] } });
  const operationFailed = (abort: AbortController) => {
    if (abort.signal.aborted || latest.current.task !== task || !sameOperationSource(stored)) return;
    send({ type: 'operation-ended' });
    warn(tr('Не удалось проверить варианты. Повторите попытку.'));
  };

  const replaceVariant = (index: number) => {
    const set = current();
    if (!set || busy || !entries) return;
    const source = countSource();
    const abort = begin('replace');
    void classVariantsService
      .next(
        { ...task, preservation: set.preservation, legacyVariants: set.preservation ? undefined : true },
        { count: 1, setSize: set.count, exclude: excludedParams(set), signal: abort.signal },
      )
      .then((result) => {
        if (abort.signal.aborted || latest.current.task !== task || !sameOperationSource(stored)) return;
        send({ type: 'operation-ended' });
        if (!sameOperationSource(stored)) return;
        if (!result.ok) return warn(classVariantsRefusalText(result.code));
        const [found] = result.variants;
        if (!found) return warn(tr('Других подходящих вариантов нет.'));
        cache.checked.set(storedVariantKey(found), found);
        commit(withReplacedVariant(set, index, storedVariant(found, 'generated')), source);
      })
      .catch(() => operationFailed(abort));
  };

  const removeVariant = (index: number) => {
    const set = current();
    if (!set || busy) return;
    send({ type: 'notice', notice: null });
    commit(withoutVariant(set, index));
  };

  /**
   * The number of variants typed with a stored set. Not above the number the set is for: the last variants go if there
   * are more than that, and the gap shrinks or grows otherwise. Above it: the next variants of the same sequence are
   * found and appended (as many as exist), and the number is set either way.
   */
  const applyCount = (wanted: number) => {
    if (running) return;
    const set = stored;
    if (!set) {
      send({ type: 'local-settings', patch: { count: wanted } });
      return;
    }
    if (!entries || wanted === set.count) return;
    if (wanted < set.count) {
      send({ type: 'notice', notice: null });
      commit(withCount(set, wanted));
      return;
    }
    const source = countSource();
    const abort = begin('fill');
    void classVariantsService
      .next(task, {
        count: wanted - set.variants.length,
        setSize: wanted,
        exclude: excludedParams(set),
        signal: abort.signal,
      })
      .then((result) => {
        if (abort.signal.aborted || latest.current.task !== task || !sameOperationSource(stored)) return;
        send({ type: 'operation-ended' });
        if (!sameOperationSource(stored)) return;
        if (!result.ok) return warn(classVariantsRefusalText(result.code));
        for (const variant of result.variants) cache.checked.set(storedVariantKey(variant), variant);
        const next = withCount(
          set,
          wanted,
          result.variants.map((variant) => storedVariant(variant, 'generated')),
        );
        commit(next, source);
        if (result.exhausted)
          send({
            type: 'notice',
            notice: { tone: 'info', lines: [tr('Подходящих вариантов больше нет: в наборе {{0}}.', [next.variants.length])] },
          });
      })
      .catch(() => operationFailed(abort));
  };

  const searchAgain = () => {
    if (running) return;
    const source = countSource();
    const target = settings.count;
    const abort = begin('again', target);
    void classVariantsService
      .generate(task, {
        count: target,
        signal: abort.signal,
        onProgress: (progress) => {
          if (!abort.signal.aborted && latest.current.task === task && sameOperationSource(stored))
            send({ type: 'operation-progress', accepted: progress.accepted, target: progress.target });
        },
      })
      .then((result) => {
        if (abort.signal.aborted || latest.current.task !== task || !sameOperationSource(stored)) return;
        send({ type: 'operation-ended' });
        if (!sameOperationSource(stored)) return;
        const found = result.ok
          ? result.variants
          : result.code === 'too-few' || (result.code.startsWith('argument-') && result.variants?.length)
            ? (result.variants ?? [])
            : null;
        if (!found) return warn(classVariantsRefusalText(result.ok ? 'too-few' : result.code));
        for (const variant of found) cache.checked.set(storedVariantKey(variant), variant);
        commit(
          newSet(
            task,
            settings,
            found.map((variant) => ({ variant, source: 'generated' as const })),
            result.preservation,
          ),
          source,
        );
      })
      .catch(() => operationFailed(abort));
  };

  /** Judges the numbers of the form; the form shows the sentence returned. */
  const addOwn = async (params: Record<string, string>): Promise<string | null> => {
    const set = current();
    if (!set || !entries || running) return null;
    if (!hasRoom(set)) return tr('В наборе не больше {{0}} вариантов.', [CLASS_VARIANTS_LIMITS.variants]);
    // The answers of the variants on the screen were solved to draw their cards: they are handed over, not solved again.
    const abort = begin('add');
    let checked;
    try {
      checked = await classVariantsService.teacher(
        task,
        params,
        set.variants.map((variant) => variant.params),
        entries.map((entry) => entry.variant),
        abort.signal,
      );
    } catch {
      if (abort.signal.aborted || latest.current.task !== task || !sameOperationSource(stored)) return null;
      send({ type: 'operation-ended' });
      return tr('Не удалось проверить варианты. Повторите попытку.');
    }
    if (abort.signal.aborted || latest.current.task !== task || !sameOperationSource(stored)) return null;
    send({ type: 'operation-ended' });
    if (!checked.ok) return classVariantCheckText(checked.code, checked.reason);
    const key = paramsKey(checked.variant.params);
    cache.checked.set(storedVariantKey(checked.variant), checked.variant);
    // The card shows these warnings at once; they are worked out again from the numbers whenever the set is opened.
    cache.warnings.set(
      warningKey(
        key,
        set.variants.map((variant) => paramsKey(variant.params)),
      ),
      checked.warnings,
    );
    commit(withOwnVariant(set, storedVariant(checked.variant, 'teacher')));
    send({ type: 'adding', open: false });
    const number = set.variants.length + 1;
    send({
      type: 'notice',
      notice:
        checked.warnings.length > 0
          ? { tone: 'warning', lines: [tr('Вариант {{0}} добавлен — есть замечания', [number])], jump: key }
          : { tone: 'info', lines: [tr('Вариант {{0}} добавлен.', [number])] },
    });
    send({ type: 'focus', key });
    return null;
  };

  const { lastEdit } = state;
  const canUndo = lastEdit !== null && stored === lastEdit.result;
  const undoLast = () => {
    if (!lastEdit || stored !== lastEdit.result) return;
    controller.current?.abort();
    send({ type: 'operation-ended' });
    send({ type: 'count-reset', value: lastEdit.previous?.count ?? state.local.count });
    store(lastEdit.previous);
    send({ type: 'undone' });
  };

  // The number in the field is settled once it is a valid number and the set holds it; until then nothing is printed.
  const countSettled = parsedCount !== null && parsedCount === settings.count;
  const countPrintReason = countError
    ? tr('Исправьте число вариантов перед печатью.')
    : !countSettled
      ? field.attempted === field.revision && !running
        ? tr('Запрошенное число вариантов не применено. Измените число или верните {{0}}, чтобы напечатать текущий набор.', [
            settings.count,
          ])
        : tr('Дождитесь применения запрошенного числа вариантов перед печатью.')
      : null;
  const printableSet = entries ? current() : null;
  const printable =
    countSettled &&
    entries !== null &&
    entries.length > 0 &&
    (entries.length >= MIN_VARIANTS || Boolean(printableSet && cardPlan(printableSet).length >= MIN_VARIANTS)) &&
    !running;
  const printNow = () => {
    if (!printable) return;
    // The first print stores the set it prints, so that the answer key can be printed again later.
    if (!stored) {
      const set = current();
      if (set) store(set);
    }
    window.print();
  };

  return {
    busy,
    again,
    canUndo,
    countError,
    countPrintReason,
    printable,
    current,
    applySettings,
    changeCount,
    replaceVariant,
    removeVariant,
    searchAgain,
    addOwn,
    setAdding: (open: boolean) => {
      if (!open && latest.current.state.operation?.kind === 'add') {
        controller.current?.abort();
        send({ type: 'operation-ended' });
      }
      send({ type: 'adding', open });
    },
    undoLast,
    printNow,
  };
}
