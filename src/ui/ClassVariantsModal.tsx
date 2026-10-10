import { tr } from '../i18n/messages';
/**
 * «Варианты для класса»: the dialog that finds equally hard variants of the task on the board, lets the teacher
 * correct them, and prepares them for the printer.
 *
 * Two sources feed one list of variants:
 *  - No stored set (`stored === null`): the search, `generateClassVariants` (engine and criteria:
 *    `src/tasks/classVariants.ts`). It starts when the dialog opens and again, a moment after the teacher stops
 *    typing, when the class size changes; closing the dialog aborts it. «Stop and take what is found» aborts too, but
 *    keeps the variants accepted so far: the engine accepts in a fixed order, so they are a prefix of what the full
 *    search would give. Searching alone does not touch the document.
 *  - A stored set (`DocumentState.classVariants`): shown at once, with no search, once it is checked — its basis must
 *    be the task's own and every variant must still be solved. Otherwise the set is stale: the dialog says so, does
 *    not print it, and offers «Search again». The class size then does not restart anything: «Fill up to N» asks the
 *    engine for the missing variants.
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

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLASS_SIZE, CLASS_VARIANTS_LIMITS, type ClassVariantsSet } from '../app/document';
import { hasLabel, scaleLabelPlain } from '../math/dimension';
import {
  checkTeacherVariant,
  classVariantCheckText,
  classVariantsBasis,
  classVariantsEligibility,
  classVariantsLengths,
  classVariantsRefusalText,
  classVariantsTierText,
  generateClassVariants,
  MIN_CLASS_VARIANTS,
  nextClassVariants,
  solveVariant,
  teacherVariantWarningText,
  tierOf,
  variantGivens,
  variantStatementParts,
  type ClassVariant,
  type ClassVariantsRefusal,
  type ClassVariantsTask,
  type ClassVariantsTier,
} from '../tasks/classVariants';
import {
  DEFAULT_CLASS_VARIANTS_SETTINGS,
  checkMissing,
  createVariantCache,
  excludedParams,
  hasRoom,
  newSet,
  paramsKey,
  settingsOf,
  storedSetStatus,
  storedVariant,
  withAddedVariants,
  withReplacedVariant,
  withSettings,
  withoutVariant,
  type ClassVariantsSettings,
  type SetEntry,
} from '../tasks/classVariantsSet';
import { Button, Callout, Field, Segmented, Switch } from './atoms';
import { AnswerCell, ClassCard, ClassVariantSheets, type CardsPerPage, type SheetEntry } from './ClassVariantSheets';
import { ClassVariantAddForm } from './ClassVariantAddForm';
import { Modal } from './Modals';
import { sceneFigureProjection } from './TaskFigurePreview';
import './classVariants.css';

export { CLASS_SIZE };
/** The search restarts this long after the last keystroke in the class-size field. */
const RESTART_DELAY_MS = 400;

type Search =
  | { phase: 'running'; accepted: number; target: number }
  | { phase: 'done'; tier: ClassVariantsTier; variants: ClassVariant[]; count: number; task: ClassVariantsTask }
  /** Fewer than the minimum were found (`too-few`): shown, so that the teacher can add their own. */
  | { phase: 'few'; variants: ClassVariant[]; task: ClassVariantsTask }
  | { phase: 'refused'; code: ClassVariantsRefusal };

