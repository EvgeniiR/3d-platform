import { tr } from '../i18n/messages';
/**
 * «Варианты задачи»: the dialog that finds equally hard variants of the task on the board, lets the teacher
 * correct them, and prepares them for the printer.
 *
 * Two sources feed one list of variants:
 *  - No stored set (`stored === null`): the search, `generateClassVariants` (engine and criteria:
 *    `src/tasks/classVariants.ts`). It starts when the dialog opens and again, a moment after the teacher stops
 *    typing, when the number of variants changes; closing the dialog aborts it. «Stop and take what is found» aborts too, but
 *    keeps the variants accepted so far: the engine accepts in a fixed order, so they are a prefix of what the full
 *    search would give. Searching alone does not touch the document.
 *  - A stored set (`DocumentState.classVariants`): shown at once, with no search, once it is checked — its basis must
 *    be the task's own and every variant must still be solved. Otherwise the set is stale: the dialog says so, does
 *    not print it, and offers one action, to find the variants for the changed task. The number of variants then does
 *    not restart anything: raising it asks the engine for the next variants of the same sequence and appends them,
 *    lowering it takes the last ones out (one step, undoable).
 *
 * Every variant on the list is printed — there are no spare ones — and the number of variants follows the list
 * (`classVariantsSet.ts`: an own variant, a removed one, a lowered number). When fewer equally hard variants exist than
 * the number asked for, the teacher fills the gap their way: the found variants repeat in order on the free cards
 * (the card keeps its variant's number), or an own variant takes a place.
 *
 * An own variant is judged when it is added, and its warnings stay on its card while the dialog is open and are worked
 * out again when a stored set is opened (they are derived from the numbers, never stored).
 *
 * The set is written to the document by the first print or the first edit (replace, remove, add, fill up, search
 * again), together with the choices of the moment; from then on a change of the choices is stored too. Edits go
 * through `onStore`, i.e. they are ordinary document edits (undo, save, cloud). The dialog reads the stored set from
 * its props on every render, so an undo on the board while it is open shows at once. Its own «Undo the last change»
 * button steps back only what was done in this dialog, never the board's earlier work.
 *
 * What the dialog shows is one card for each distinct variant, with the controls to edit it (screen only; nothing of
 * that prints). What the printer gets is `ClassVariantSheets` in `.print-root`, a portal on `document.body` that is not
 * displayed on screen and is the only thing displayed when printing (`classVariants.css`). «Print» is
 * `window.print()`; the browser's own dialog offers «Save as PDF».
 */

import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLASS_VARIANTS_LIMITS, VARIANTS_COUNT, type ClassVariantsSet } from '../app/document';
import { hasLabel, scaleLabelPlain } from '../math/dimension';
import {
  checkTeacherVariant,
  classVariantCheckText,
  classVariantsBasis,
  classVariantsEligibility,
  classVariantsLengths,
  classVariantsRefusalText,
  generateClassVariants,
  MIN_VARIANTS,
  nextClassVariants,
  looseAnswerText,
  solveVariant,
  teacherVariantWarningParts,
  variantGivens,
  variantStatementParts,
  variantsCountText,
  variantsFewReasonText,
  type ClassVariant,
  type ClassVariantsRefusal,
  type ClassVariantsTask,
  type TeacherVariantWarning,
  type WarningPart,
} from '../tasks/classVariants';
import {
  DEFAULT_CLASS_VARIANTS_SETTINGS,
  cardPlan,
  checkMissing,
  createVariantCache,
  excludedParams,
  hasRoom,
  newSet,
  paramsKey,
  settingsOf,
  shortfall,
  storedSetStatus,
  storedVariant,
  warningKey,
  withCount,
  withOwnVariant,
  withReplacedVariant,
  withSettings,
  withoutVariant,
  type ClassVariantsSettings,
  type SetEntry,
} from '../tasks/classVariantsSet';
import { Button, Callout, Field, Formula, Segmented, Switch } from './atoms';
import { AnswerCell, ClassCard, ClassVariantSheets, type CardsPerPage, type SheetEntry } from './ClassVariantSheets';
import { ClassVariantAddForm } from './ClassVariantAddForm';
import { Modal } from './Modals';
import { sceneFigureProjection } from './TaskFigurePreview';
import './classVariants.css';

