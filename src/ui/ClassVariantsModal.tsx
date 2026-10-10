import { tr } from '../i18n/messages';
/**
 * «Варианты для класса»: the dialog that finds equally hard variants of the task on the board and prepares
 * them for the printer.
 *
 * The search is `generateClassVariants` (engine and criteria: `src/tasks/classVariants.ts`); this component
 * only drives it. It starts when the dialog opens and again, a moment after the teacher stops typing, when
 * the class size changes; closing the dialog aborts it. «Stop and take what is found» aborts too, but keeps
 * the variants accepted so far: the engine accepts in a fixed order, so they are a prefix of what the full
 * search would give, not a different set.
 *
 * Once there is a printable set the sheets are drawn twice from the same component (`ClassVariantSheets`):
 * in the preview, and into `.print-root`, a portal on `document.body` that is not displayed on screen and is
 * the only thing displayed when printing (`classVariants.css`). «Print» is `window.print()`; the browser's own
 * dialog offers «Save as PDF».
 */

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  classVariantsEligibility,
  classVariantsRefusalText,
  classVariantsTierText,
  generateClassVariants,
  MIN_CLASS_VARIANTS,
  solveVariant,
  tierOf,
  variantGivens,
  variantStatementParts,
  type ClassVariant,
  type ClassVariantsRefusal,
  type ClassVariantsTask,
  type ClassVariantsTier,
} from '../tasks/classVariants';
import { Button, Callout, Field, Segmented, Switch } from './atoms';
import { ClassVariantSheets, type CardsPerPage, type SheetEntry } from './ClassVariantSheets';
import { Modal } from './Modals';
import { sceneFigureProjection } from './TaskFigurePreview';
import './classVariants.css';

export const CLASS_SIZE = { default: 30, min: 4, max: 40 } as const;
/** The search restarts this long after the last keystroke in the class-size field. */
const RESTART_DELAY_MS = 400;

type Search =
  | { phase: 'running'; accepted: number; target: number }
  | { phase: 'done'; tier: ClassVariantsTier; variants: ClassVariant[]; count: number }
  | { phase: 'refused'; code: ClassVariantsRefusal };

/** A class size typed into the field, or `null` when it is not a whole number in range. */
function parseClassSize(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text);
  return value >= CLASS_SIZE.min && value <= CLASS_SIZE.max ? value : null;
}

export function ClassVariantsModal({ task, title, onClose }: {
  task: ClassVariantsTask;
  /** The document's display title, printed over the answer key. */
  title: string;
  onClose: () => void;
}): ReactNode {
  const [sizeText, setSizeText] = useState(String(CLASS_SIZE.default));
  const [count, setCount] = useState<number>(CLASS_SIZE.default);
  const [withFigure, setWithFigure] = useState(true);
  const [perPage, setPerPage] = useState<`${CardsPerPage}`>('2');
  const [search, setSearch] = useState<Search>({ phase: 'running', accepted: 0, target: CLASS_SIZE.default });
  const stopRef = useRef<(() => void) | null>(null);
  const manualNumbers = useMemo(() => {
    const eligibility = classVariantsEligibility(task);
    return eligibility.ok && eligibility.manualNumbers;
  }, [task]);

  const sizeError = parseClassSize(sizeText) === null;
  useEffect(() => {
    const parsed = parseClassSize(sizeText);
    if (parsed === null || parsed === count) return undefined;
    const timer = setTimeout(() => setCount(parsed), RESTART_DELAY_MS);
    return () => clearTimeout(timer);
  }, [sizeText, count]);

  useEffect(() => {
    const controller = new AbortController();
    // `stopped`: the teacher asked to take what is found. `dropped`: the search is no longer wanted at all
    // (the size changed, the dialog closed) and nothing it reports is to be shown.
    const run = { stopped: false, dropped: false };
    stopRef.current = () => { run.stopped = true; controller.abort(); };
    setSearch({ phase: 'running', accepted: 0, target: count });
    void generateClassVariants(task, {
      count,
      signal: controller.signal,
      onProgress: (progress) => {
        if (!run.dropped) setSearch({ phase: 'running', accepted: progress.accepted, target: progress.target });
      },
    }).then((result) => {
      if (run.dropped) return;
      if (result.ok) {
        setSearch({ phase: 'done', tier: result.tier, variants: result.variants, count });
        return;
      }
      if (result.code === 'aborted') {
        if (!run.stopped) return;
        const variants = result.variants ?? [];
        const tier = tierOf(variants.length, count);
        setSearch(tier ? { phase: 'done', tier, variants, count } : { phase: 'refused', code: 'too-few' });
        return;
      }
      setSearch({ phase: 'refused', code: result.code });
    });
    return () => {
      run.dropped = true;
      controller.abort();
      stopRef.current = null;
    };
  }, [task, count]);

  const variants = search.phase === 'done' ? search.variants : null;
  // The statements, figures and answers are resolved once for the preview and for the print.
  const entries = useMemo<SheetEntry[]>(() => (variants ?? []).map((variant) => ({
    variant,
    parts: variantStatementParts(variant),
    drawing: sceneFigureProjection(variant.task.scene),
    givens: variantGivens(variant),
    answer: solveVariant(variant),
  })), [variants]);

  const sheets = search.phase === 'done' ? (
    <ClassVariantSheets
      entries={entries}
      count={search.count}
      perPage={Number(perPage) as CardsPerPage}
      withFigure={withFigure}
      title={title}
    />
  ) : null;

  const running = search.phase === 'running' ? search : null;
  const progressText = running ? tr("Подбираем варианты: найдено {{0}} из {{1}}", [running.accepted, running.target]) : '';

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
        <Switch checked={withFigure} onChange={setWithFigure} label={tr("Чертёж в условии")} />
        <div className="class-variants__layout">
          <span className="field__label">{tr("На листе A4")}</span>
          <Segmented
            value={perPage}
            onChange={setPerPage}
            ariaLabel={tr("На листе A4")}
            options={[
              { value: '2', label: tr("2 карточки") },
              { value: '4', label: tr("4 карточки") },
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
          {running.accepted >= MIN_CLASS_VARIANTS ? (
            <Button onClick={() => stopRef.current?.()}>{tr("Остановить и взять найденные")}</Button>
          ) : null}
        </div>
      ) : null}

      {search.phase === 'done' ? (
        <div className="class-variants__status">
          <Callout kind="success" live="polite">{classVariantsTierText(search.tier, search.variants.length, search.count)}</Callout>
        </div>
      ) : null}
      {search.phase === 'refused' ? (
        <div className="class-variants__status">
          <Callout kind="warning" live="polite">{classVariantsRefusalText(search.code)}</Callout>
        </div>
      ) : null}

      {sheets ? <div className="class-variants__preview" tabIndex={0} aria-label={tr("Предварительный просмотр карточек")}>{sheets}</div> : null}

      <div className="modal__footer class-variants__footer">
        <Button variant="primary" disabled={!sheets} onClick={() => window.print()}>{tr("Печать")}</Button>
        <Button onClick={onClose}>{tr("Закрыть")}</Button>
      </div>

      {sheets ? createPortal(<div className="print-root">{sheets}</div>, document.body) : null}
    </Modal>
  );
}