/** A class size typed into the field, or `null` when it is not a whole number in range. */
function parseClassSize(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return value >= CLASS_SIZE.min && value <= CLASS_SIZE.max ? value : null;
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

/** The notice under the toolbar: what the last edit did, or why it did nothing. */
type Notice = { tone: 'info' | 'warning'; lines: string[] };

/**
 * What makes the task a different task for the dialog: the question's basis, and the values of the lengths and the
 * quantity — the basis leaves the varied lengths out, but a search made for another original is another search.
 * A change of the document object that leaves all of this alone (a title saved, a revision acknowledged) is none.
 */
function taskKey(task: ClassVariantsTask): string {
  return `${classVariantsBasis(task)}|${JSON.stringify([task.scene.template?.params ?? null, task.scale])}`;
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
  const [sizeText, setSizeText] = useState(String(settings.classSize));
  const [search, setSearch] = useState<Search>({ phase: 'running', accepted: 0, target: settings.classSize });
  const [again, setAgain] = useState<{ accepted: number; target: number } | null>(null);
  const [busy, setBusy] = useState<'replace' | 'fill' | 'add' | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [lastEdit, setLastEdit] = useState<{ previous: ClassVariantsSet | null; result: ClassVariantsSet | null } | null>(null);
  const [tick, setTick] = useState(0);
  const stopRef = useRef<(() => void) | null>(null);
  const operation = useRef<AbortController | null>(null);
  const searched = useRef<{ task: ClassVariantsTask; count: number } | null>(null);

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

  const applySettings = (patch: Partial<ClassVariantsSettings>) => {
    if (stored) onStore(withSettings(stored, patch), { settings: true });
    else setLocal((current) => ({ ...current, ...patch }));
  };

  // The class-size field: typing settles after a moment; an undo that changes the stored size writes it back.
  const sizeError = parseClassSize(sizeText) === null;
  useEffect(() => {
    const parsed = parseClassSize(sizeText);
    if (parsed === null || parsed === settings.classSize) return undefined;
    const timer = setTimeout(() => {
      if (stored) onStore(withSettings(stored, { classSize: parsed }), { settings: true });
      else setLocal((current) => ({ ...current, classSize: parsed }));
    }, RESTART_DELAY_MS);
    return () => clearTimeout(timer);
    // `onStore` is the parent's closure over the same state; the timer needs the set that is current when it fires.
  }, [sizeText, settings.classSize, stored, onStore]);
  useEffect(() => {
    setSizeText((current) => (parseClassSize(current) === settings.classSize ? current : String(settings.classSize)));
  }, [settings.classSize]);

  // The search runs while nothing is stored. Having searched for this task and this size, it does not run again.
  const count = local.classSize;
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
        finish({ phase: 'done', tier: result.tier, variants: result.variants, count, task });
        return;
      }
      if (result.code === 'aborted') {
        if (!run.stopped) return;
        const variants = result.variants ?? [];
        const tier = tierOf(variants.length, count);
        finish(tier ? { phase: 'done', tier, variants, count, task } : { phase: 'few', variants, task });
        return;
      }
      finish(result.code === 'too-few' ? { phase: 'few', variants: result.variants ?? [], task } : { phase: 'refused', code: result.code });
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
    // A search made for the task as it was is not a set for the task as it is.
    if ((search.phase === 'done' || search.phase === 'few') && search.task === task) return search.variants.map((variant) => ({ variant, source: 'generated' as const }));
    return null;
  }, [stored, status, search, task]);
  const sheetEntries = useMemo<SheetEntry[]>(() => (entries ?? []).map(({ variant }) => ({ variant, ...resolve(variant) })), [entries]);

  /** The set as it stands, to be edited: the stored one, or the one the search found. `null` while there is nothing to edit. */
  const current = (): ClassVariantsSet | null => stored ?? (entries ? newSet(task, local, entries) : null);

  /** Writes an edit to the document, and remembers what it replaced for «Undo the last change». */
  const commit = (next: ClassVariantsSet) => {
    setLastEdit({ previous: stored, result: next });
    onStore(next);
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
    const controller = begin();
    setBusy('replace');
    setNotice(null);
    void nextClassVariants(task, { count: 1, exclude: excludedParams(set), signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setBusy(null);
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
      commit(withReplacedVariant(set, index, storedVariant(found, 'generated')));
    });
  };

  const removeVariant = (index: number) => {
    const set = current();
    if (!set || busy) return;
    setNotice(null);
    commit(withoutVariant(set, index));
  };

  const fillUp = () => {
    const set = current();
    if (!set || busy || !entries) return;
    const missing = Math.min(settings.classSize, CLASS_VARIANTS_LIMITS.variants) - set.variants.length;
    if (missing <= 0) return;
    const controller = begin();
    setBusy('fill');
    setNotice(null);
    void nextClassVariants(task, { count: missing, exclude: excludedParams(set), signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setBusy(null);
      if (!result.ok) {
        setNotice({ tone: 'warning', lines: [classVariantsRefusalText(result.code)] });
        return;
      }
      for (const variant of result.variants) cache.checked.set(paramsKey(variant.params), variant);
      const next = withAddedVariants(set, result.variants.map((variant) => storedVariant(variant, 'generated')));
      if (next !== set) commit(next);
      if (result.exhausted) {
        setNotice({ tone: 'info', lines: [tr("Подходящих вариантов больше нет: в наборе {{0}}.", [next.variants.length])] });
      }
    });
  };

  const searchAgain = () => {
    if (busy || again) return;
    const controller = begin();
    const target = settings.classSize;
    setAgain({ accepted: 0, target });
    setNotice(null);
    void generateClassVariants(task, {
      count: target,
      signal: controller.signal,
      onProgress: (progress) => { if (!controller.signal.aborted) setAgain({ accepted: progress.accepted, target: progress.target }); },
    }).then((result) => {
      if (controller.signal.aborted) return;
      setAgain(null);
      const found = result.ok ? result.variants : result.code === 'too-few' ? result.variants ?? [] : null;
      if (!found) {
        setNotice({ tone: 'warning', lines: [classVariantsRefusalText(result.ok ? 'too-few' : result.code)] });
        return;
      }
      for (const variant of found) cache.checked.set(paramsKey(variant.params), variant);
      commit(newSet(task, settings, found.map((variant) => ({ variant, source: 'generated' as const }))));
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
    cache.checked.set(paramsKey(checked.variant.params), checked.variant);
    commit(withAddedVariants(set, [storedVariant(checked.variant, 'teacher')]));
    setAdding(false);
    setNotice(checked.warnings.length > 0
      ? { tone: 'warning', lines: [tr("Свой вариант добавлен. Обратите внимание:"), ...checked.warnings.map(teacherVariantWarningText)] }
      : { tone: 'info', lines: [tr("Свой вариант добавлен.")] });
    return null;
  };

  const undoLast = () => {
    if (!lastEdit || stored !== lastEdit.result) return;
    onStore(lastEdit.previous);
    setLastEdit(null);
    setNotice(null);
  };

  const printable = entries !== null && entries.length >= MIN_CLASS_VARIANTS && busy === null && again === null;
  const printNow = () => {
    // The first print stores the set it prints, so that the answer key can be printed again later.
    if (!stored) {
      const set = current();
      if (set) onStore(set);
    }
    window.print();
  };

  const searchProgress = !stored && search.phase === 'running' ? search : null;
  const running = again ?? searchProgress;
  const progressText = running ? tr("Подбираем варианты: найдено {{0}} из {{1}}", [running.accepted, running.target]) : '';
  const found = entries?.length ?? 0;
  const pages = Math.ceil(settings.cards === 'variants' ? found / settings.perPage : settings.classSize / settings.perPage);
  const cardsCount = settings.cards === 'variants' ? found : settings.classSize;
  const stale = stored !== null && status?.kind === 'stale';

  const summary = (() => {
    if (!entries) return null;
    if (found < MIN_CLASS_VARIANTS) {
      return <Callout kind="warning" live="polite">
        {tr("Найдено вариантов: {{0}}. Добавьте свои, чтобы набралось хотя бы четыре.", [found])}
        {!stored && search.phase === 'few' ? <> {classVariantsRefusalText('too-few')}</> : null}
      </Callout>;
    }
    if (settings.cards === 'variants') return <Callout kind="success" live="polite">{tr("Вариантов в наборе: {{0}}. Печатается по одной карточке на каждый.", [found])}</Callout>;
    const tier = tierOf(found, settings.classSize);
    const text = tier ? classVariantsTierText(tier, found, settings.classSize) : '';
    return <Callout kind="success" live="polite">
      {text}
      {found > settings.classSize ? <> {tr("Карточки получат первые {{0}} вариантов из {{1}}, остальные запасные.", [settings.classSize, found])}</> : null}
    </Callout>;
  })();

  const canFill = stored !== null && entries !== null && settings.cards === 'students' && found < settings.classSize && hasRoom(stored);

  return (
    <Modal title={tr("Варианты для класса")} onClose={onClose} wide className="class-variants">
      <div className="class-variants__options">
        <div className="class-variants__count">
          <Field label={tr("Учеников в классе")} error={sizeError ? tr("Число от {{0}} до {{1}}", [CLASS_SIZE.min, CLASS_SIZE.max]) : null}>
            <input
              type="number"
              inputMode="numeric"
              className={`text-input${sizeError ? ' is-invalid' : ''}`}
              min={CLASS_SIZE.min}
              max={CLASS_SIZE.max}
              step={1}
              value={sizeText}
              onChange={(event) => setSizeText(event.target.value)}
            />
          </Field>
        </div>
        <Switch checked={settings.drawing} onChange={(drawing) => applySettings({ drawing })} label={tr("Чертёж в условии")} />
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
        <div className="class-variants__layout">
          <span className="field__label">{tr("Карточек")}</span>
          <Segmented
            value={settings.cards}
            onChange={(cards) => applySettings({ cards })}
            ariaLabel={tr("Карточек")}
            options={[
              { value: 'students', label: tr("На каждого ученика") },
              { value: 'variants', label: tr("По одной на вариант") },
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
          {!again && running.accepted >= MIN_CLASS_VARIANTS ? (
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
          {entries ? (
            <Button disabled={found >= CLASS_VARIANTS_LIMITS.variants || busy !== null || lengths.length === 0} onClick={() => setAdding((open) => !open)} ariaExpanded={adding}>
              {tr("Добавить свой вариант")}
            </Button>
          ) : null}
          {canFill ? <Button disabled={busy !== null} onClick={fillUp}>{tr("Добрать до {{0}}", [settings.classSize])}</Button> : null}
          {stored ? <Button variant={stale ? "primary" : "default"} disabled={busy !== null || again !== null} onClick={searchAgain}>{tr("Подобрать заново")}</Button> : null}
          {lastEdit && stored === lastEdit.result ? <Button onClick={undoLast}>{tr("Отменить последнее изменение набора")}</Button> : null}
          {busy ? <span className="class-variants__busy" aria-live="polite">{tr("Подбираем…")}</span> : null}
        </div>
      ) : null}

      {adding && entries ? (
        <ClassVariantAddForm lengths={lengths} unit={unit} submit={addOwn} onCancel={() => setAdding(false)} />
      ) : null}

      {notice ? (
        <div className="class-variants__status">
          <Callout kind={notice.tone === 'warning' ? 'warning' : 'info'} live="polite">
            {notice.lines.map((line, index) => <p key={index}>{line}</p>)}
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
              return (
                <li key={`${number}-${paramsKey(entry.variant.params)}`} className="class-variant">
                  <div className="class-variant__bar">
                    <span className="class-variant__tags">
                      {entry.source === 'teacher' ? <span className="class-variant__chip">{tr("свой")}</span> : null}
                      {loose ? <span className="class-variant__chip class-variant__chip--loose">{tr("другой вид ответа")}</span> : null}
                    </span>
                    <span className="class-variant__actions">
                      <Button disabled={busy !== null} ariaLabel={tr("Заменить вариант {{0}}", [number])} onClick={() => replaceVariant(index)}>{tr("Заменить")}</Button>
                      <Button disabled={busy !== null} ariaLabel={tr("Убрать вариант {{0}}", [number])} onClick={() => removeVariant(index)}>{tr("Убрать")}</Button>
                    </span>
                  </div>
                  <div className="class-sheets class-variant__paper"><ClassCard entry={sheet} withFigure={settings.drawing} /></div>
                  <p className="class-variant__answer"><span className="class-variant__answer-label">{tr("Ответ")}: </span><AnswerCell answer={sheet.answer} /></p>
                  {loose ? <p className="class-variant__note">{tr("Ответ записывается не так, как в исходной задаче: целым числом вместо дроби, дробью вместо целого и т. п. По сложности задача равноценна, но у класса будут ответы разного вида. Если это мешает, замените вариант.")}</p> : null}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      <div className="modal__footer class-variants__footer">
        {printable && settings.print !== 'answers'
          ? <p className="class-variants__sum">{tr("На печать: карточек — {{0}}, листов A4 — {{1}}.", [cardsCount, pages])}</p>
          : null}
        <Button variant="primary" disabled={!printable} onClick={printNow}>{tr("Печать")}</Button>
        <Button onClick={onClose}>{tr("Закрыть")}</Button>
      </div>

      {printable
        ? createPortal(
          <div className="print-root">
            <ClassVariantSheets
              entries={sheetEntries}
              count={settings.classSize}
              perPage={settings.perPage}
              withFigure={settings.drawing}
              title={title}
              cards={settings.cards}
              print={settings.print}
            />
          </div>,
          document.body,
        )
        : null}
    </Modal>
  );
}