/** The search restarts this long after the last keystroke in the number-of-variants field. */
const RESTART_DELAY_MS = 400;

type Search =
  | { phase: 'running'; accepted: number; target: number }
  | { phase: 'done'; variants: ClassVariant[]; count: number; task: ClassVariantsTask }
  /** Fewer than the minimum were found (`too-few`): shown, so that the teacher can add their own. */
  | { phase: 'few'; variants: ClassVariant[]; count: number; task: ClassVariantsTask }
  | { phase: 'refused'; code: ClassVariantsRefusal };

/** A number of variants typed into the field, or `null` when it is not a whole number in range. */
function parseCount(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return value >= VARIANTS_COUNT.min && value <= VARIANTS_COUNT.max ? value : null;
}

/** What a card and the key show of a variant. Solving costs up to a tenth of a second a method, so it is done once per built task. */
type Resolved = Omit<SheetEntry, 'variant'>;
const resolvedByTask = new WeakMap<object, Resolved>();

function resolve(variant: ClassVariant): Resolved {
  let resolved = resolvedByTask.get(variant.task);
  if (!resolved) {
    resolved = {
      parts: variantStatementParts(variant),
      drawing: sceneFigureProjection(variant.task.scene),
      givens: variantGivens(variant),
      answer: solveVariant(variant),
    };
    resolvedByTask.set(variant.task, resolved);
  }
  return resolved;
}

/**
 * The notice under the toolbar: what the last edit did, or why it did nothing. `jump` makes the first line a button
 * that goes to the card the notice is about (an own variant that was added with warnings).
 */
type Notice = { tone: 'info' | 'warning'; lines: string[]; jump?: string };

