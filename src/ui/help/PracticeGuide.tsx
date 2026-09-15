import { type ReactNode, type RefObject, useEffect, useState } from 'react';
import type { AppState } from '../../app/store';
import { practiceListChoice, PRACTICE_STEPS, PRACTICE_TASKBOOK } from '../../app/practice';
import { statementText } from '../../tasks/statement';
import { Button } from '../atoms';
import { ConfirmModal } from '../Modals';
import './practice.css';
import { ContextualGuidance } from './ContextualGuidance';
import type { HelpTopicId } from './useHelpSession';

export interface PracticeControls {
  originalTitle: string; originalMeaningful: boolean; originalUnavailable: boolean;
  onReturn: () => void; onRestart: () => void; onAdopt: (state: AppState, replacing?: boolean) => void;
}
/** Either list the field may open answers to the same selector: the label is the field. */
const FIELD = { template: '[aria-label="Шаблон многогранника"]', 'projection-base': '[aria-label="Относительно чего строить чертёж"]' };
export function PracticeGuide({ state, step, active, feedback, controls, root, revealFigure, onHelp }: {
  state: AppState; step: number; active: boolean; feedback: string | null; controls: PracticeControls; root: RefObject<HTMLDivElement | null>;
  revealFigure: (open: boolean) => void; onHelp: (topic?: HelpTopicId) => void;
}): ReactNode {
  const [restart, setRestart] = useState(false);
  const [target, setTarget] = useState('');
  const complete = step >= PRACTICE_STEPS;
  // On a wide screen the collection window does not cover the card, and one explanation
  // printed twice, three pixels apart, reads as a fault. The window owns the step while it
  // is open; the card keeps the orientation the window has no room for.
  const inWindow = target === 'library-list' || target === 'library-open';
  const drawing = step === 1 && state.mode === 'draw';
  const chapter = step === 0 ? 1 : step <= 2 ? 2 : step <= 6 ? 3 : step <= 8 ? 4 : 5;
  const chapters = ['Фигура', 'Построение', 'Виды чертежа', 'Оформление', 'Задачник'];

  useEffect(() => {
    const app = root.current;
    if (!app || !active) return;
    app.dataset.practiceResult = step === 4 ? 'net' : step === 6 ? 'projection' : '';
    const cleanup = () => {
      app.querySelectorAll<HTMLElement>('[data-practice-gated]').forEach((el) => { el.inert = false; delete el.dataset.practiceGated; el.classList.remove('practice-unavailable'); });
      app.querySelectorAll('.practice-target,.practice-region').forEach((el) => el.classList.remove('practice-target', 'practice-region'));
      app.querySelectorAll<HTMLOptionElement>('option[data-practice-disabled]').forEach((el) => { el.disabled = false; delete el.dataset.practiceDisabled; });
      app.querySelectorAll<HTMLOptionElement>('option[data-practice-wanted]').forEach((el) => { delete el.dataset.practiceWanted; });
    };
    const update = () => {
      cleanup();
      const has = (selector: string) => app.querySelector(selector);
      const key = step === 0 ? has(FIELD.template) ? 'template' : 'figure-editor'
        : step === 1 ? drawing ? 'endpoint' : 'draw-tool'
        // A closed collection returns the chapter to its opening action, however it closed.
        : step >= PRACTICE_TASKBOOK ? !has('.tasks-workspace') ? 'library' : has('.school-task-preview__actions .btn') ? 'library-open' : 'library-list'
        : ['','', 'select-tool', 'net-tab', 'projection-tab', 'projection-base', 'figure-tab'][step]
          || (has('.display-settings') ? step === 7 ? 'wireframe' : 'normal' : 'appearance');
      setTarget(complete ? '' : key);
      const selectors: Record<string, string> = {
        'figure-editor': '[data-practice-target="figure-editor"]', template: FIELD.template,
        'draw-tool': '.tool[aria-label^="Построить отрезок"]', 'select-tool': '.tool[aria-label^="Выбрать —"]',
        'net-tab': '.center-tabs__views [data-control-value="net"]', 'projection-tab': '.center-tabs__views [data-control-value="projection"]',
        'figure-tab': '.center-tabs__views [data-control-value="figure"]', 'projection-base': FIELD['projection-base'],
        appearance: '.center-status .popover__button', wireframe: '[data-practice-target="wireframe"]', normal: '[data-practice-target="normal"]',
        library: '.practice-topbar [data-practice-target="library"]', 'library-open': '.school-task-preview__actions .btn',
      };
      const panel = app.querySelector<HTMLElement>('.center-status .popover__panel');
      const opener = app.querySelector('.center-status .popover__button');
      const tabs = app.querySelector('.center-tabs');
      if (panel && opener && tabs) {
        panel.style.maxHeight = `${Math.max(120, opener.getBoundingClientRect().top - tabs.getBoundingClientRect().bottom - 20)}px`;
        panel.style.overflowY = 'auto';
      }
      const current = complete ? null : has(selectors[key] ?? '[data-no-target]');
      current?.classList.add('practice-target');
      // Choosing an exercise has no single next control, so the mark goes on the cards
      // themselves — all of them, because any one of them answers the step. A frame around
      // the scrolling list would be cut in half by its own scrolling, and once the choice is
      // made the solid ring on «Открыть задачу» is the only cue left.
      if (key === 'library-list') has('.tasks-browser__list')?.classList.add('practice-region');
      /**
       * The collection window lends the chapter its own browsing — the exercises, their
       * search and filters, the statement and «Открыть задачу» — and withholds what leads
       * out of the lesson: the other destinations, teacher publications, file actions and
       * the discussion behind a sign-in. The destination the teacher is already in stays
       * lit: it says where they are, and pressing it changes nothing.
       */
      const besideChapter = (el: HTMLElement) => Boolean(el.closest('.tasks-footer,.task-discussion'))
        || (Boolean(el.closest('.tasks-tabs,.tasks-segmented')) && el.getAttribute('aria-selected') !== 'true' && el.getAttribute('aria-pressed') !== 'true');
      app.querySelectorAll<HTMLElement>('button,input,select,textarea,summary,[contenteditable="true"],[role="button"]').forEach((el) => {
        // The top bar and open dialogs stay reachable, except where they carry this
        // lesson's own action: the taskbook button waits for its chapter.
        const always = el.closest('.practice-guide,.practice-callout,.center-tabs__camera')
          || (Boolean(el.closest('.practice-topbar')) && (complete || !el.matches('[data-practice-target="library"]')))
          || (Boolean(el.closest('[role="dialog"]')) && !besideChapter(el))
          || el.matches('.net-panel .overlay-group button,.proj-panel .overlay-group button')
          || el.matches('[data-practice-target="cancel-segment"]')
          || el.matches('[data-practice-choice]')
          || ((step === 7 || step === 8 || complete) && el.matches('.center-status .popover__button'));
        if (el !== current && !always) { el.inert = true; el.dataset.practiceGated = 'true'; el.classList.add('practice-unavailable'); }
      });
      const taught = practiceListChoice(step)?.value;
      if (current instanceof HTMLSelectElement && taught !== undefined) {
        // A native list is drawn by the browser, so the taught choice is marked the only way
        // such a list can be marked from a page: the rest are disabled and it is coloured.
        // Where that marking does not survive the system's own popup, the field draws the
        // list itself and marks its rows there; this branch is then simply not the one.
        [...current.options].forEach((option) => {
          if (option.value === taught) option.dataset.practiceWanted = 'true';
          else if (!option.disabled && option.value !== current.value) { option.disabled = true; option.dataset.practiceDisabled = 'true'; }
        });
      }
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(app, { childList: true, subtree: true });
    window.addEventListener('resize', update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); cleanup(); delete app.dataset.practiceResult; };
  }, [root, step, drawing, complete, active]);
  useEffect(() => {
    if (!active) return;
    revealFigure(step === 0);
    requestAnimationFrame(() => {
      const next = root.current?.querySelector('.practice-target');
      next?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      /**
       * A step that takes away the control the teacher was just using has to hand the
       * keyboard on. Valid focus is left alone — that is the rule for ordinary instruction
       * updates — but focus sitting on a gated control, or dropped to the page after its
       * holder disappeared, is a dead end: the appearance popover closes with the chapter,
       * and its opener belongs to the finished chapter, not to the next one.
       */
      const holder = document.activeElement;
      const stranded = !holder || holder === document.body || Boolean(holder.closest('[inert]'));
      if (stranded && next instanceof HTMLElement) next.focus({ preventScroll: true });
    });
  }, [step, target, active]);
  return <>
    <section className="practice-guide" aria-label="Практическое знакомство" data-phase={complete ? 'complete' : step}>
      <div className="practice-guide__progress">
        <span className="practice-guide__eyebrow">{complete ? 'Знакомство завершено' : `Знакомство · ${chapter} из ${chapters.length}`}</span>
        <ol className="practice-guide__chapters" aria-label="Этапы знакомства">
          {chapters.map((title, index) => <li key={title} aria-label={title} className={complete || index < chapter - 1 ? 'is-done' : ''} aria-current={!complete && index === chapter - 1 ? 'step' : undefined}>
            <span aria-hidden="true">{complete || index < chapter - 1 ? '✓' : index + 1}</span><span>{title}</span>
          </li>)}
        </ol>
      </div>
      {complete ? <div className="practice-guide__completion">
        <div className="practice-guide__success" aria-hidden="true">✓</div>
        <h2>Готовая задача открыта</h2>
        <p>Вы провели диагональ, сравнили её на развёртке и проекции, выбрали вид для класса. На доске — задача из задачника: «{state.scene.title}».</p>
        {/* The statement is the only visible trace of the opened task: in the temporary
            lesson the introduction itself occupies the «Задача и решение» column. */}
        <div className="practice-guide__statement">
          <span>Условие задачи — в вашей работе его покажет колонка «Задача и решение».</span>
          <p>{statementText(state)}</p>
        </div>
        <div className="practice-guide__actions">
          <Button variant="primary" onClick={() => controls.originalMeaningful ? controls.onReturn() : controls.onAdopt(state)}>{controls.originalMeaningful ? 'Вернуться к своей работе' : 'Продолжить работу с этой задачей'}</Button>
          {/* The chapter taught how to take a ready exercise; a teacher who already had work
              of their own should not have to find the same card a second time. */}
          {controls.originalMeaningful ? <Button onClick={() => controls.onAdopt(state, true)}>Взять эту задачу в работу</Button> : null}
        </div>
        <p className="practice-guide__save-note">{controls.originalMeaningful ? `Ваша задача «${controls.originalTitle}» осталась на месте. Прежде чем заменить её, площадка спросит.` : 'Задача станет вашей рабочей сценой. Нажмите «Сохранить», чтобы вернуться к ней на следующем уроке.'}</p>
        <div className="practice-guide__next">
          <span>Дальше — со справкой</span>
          <button className="help-link" onClick={() => onHelp('solve')}>Как задать и решить задачу →</button>
          <button className="help-link" onClick={() => onHelp('save')}>Как сохранить и показать →</button>
        </div>
      </div> : inWindow ? null : <ContextualGuidance root={root} step={step} target={target} first={state.pendingSegmentStart} feedback={feedback} active={active} />}
      <div className="practice-guide__footer">
        {!complete ? <span>Нужная кнопка, поле или точка выделена</span> : null}
        <button className="help-link" onClick={() => setRestart(true)}>Начать заново</button>
      </div>
    </section>
    {restart ? <ConfirmModal title="Начать знакомство заново?" consequence="Знакомство начнётся с первого шага. Всё, что вы сделали в учебном примере, будет удалено; вернуть это нельзя. Ваша работа останется без изменений." undoable={false} confirmLabel="Начать заново" onConfirm={controls.onRestart} onClose={() => setRestart(false)} /> : null}
  </>;
}