/** A warning of an own variant: the words, and the answers and values of its steps set as formulas. */
function WarningLine({ parts }: { parts: readonly WarningPart[] }): ReactNode {
  return <p>{parts.map((part, index) => (typeof part === 'string'
    ? <span key={index}>{part}</span>
    : <span key={index}>{part.text !== undefined ? `${part.text} ` : ''}<Formula tex={part.tex} /></span>))}</p>;
}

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
  ])}`;
}

export function ClassVariantsModal({ task: liveTask, title, stored, onStore, onClose }: {
  /** The task on the board now. The dialog follows it: when it stops being the task a set was made for, the set is stale. */
  task: ClassVariantsTask;
  /** The document's display title, printed over the answer key. */
  title: string;
  /** The set the document holds, read on every render: an undo on the board changes it while the dialog is open. */
  stored: ClassVariantsSet | null;
  /** Writes the set to the document (`null` forgets it). `settings` marks a change of the print choices alone. */
  onStore: (set: ClassVariantsSet | null, options?: { settings?: true }) => void;
  onClose: () => void;
}): ReactNode {
  // Choices before there is a stored set; once there is one, the set holds them.
  const [local, setLocal] = useState<ClassVariantsSettings>(DEFAULT_CLASS_VARIANTS_SETTINGS);
  const settings = stored ? settingsOf(stored) : local;
  const [countText, setCountText] = useState(String(settings.count));
  const countTextNow = useRef(countText);
  countTextNow.current = countText;
  const settingsNow = useRef(settings);
  settingsNow.current = settings;
  const countRevision = useRef(0);
  const [countRequest, setCountRequest] = useState<{ value: number; revision: number } | null>(null);
  const attemptedCountRevision = useRef<number | null>(null);
  const countErrorId = useId();
  const countPrintReasonId = useId();
  const storedNow = useRef(stored);
  storedNow.current = stored;
  const expectedStored = useRef<ClassVariantsSet | null | undefined>(undefined);
  const previousStored = useRef(stored);
  const [search, setSearch] = useState<Search>({ phase: 'running', accepted: 0, target: settings.count });
  const [again, setAgain] = useState<{ accepted: number; target: number } | null>(null);
  const [busy, setBusy] = useState<'replace' | 'fill' | 'add' | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [lastEdit, setLastEdit] = useState<{ previous: ClassVariantsSet | null; result: ClassVariantsSet | null } | null>(null);
  const [tick, setTick] = useState(0);
  const stopRef = useRef<(() => void) | null>(null);
  const operation = useRef<AbortController | null>(null);
  const searched = useRef<{ task: ClassVariantsTask; count: number } | null>(null);
  // The card an own variant was added as: the dialog goes to it and keeps its warnings in view.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLLIElement>());

  // The task the dialog works on is the board's, held steady while it means the same (`taskKey`): a search restarts,
  // and the checked variants are forgotten, only when the task really changed — an undo on the board included.
  const key = useMemo(() => taskKey(liveTask), [liveTask]);
  const held = useRef({ key, task: liveTask });
  if (held.current.key !== key) held.current = { key, task: liveTask };
  const task = held.current.task;
  const cache = useMemo(() => createVariantCache(), [task]);
  const basis = useMemo(() => classVariantsBasis(task), [task]);
  const lengths = useMemo(() => classVariantsLengths(task), [task]);
  const unit = hasLabel(task.scale) ? scaleLabelPlain(task.scale, 1) : '';
  const manualNumbers = useMemo(() => {
    const eligibility = classVariantsEligibility(task);
    return eligibility.ok && eligibility.manualNumbers;
  }, [task]);

  const store = (set: ClassVariantsSet | null, options?: { settings?: true }, source = { revision: countRevision.current, count: settingsNow.current.count }) => {
    const targetCount = set?.count ?? local.count;
    if (targetCount !== settingsNow.current.count && source.revision === countRevision.current
      && parseCount(countTextNow.current) === source.count) {
      resetCountRequest(targetCount);
    }
    expectedStored.current = set;
    onStore(set, options);
  };
  const applySettings = (patch: Partial<ClassVariantsSettings>) => {
    if (stored) store(withSettings(stored, patch), { settings: true });
    else setLocal((current) => ({ ...current, ...patch }));
  };
  const changeCount = (text: string) => {
    countTextNow.current = text;
    countRevision.current += 1;
    setCountText(text);
    setCountRequest(null);
  };
  const resetCountRequest = (value: number) => {
    changeCount(String(value));
    attemptedCountRevision.current = null;
  };

  // Debounce the teacher's request, independently of the count committed by earlier work.
  const applyCount = useRef<(count: number) => void>(() => undefined);
  const parsedCount = parseCount(countText);
  const countError = parsedCount === null;
  useEffect(() => {
    const parsed = parseCount(countText);
    if (parsed === null) return undefined;
    const revision = countRevision.current;
    const timer = setTimeout(() => {
      if (countRevision.current === revision) setCountRequest({ value: parsed, revision });
    }, RESTART_DELAY_MS);
    return () => clearTimeout(timer);
  }, [countText]);

  // Own commits may finish an older request. Undo or an external set replacement cancels
  // pending intent and work, even if it restores the same numeric count.
  useEffect(() => {
    if (previousStored.current === stored) return;
    previousStored.current = stored;
    if (expectedStored.current === stored) {
      expectedStored.current = undefined;
      return;
    }
    operation.current?.abort();
    setBusy(null);
    setAgain(null);
    resetCountRequest(settings.count);
  }, [stored]);

  // The search runs while nothing is stored. Having searched for this task and this count, it does not run again.
  const count = local.count;
  const searching = stored === null;
  useEffect(() => {
    if (!searching) return undefined;
    if (searched.current && searched.current.task === task && searched.current.count === count) return undefined;
    const controller = new AbortController();
    // `stopped`: the teacher asked to take what is found. `dropped`: the search is no longer wanted at all
    // (the size changed, the dialog closed) and nothing it reports is to be shown.
    const run = { stopped: false, dropped: false };
    stopRef.current = () => { run.stopped = true; controller.abort(); };
    setSearch({ phase: 'running', accepted: 0, target: count });
    const finish = (next: Search) => {
      searched.current = { task, count };
      if (next.phase === 'done' || next.phase === 'few') {
        for (const variant of next.variants) cache.checked.set(paramsKey(variant.params), variant);
      }
      setSearch(next);
    };
    void generateClassVariants(task, {
      count,
      signal: controller.signal,
      onProgress: (progress) => {
        if (!run.dropped) setSearch({ phase: 'running', accepted: progress.accepted, target: progress.target });
      },
    }).then((result) => {
      if (run.dropped) return;
      if (result.ok) {
        finish({ phase: 'done', variants: result.variants, count, task });
        return;
      }
      if (result.code === 'aborted') {
        if (!run.stopped) return;
        const variants = result.variants ?? [];
        finish(variants.length >= MIN_VARIANTS ? { phase: 'done', variants, count, task } : { phase: 'few', variants, count, task });
        return;
      }
      finish(result.code === 'too-few' ? { phase: 'few', variants: result.variants ?? [], count, task } : { phase: 'refused', code: result.code });
    });
    return () => {
      run.dropped = true;
      controller.abort();
      stopRef.current = null;
    };
  }, [task, count, searching, cache]);

  // A stored set is checked (cheaply: from what the cache knows), and what is missing is solved in turns.
  const status = useMemo(() => (stored ? storedSetStatus(stored, basis, cache) : null), [stored, basis, cache, tick]);
  useEffect(() => {
    if (!status || status.kind !== 'checking') return undefined;
    const controller = new AbortController();
    void checkMissing(task, status.missing, cache, controller.signal).then(() => {
      if (!controller.signal.aborted) setTick((value) => value + 1);
    });
    return () => controller.abort();
  }, [status, task, cache]);

  // What was under way, offered or said belongs to the task it was done for.
  useEffect(() => {
    operation.current?.abort();
    setBusy(null);
    setAgain(null);
    setAdding(false);
    setNotice(null);
    setLastEdit(null);
  }, [task]);
  useEffect(() => () => operation.current?.abort(), []);

  // The list of variants the dialog shows, whichever source it comes from.
  const entries = useMemo<SetEntry[] | null>(() => {
    if (stored) return status?.kind === 'ready' ? status.entries : null;
    // A search made for the task as it was is not a set for the task as it is, and one made for another number of
    // variants is not an answer to the number now in the field: for the render between a changed number and the
    // restart of the search the line over the variants would speak of the old search as if it were the new one.
    if ((search.phase === 'done' || search.phase === 'few') && search.task === task && search.count === count) return search.variants.map((variant) => ({ variant, source: 'generated' as const }));
    return null;
  }, [stored, status, search, task, count]);
  const sheetEntries = useMemo<SheetEntry[]>(() => (entries ?? []).map(({ variant }) => ({ variant, ...resolve(variant) })), [entries]);

  // A request is consumed only once it can start. A refusal keeps its revision attempted,
  // so rendering again cannot start an endless retry; editing the number creates a new one.
  useEffect(() => {
    if (!countRequest || countRequest.revision !== countRevision.current
      || countRequest.value === settings.count || busy || again || (stored && !entries)
      || attemptedCountRevision.current === countRequest.revision) return;
    attemptedCountRevision.current = countRequest.revision;
    applyCount.current(countRequest.value);
  }, [countRequest, settings.count, busy, again, stored, entries]);

  /** The set as it stands, to be edited: the stored one, or the one the search found. `null` while there is nothing to edit. */
  const current = (): ClassVariantsSet | null => stored ?? (entries ? newSet(task, local, entries) : null);

  /** Writes an edit to the document, and remembers what it replaced for «Undo the last change». */
  const commit = (next: ClassVariantsSet, source?: { revision: number; count: number }) => {
    const current = storedNow.current;
    const { count: _count, ...printSettings } = settingsNow.current;
    next = withSettings(next, printSettings);
    setLastEdit({ previous: current, result: next });
    store(next, undefined, source);
  };

  const sameOperationSource = (source: ClassVariantsSet | null): boolean => {
    const current = storedNow.current;
    return current === source || (current !== null && source !== null
      && current.basis === source.basis && current.count === source.count
      && current.variants === source.variants && current.excluded === source.excluded);
  };

  const begin = (): AbortController => {
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    return controller;
  };

  const replaceVariant = (index: number) => {
    const set = current();
    if (!set || busy || !entries) return;
    const countSource = { revision: countRevision.current, count: settingsNow.current.count };
    const controller = begin();
    setBusy('replace');
    setNotice(null);
    void nextClassVariants(task, { count: 1, setSize: set.count, exclude: excludedParams(set), signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setBusy(null);
      if (!sameOperationSource(stored)) return;
      if (!result.ok) {
        setNotice({ tone: 'warning', lines: [classVariantsRefusalText(result.code)] });
        return;
      }
      const [found] = result.variants;
      if (!found) {
        setNotice({ tone: 'warning', lines: [tr("Других подходящих вариантов нет.")] });
        return;
      }
      cache.checked.set(paramsKey(found.params), found);
      commit(withReplacedVariant(set, index, storedVariant(found, 'generated')), countSource);
    });
  };

  const removeVariant = (index: number) => {
    const set = current();
    if (!set || busy) return;
    setNotice(null);
    commit(withoutVariant(set, index));
  };

  /**
   * The number of variants typed with a stored set. Not above the number the set is for: the last variants go if there
   * are more than that, and the gap shrinks or grows otherwise. Above it: the next variants of the same sequence are
   * found and appended (as many as exist), and the number is set either way.
   */
  applyCount.current = (wanted: number) => {
    if (busy || again) return;
    const set = stored;
    if (!set) {
      setLocal((current) => ({ ...current, count: wanted }));
      return;
    }
    if (busy || !entries || wanted === set.count) return;
    if (wanted < set.count) {
      setNotice(null);
      commit(withCount(set, wanted));
      return;
    }
    const countSource = { revision: countRevision.current, count: settingsNow.current.count };
    const controller = begin();
    setBusy('fill');
    setNotice(null);
    void nextClassVariants(task, { count: wanted - set.variants.length, setSize: wanted, exclude: excludedParams(set), signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setBusy(null);
      if (!sameOperationSource(stored)) return;
      if (!result.ok) {
        setNotice({ tone: 'warning', lines: [classVariantsRefusalText(result.code)] });
        return;
      }
      for (const variant of result.variants) cache.checked.set(paramsKey(variant.params), variant);
      const next = withCount(set, wanted, result.variants.map((variant) => storedVariant(variant, 'generated')));
      commit(next, countSource);
      if (result.exhausted) setNotice({ tone: 'info', lines: [tr("Подходящих вариантов больше нет: в наборе {{0}}.", [next.variants.length])] });
    });
  };

  const searchAgain = () => {
    if (busy || again) return;
    const countSource = { revision: countRevision.current, count: settingsNow.current.count };
    const controller = begin();
    const target = settings.count;
    setAgain({ accepted: 0, target });
    setNotice(null);
    void generateClassVariants(task, {
      count: target,
      signal: controller.signal,
      onProgress: (progress) => { if (!controller.signal.aborted) setAgain({ accepted: progress.accepted, target: progress.target }); },
    }).then((result) => {
      if (controller.signal.aborted) return;
      setAgain(null);
      if (!sameOperationSource(stored)) return;
      const found = result.ok ? result.variants : result.code === 'too-few' ? result.variants ?? [] : null;
      if (!found) {
        setNotice({ tone: 'warning', lines: [classVariantsRefusalText(result.ok ? 'too-few' : result.code)] });
        return;
      }
      for (const variant of found) cache.checked.set(paramsKey(variant.params), variant);
      commit(newSet(task, settings, found.map((variant) => ({ variant, source: 'generated' as const }))), countSource);
    });
  };

  /** Judges the numbers of the form; the form shows the sentence returned. */
  const addOwn = (params: Record<string, string>): string | null => {
    const set = current();
    if (!set || !entries) return null;
    if (!hasRoom(set)) return tr("В наборе не больше {{0}} вариантов.", [CLASS_VARIANTS_LIMITS.variants]);
    // The answers of the variants on the screen were solved to draw their cards: they are handed over, not solved again.
    const checked = checkTeacherVariant(task, params, set.variants.map((variant) => variant.params), entries.map((entry) => entry.variant));
    if (!checked.ok) return classVariantCheckText(checked.code, checked.reason);
    const key = paramsKey(checked.variant.params);
    cache.checked.set(key, checked.variant);
    // The card shows these warnings at once; they are worked out again from the numbers whenever the set is opened.
    cache.warnings.set(warningKey(key, set.variants.map((variant) => paramsKey(variant.params))), checked.warnings);
    commit(withOwnVariant(set, storedVariant(checked.variant, 'teacher')));
    setAdding(false);
    const number = set.variants.length + 1;
    setNotice(checked.warnings.length > 0
      ? { tone: 'warning', lines: [tr("Вариант {{0}} добавлен — есть замечания", [number])], jump: key }
      : { tone: 'info', lines: [tr("Вариант {{0}} добавлен.", [number])] });
    setFocusKey(key);
    return null;
  };

  const undoLast = () => {
    if (!lastEdit || stored !== lastEdit.result) return;
    operation.current?.abort();
    setBusy(null);
    setAgain(null);
    resetCountRequest(lastEdit.previous?.count ?? local.count);
    store(lastEdit.previous);
    setLastEdit(null);
    setNotice(null);
  };

  const countSettled = parsedCount !== null && parsedCount === settings.count;
  const countPrintReason = countError ? tr('Исправьте число вариантов перед печатью.')
    : !countSettled ? attemptedCountRevision.current === countRevision.current && !busy && !again
      ? tr('Запрошенное число вариантов не применено. Измените число или верните {{0}}, чтобы напечатать текущий набор.', [settings.count])
      : tr('Дождитесь применения запрошенного числа вариантов перед печатью.')
      : null;
  const printable = countSettled && entries !== null && entries.length >= MIN_VARIANTS && busy === null && again === null;
  const printNow = () => {
    if (!printable) return;
    // The first print stores the set it prints, so that the answer key can be printed again later.
    if (!stored) {
      const set = current();
      if (set) store(set);
    }
    window.print();
  };

  const searchProgress = !stored && search.phase === 'running' ? search : null;
  const running = again ?? searchProgress;
  const progressText = running ? tr("Подбираем варианты: найдено {{0}} из {{1}}", [running.accepted, running.target]) : '';
  const found = entries?.length ?? 0;
  const viewSet = entries ? current() : null;
  const gap = viewSet ? shortfall(viewSet) : 0;
  const plan = useMemo(() => (viewSet ? cardPlan(viewSet) : []), [viewSet]);
  const pages = Math.ceil(plan.length / settings.perPage);
  const stale = stored !== null && status?.kind === 'stale';

  // The warnings of the teacher's own variants, derived from their numbers: worked out once for the numbers and the
  // other answers of the set, kept for the life of the dialog.
  const warningsByCard = useMemo(() => {
    const byCard = new Map<string, TeacherVariantWarning[]>();
    for (const entry of entries ?? []) {
      if (entry.source !== 'teacher') continue;
      const key = paramsKey(entry.variant.params);
      const others = (entries ?? []).filter((other) => other !== entry);
      const signature = warningKey(key, others.map((other) => paramsKey(other.variant.params)));
      let warnings = cache.warnings.get(signature);
      if (!warnings) {
        const checked = checkTeacherVariant(task, entry.variant.params, others.map((other) => other.variant.params), others.map((other) => other.variant));
        warnings = checked.ok ? checked.warnings : [];
        cache.warnings.set(signature, warnings);
      }
      byCard.set(key, warnings);
    }
    return byCard;
  }, [entries, task, cache]);

  // Goes to the card an own variant was added as, and leaves the focus on it.
  const goTo = (key: string) => {
    const card = cardRefs.current.get(key);
    card?.scrollIntoView?.({ block: 'center' });
    card?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (focusKey === null || !entries) return;
    const card = cardRefs.current.get(focusKey);
    if (!card) return;
    goTo(focusKey);
    setFocusKey(null);
  }, [focusKey, entries]);

  const summary = (() => {
    if (!entries) return null;
    if (found < MIN_VARIANTS) {
      return <Callout kind="warning" live="polite">
        {tr("Найдено вариантов: {{0}}. Добавьте свои, чтобы набралось хотя бы два.", [found])}
        {!stored && search.phase === 'few' ? <> {classVariantsRefusalText('too-few')}</> : null}
      </Callout>;
    }
    if (gap === 0) return <Callout kind="success" live="polite">{variantsCountText(found, settings.count)}</Callout>;
    return <Callout kind="info" live="polite">
      {variantsCountText(found, settings.count)} {variantsFewReasonText()}
      {settings.repeat ? <> {tr("Повторяющихся карточек: {{0}}.", [gap])}</> : null}
    </Callout>;
  })();

  // One primary in the dialog at a time: the form's own submit while it is open, then the
  // search for a changed task while the stored set is stale, and otherwise the print.
  const printIsMain = !stale && !adding;
  const searchIsMain = !adding;

  return (
    <Modal title={tr("Варианты задачи")} onClose={onClose} wide className="class-variants">
      <div className="class-variants__options">
        <div className="class-variants__count">
          <Field label={tr("Вариантов")} error={countError ? tr("Число от {{0}} до {{1}}", [VARIANTS_COUNT.min, VARIANTS_COUNT.max]) : null} errorId={countErrorId}>
            <input
              type="number"
              inputMode="numeric"
              aria-label={tr("Вариантов")}
              className={`text-input${countError ? ' is-invalid' : ''}`}
              min={VARIANTS_COUNT.min}
              max={VARIANTS_COUNT.max}
              step={1}
              value={countText}
              aria-invalid={countError || undefined}
              aria-describedby={[countErrorId, ...(countPrintReason ? [countPrintReasonId] : [])].join(' ')}
              onChange={(event) => changeCount(event.target.value)}
            />
          </Field>
        </div>
        <Switch checked={settings.drawing} onChange={(drawing) => applySettings({ drawing })} label={tr("Чертёж в условии")} />
        <Switch checked={settings.nameLine} onChange={(nameLine) => applySettings({ nameLine })} label={tr("Строка для фамилии")} />
        <div className="class-variants__layout">
          <span className="field__label">{tr("На листе A4")}</span>
          <Segmented
            value={`${settings.perPage}` as `${CardsPerPage}`}
            onChange={(value) => applySettings({ perPage: Number(value) as CardsPerPage })}
            ariaLabel={tr("На листе A4")}
            options={[
              { value: '2', label: tr("2 карточки") },
              { value: '4', label: tr("4 карточки") },
            ]}
          />
        </div>
        <div className="class-variants__layout">
          <span className="field__label">{tr("Печатать")}</span>
          <Segmented
            value={settings.print}
            onChange={(print) => applySettings({ print })}
            ariaLabel={tr("Печатать")}
            options={[
              { value: 'both', label: tr("Карточки и ответы") },
              { value: 'cards', label: tr("Только карточки") },
              { value: 'answers', label: tr("Только ответы") },
            ]}
          />
        </div>
      </div>

      {manualNumbers ? (
        <div className="class-variants__notice">
          <Callout kind="warning">{tr("В условии есть числа, набранные вручную: в вариантах они не меняются. Проверьте карточки.")}</Callout>
        </div>
      ) : null}

      {running ? (
        <div className="class-variants__status">
          <div
            className="class-variants__progress"
            role="progressbar"
            aria-label={progressText}
            aria-valuemin={0}
            aria-valuemax={running.target}
            aria-valuenow={running.accepted}
            aria-valuetext={progressText}
          >
            <span className="class-variants__progress-bar" style={{ width: `${Math.round((100 * running.accepted) / Math.max(1, running.target))}%` }} />
          </div>
          <p aria-live="polite">{progressText}</p>
          {!again && running.accepted >= MIN_VARIANTS ? (
            <Button onClick={() => stopRef.current?.()}>{tr("Остановить и взять найденные")}</Button>
          ) : null}
        </div>
      ) : null}

      {stored && status?.kind === 'checking' ? (
        <div className="class-variants__status"><p aria-live="polite">{tr("Проверяем сохранённый набор…")}</p></div>
      ) : null}
      {stale ? (
        <div className="class-variants__status">
          <Callout kind="warning" live="polite">
            {tr("Задача изменилась с тех пор, как был подобран этот набор: условие, размеры или вопрос уже другие. Сохранённый набор напечатать нельзя: его карточки и ответы относились бы к прежней задаче. Подберите варианты заново.")}
          </Callout>
        </div>
      ) : null}
      {entries ? <div className="class-variants__status">{summary}</div> : null}
      {!stored && search.phase === 'refused' ? (
        <div className="class-variants__status">
          <Callout kind="warning" live="polite">{classVariantsRefusalText(search.code)}</Callout>
        </div>
      ) : null}
      {!stored && search.phase === 'few' && found === 0 ? (
        <div className="class-variants__status">
          <Callout kind="warning" live="polite">{classVariantsRefusalText('too-few')}</Callout>
        </div>
      ) : null}

      {entries || stale ? (
        <div className="class-variants__toolbar">
          {entries && gap > 0 ? (
            <Button active={settings.repeat} disabled={found === 0 || busy !== null} onClick={() => applySettings({ repeat: !settings.repeat })}>
              {tr("Повторить найденные (ещё {{0}})", [gap])}
            </Button>
          ) : null}
          {entries ? (
            <Button disabled={!viewSet || !hasRoom(viewSet) || busy !== null || lengths.length === 0} onClick={() => setAdding((open) => !open)} ariaExpanded={adding}>
              {tr("Добавить свой вариант")}
            </Button>
          ) : null}
          {stale ? <Button variant={searchIsMain ? 'primary' : 'default'} disabled={busy !== null || again !== null} onClick={searchAgain}>{tr("Подобрать варианты для изменённой задачи")}</Button> : null}
          {lastEdit && stored === lastEdit.result ? <Button variant="ghost" onClick={undoLast}>{tr("Отменить последнее изменение набора")}</Button> : null}
          {busy ? <span className="class-variants__busy" aria-live="polite">{tr("Подбираем…")}</span> : null}
        </div>
      ) : null}

      {adding && entries ? (
        <ClassVariantAddForm lengths={lengths} unit={unit} submit={addOwn} onCancel={() => setAdding(false)} />
      ) : null}

      {notice ? (
        <div className="class-variants__status">
          <Callout kind={notice.tone === 'warning' ? 'warning' : 'info'} live="polite">
            {notice.lines.map((line, index) => (index === 0 && notice.jump !== undefined
              ? <p key={index}><Button size="sm" onClick={() => goTo(notice.jump!)}>{line}</Button></p>
              : <p key={index}>{line}</p>))}
          </Callout>
        </div>
      ) : null}

      {entries && found > 0 ? (
        <div className="class-variants__preview" role="region" aria-label={tr("Предварительный просмотр карточек")}>
          <ol className="class-variants__list">
            {entries.map((entry, index) => {
              const sheet = sheetEntries[index];
              const number = entry.variant.number;
              const loose = entry.variant.balance === 'loose';
              const key = paramsKey(entry.variant.params);
              const cautions = warningsByCard.get(key) ?? [];
              return (
                <li
                  key={`${number}-${key}`}
                  className="class-variant"
                  tabIndex={-1}
                  aria-label={tr("Вариант {{0}}", [number])}
                  ref={(element) => { if (element) cardRefs.current.set(key, element); else cardRefs.current.delete(key); }}
                >
                  <div className="class-variant__bar">
                    <span className="class-variant__tags">
                      {entry.source === 'teacher' ? <span className="class-variant__chip">{tr("свой")}</span> : null}
                      {loose ? <span className="class-variant__chip class-variant__chip--loose">{looseAnswerText(entry.variant)}</span> : null}
                    </span>
                    <span className="class-variant__actions">
                      <Button size="sm" variant="ghost" disabled={busy !== null} ariaLabel={tr("Заменить вариант {{0}}", [number])} onClick={() => replaceVariant(index)}>{tr("Заменить")}</Button>
                      <Button size="sm" variant="ghost" disabled={busy !== null} ariaLabel={tr("Убрать вариант {{0}}", [number])} onClick={() => removeVariant(index)}>{tr("Убрать")}</Button>
                    </span>
                  </div>
                  <div className="class-sheets class-variant__paper"><ClassCard entry={sheet} withFigure={settings.drawing} nameLine={settings.nameLine} /></div>
                  <p className="class-variant__answer"><span className="class-variant__answer-label">{tr("Ответ")}: </span><AnswerCell answer={sheet.answer} /></p>
                  {cautions.length > 0 ? (
                    <div className="class-variant__cautions">
                      <Callout kind="warning">
                        <p><strong>{tr("Замечания к варианту {{0}}", [number])}</strong></p>
                        {cautions.map((caution, at) => <WarningLine key={at} parts={teacherVariantWarningParts(caution)} />)}
                      </Callout>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      <div className="modal__footer class-variants__footer">
        {countPrintReason ? <p id={countPrintReasonId} role="status" className="class-variants__sum">{countPrintReason}</p> : null}
        {printable && settings.print !== 'answers'
          ? <p className="class-variants__sum">{tr("На печать: карточек — {{0}}, листов A4 — {{1}}.", [plan.length, pages])}</p>
          : null}
        <Button variant={printIsMain ? 'primary' : 'default'} disabled={!printable} onClick={printNow}>{tr("Печать")}</Button>
        <Button variant="ghost" onClick={onClose}>{tr("Закрыть")}</Button>
      </div>

      {printable
        ? createPortal(
          <div className="print-root">
            <ClassVariantSheets
              entries={sheetEntries}
              plan={plan}
              perPage={settings.perPage}
              withFigure={settings.drawing}
              nameLine={settings.nameLine}
              title={title}
              print={settings.print}
            />
          </div>,
          document.body,
        )
        : null}
    </Modal>
  );
}
