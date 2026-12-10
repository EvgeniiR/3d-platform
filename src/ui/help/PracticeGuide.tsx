import { tr } from '../../i18n/messages';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import type { AppState } from '../../app/store';
import {
  practiceListChoice,
  type practiceNamedChoice,
  practiceNames,
  practiceTargetKey,
  PRACTICE_FIRST_STEP_REVEALED,
  PRACTICE_SECTION_BUILT,
  PRACTICE_SOLVE,
  PRACTICE_STEPS,
  PRACTICE_TASKBOOK,
  type PracticeWait,
} from '../../app/practice';
import { Button, Popover } from '../atoms';
import { ConfirmModal } from '../Modals';
import './practice.css';
import { ContextualGuidance } from './ContextualGuidance';
import { PracticeExitButton } from './PracticeExitButton';
import type { HelpTopicId } from './useHelpSession';

export interface PracticeControls {
  originalTitle: string;
  originalMeaningful: boolean;
  originalUnavailable: boolean;
  onReturn: () => void;
  onRestart: () => void;
  onAdopt: (state: AppState, replacing?: boolean) => void;
}
/** Either list the field may open answers to the same selector: the label is the field. */
const FIELD = {
  template: `[aria-label="${tr('Заготовка фигуры')}"]`,
  'projection-base': `[aria-label="${tr('Относительно чего строить чертёж')}"]`,
};
/** Which control answers the step, where the step is not one of the guided chapters' objects. */
const CONTROL_STEPS: Record<number, string> = {
  2: 'select-tool',
  5: 'unfold-tool',
  6: 'fold-tool',
  [PRACTICE_SECTION_BUILT]: 'net-tab',
  11: 'projection-tab',
  12: 'projection-base',
  13: 'projection-base',
  14: 'figure-tab',
  [PRACTICE_SOLVE]: 'solve-run',
  [PRACTICE_SOLVE + 1]: 'solution-step',
  [PRACTICE_FIRST_STEP_REVEALED]: 'answer-reveal',
};
/** What of the walkthrough is only reading the solution: its steps, its answer and its size. */
const READING = [
  '.walkthrough__nav button',
  '[data-practice-target="walkthrough-actions"]',
  '.steps--walkthrough button',
  '.steps-footer button',
  '.walkthrough__tools button:not(.walkthrough__exit)',
  '.step-remote button:not(.step-remote__exit)',
].join(',');
/** Once the lesson is over the way out of the card, and the way back into it, are free as well. */
const READING_AFTER = '.walkthrough__tools button,[data-practice-target="walkthrough-actions"],.step-remote button';
export function PracticeGuide({
  state,
  step,
  wait,
  active,
  feedback,
  namedChoice,
  onChooseNamed,
  controls,
  root,
  revealFigure,
  revealTask,
  onHelp,
}: {
  state: AppState;
  step: number;
  wait: PracticeWait | null;
  active: boolean;
  feedback: string | null;
  namedChoice: ReturnType<typeof practiceNamedChoice>;
  onChooseNamed: () => void;
  controls: PracticeControls;
  root: RefObject<HTMLDivElement | null>;
  revealFigure: (open: boolean) => void;
  /** The closing chapter starts in the “Problem” column, so the lesson asks for it. */
  revealTask: (open: boolean) => void;
  onHelp: (topic?: HelpTopicId) => void;
}): ReactNode {
  const [restart, setRestart] = useState(false);
  const [target, setTarget] = useState('');
  const namedSelectionStep = useRef<number | null>(null);
  const complete = step >= PRACTICE_STEPS;
  // On a wide screen the collection window does not cover the card, and one explanation
  // printed twice, three pixels apart, reads as a fault. The window owns the step while it
  // is open; the card keeps the orientation the window has no room for.
  const inWindow = target === 'library-list' || target === 'library-open';
  // The chapter that builds a section answers with objects on the drawing and with buttons
  // in the object's own properties, so the step alone does not say what is live: the
  // lesson does, in one place, and the panel only looks that control up.
  const waitKey = practiceTargetKey(wait);
  const names = practiceNames(state);
  const chapters = [
    tr('Фигура'),
    tr('Построение'),
    tr('Развёртка'),
    tr('Сечение'),
    tr('Виды чертежа'),
    tr('Оформление'),
    tr('Задачник'),
    tr('Решение'),
  ];
  // 1-based, in the order of `chapters`: the figure, the first two segments, the unfolding,
  // the section, the views, the display, the taskbook and the solution.
  const chapter = step === 0 ? 1 : step <= 4 ? 2 : step <= 6 ? 3 : step <= 9 ? 4 : step <= 14 ? 5 : step <= 16 ? 6 : step <= 18 ? 7 : 8;
  const DISPLAY_CHAPTER = 6;

  useEffect(() => {
    const app = root.current;
    if (!app || !active) return;
    app.dataset.practiceResult = step === 11 ? 'net' : step === 13 ? 'projection' : '';
    const cleanup = () => {
      app.querySelectorAll<HTMLElement>('[data-practice-gated]').forEach((el) => {
        el.inert = false;
        delete el.dataset.practiceGated;
        el.classList.remove('practice-unavailable');
      });
      app.querySelectorAll('.practice-target,.practice-region').forEach((el) => el.classList.remove('practice-target', 'practice-region'));
      app.querySelectorAll<HTMLOptionElement>('option[data-practice-disabled]').forEach((el) => {
        el.disabled = false;
        delete el.dataset.practiceDisabled;
      });
      app.querySelectorAll<HTMLOptionElement>('option[data-practice-wanted]').forEach((el) => {
        delete el.dataset.practiceWanted;
      });
    };
    const update = () => {
      cleanup();
      const has = (selector: string) =>
        [...app.querySelectorAll<HTMLElement>(selector)].find((element) => !element.closest('[hidden], [inert]')) ?? null;
      const key =
        step === 0
          ? has(FIELD.template)
            ? 'template'
            : 'figure-editor'
          : // A closed collection returns the chapter to its opening action, however it closed.
            step >= PRACTICE_TASKBOOK && step < PRACTICE_SOLVE
            ? !has('.tasks-workspace')
              ? 'library'
              : has('.school-task-preview__actions .btn')
                ? 'library-open'
                : 'library-list'
            : (waitKey ?? (CONTROL_STEPS[step] || (has('.display-settings') ? (step === 15 ? 'wireframe' : 'normal') : 'appearance')));
      setTarget(complete ? '' : key);
      const selectors: Record<string, string> = {
        'figure-editor': '[data-practice-target="figure-editor"]',
        template: FIELD.template,
        'draw-tool': `.tool[aria-label^="${tr('Построить отрезок')}"]`,
        'select-tool': `.tool[aria-label^="${tr('Выбрать')}"]`,
        // The same button under its two names: laying the figure out and folding it back.
        'unfold-tool': `.tool[aria-label^="${tr('Разложить фигуру на плоскость')}"]`,
        'fold-tool': `.tool[aria-label^="${tr('Сложить фигуру обратно')}"]`,
        'solve-run': '[data-practice-target="solve-run"]',
        'solution-step': '[data-practice-target="solution-step"]',
        'answer-reveal': '[data-practice-target="answer-reveal"]',
        // The actions of the chosen object are marked by the action's own id, so the
        // lesson names the construction and the panel needs no second list of selectors.
        midpoint: '[data-practice-target="midpoint"]',
        'intersect-lines': '[data-practice-target="intersect-lines"]',
        'section-pair': '[data-practice-target="section-pair"]',
        'net-tab': '.center-tabs__views [data-control-value="net"]',
        'projection-tab': '.center-tabs__views [data-control-value="projection"]',
        'figure-tab': '.center-tabs__views [data-control-value="figure"]',
        'projection-base': FIELD['projection-base'],
        appearance: '[data-practice-target="view-menu"]',
        wireframe: '[data-practice-target="wireframe"]',
        normal: '[data-practice-target="normal"]',
        library: '.practice-topbar [data-practice-target="library"]',
        'library-open': '.school-task-preview__actions .btn',
      };
      const toolStep = ['draw-tool', 'select-tool', 'unfold-tool', 'fold-tool'].includes(key);
      const current = complete
        ? null
        : (has(selectors[key] ?? '[data-no-target]') ?? (toolStep ? has('[data-practice-target="drawing-tools"]') : null));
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
      const besideChapter = (el: HTMLElement) =>
        Boolean(el.closest('.tasks-footer,.task-discussion')) ||
        el.matches('.school-task-preview > .btn') ||
        (Boolean(el.closest('.tasks-tabs,.tasks-source')) &&
          el.getAttribute('aria-selected') !== 'true' &&
          el.getAttribute('aria-pressed') !== 'true');
      app.querySelectorAll<HTMLElement>('button,input,select,textarea,summary,[contenteditable="true"],[role="button"]').forEach((el) => {
        // The top bar and open dialogs stay reachable, except where they carry this
        // lesson's own action: the taskbook button waits for its chapter.
        const always =
          el.closest('.practice-guide,.practice-callout') ||
          (Boolean(el.closest('.practice-topbar')) && (complete || !el.matches('[data-practice-target="library"]'))) ||
          (Boolean(el.closest('[role="dialog"]')) && !besideChapter(el)) ||
          el.matches('.net-panel .overlay-group button,.proj-panel .overlay-group button') ||
          // The two ways out of an unfinished construction — the segment with one end and
          // the request waiting for its second object — are always reachable: the way out
          // of a mistake may not itself be withheld.
          el.matches('[data-practice-target="cancel-segment"],[data-practice-target="capture-stop"]') ||
          el.matches('[data-practice-choice]') ||
          (toolStep && el.matches('[data-practice-target="drawing-tools"]')) ||
          // Its own chapter owns the appearance opener: the panel it opens is the step's
          // answer, and a teacher must be able to close it again and reopen it.
          ((chapter === DISPLAY_CHAPTER || complete) && el.matches('[data-practice-target="view-menu"]')) ||
          // The solution is read freely once its first step is open: the lesson names the press
          // that finishes it (the answer), not the order in which the class goes through the
          // rest. Leaving the card waits for the end of the lesson, and so does everything
          // else the card offers besides reading — the method, the route, the statement.
          (step > PRACTICE_SOLVE && el.matches(READING)) ||
          (complete && el.matches(`${READING_AFTER},[data-practice-target="solve-run"]`)) ||
          // The closing strip's own reference routes live in a popover outside the card.
          (complete && Boolean(el.closest('.practice-guide__next')));
        // `inert` has one owner per element. React owns it on the side columns (a closed
        // column is inert), and `cleanup` has just released everything the guide gated, so
        // an element that is inert now belongs to someone else. Gating either would make the
        // guide the one to release it later, switching the attribute off under its owner.
        if (el.inert || el.matches('.column')) return;
        if (el !== current && !always) {
          el.inert = true;
          el.dataset.practiceGated = 'true';
          el.classList.add('practice-unavailable');
        }
      });
      const taught = practiceListChoice(state, step)?.value;
      if (current instanceof HTMLSelectElement && taught !== undefined) {
        // A native list is drawn by the browser, so the taught choice is marked the only way
        // such a list can be marked from a page: the rest are disabled and it is coloured.
        // Where that marking does not survive the system's own popup, the field draws the
        // list itself and marks its rows there; this branch is then simply not the one.
        [...current.options].forEach((option) => {
          if (option.value === taught) option.dataset.practiceWanted = 'true';
          else if (!option.disabled && option.value !== current.value) {
            option.disabled = true;
            option.dataset.practiceDisabled = 'true';
          }
        });
      }
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(app, { childList: true, subtree: true });
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      cleanup();
      delete app.dataset.practiceResult;
    };
  }, [root, step, waitKey, complete, active]);
  useEffect(() => {
    if (!active) return;
    // A step answered by a button in the object's own properties needs the column that
    // holds them: on a narrow screen it is a drawer, and it covers the tool rail while it
    // is out — so it comes out for that press and goes back in for the next one.
    revealFigure(step === 0 || wait?.kind === 'action');
    revealTask(chapter === chapters.length);
    requestAnimationFrame(() => {
      const next = root.current?.querySelector('.practice-target');
      next?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      /**
       * In view is not the same as reachable. The solution's own controls stick to the
       * bottom of the task column and can stand exactly over the button the step names —
       * and a marked control that a press cannot reach is worse than an unmarked one. The
       * page is asked once, after the ordinary scroll, whether the press would land on it;
       * only when it would not does the column move the control to its middle.
       */
      if (next instanceof HTMLElement) {
        const box = next.getBoundingClientRect();
        const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (at && !next.contains(at)) next.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
      /**
       * A step that takes away the control the teacher was just using has to hand the
       * keyboard on. Valid focus is left alone — that is the rule for ordinary instruction
       * updates — but focus sitting on a gated control, or dropped to the page after its
       * holder disappeared, is a dead end: the appearance popover closes with the chapter,
       * and its opener belongs to the finished chapter, not to the next one.
       */
      const holder = document.activeElement;
      const stranded = !holder || holder === document.body || Boolean(holder.closest('[inert]'));
      // Explicit named selection removes its own button. Hand focus to the resulting
      // action even if the newly mounted inspector first focused its heading.
      const namedHandoff = namedSelectionStep.current === step && wait?.kind === 'action';
      if (namedHandoff) namedSelectionStep.current = null;
      if (stranded || namedHandoff) {
        const dialog = root.current?.querySelector('[role="dialog"]');
        const button =
          next instanceof HTMLElement ? next : root.current?.querySelector<HTMLElement>('[data-practice-target="name-object"]');
        const destination = dialog && !dialog.contains(button ?? null) ? dialog.querySelector<HTMLElement>('.practice-exit') : button;
        destination?.focus({ preventScroll: true });
      }
    });
  }, [step, target, waitKey, active]);
  return (
    <>
      <section
        className="practice-guide"
        aria-label={tr('Практическое знакомство')}
        data-phase={complete ? 'complete' : step}
        data-named-choice={namedChoice ? 'true' : undefined}
      >
        <div className="practice-guide__progress">
          <span className="practice-guide__eyebrow">{tr('Знакомство · {{0}} из {{1}}', [chapter, chapters.length])}</span>
          <ol className="practice-guide__chapters" aria-label={tr('Этапы знакомства')}>
            {chapters.map((title, index) => (
              <li
                key={title}
                aria-label={title}
                className={complete || index < chapter - 1 ? 'is-done' : ''}
                aria-current={!complete && index === chapter - 1 ? 'step' : undefined}
              >
                <span aria-hidden="true">{complete || index < chapter - 1 ? '✓' : index + 1}</span>
                <span>{title}</span>
              </li>
            ))}
          </ol>
        </div>
        {complete ? (
          <div className="practice-guide__completion">
            <h2>
              <span className="practice-guide__success" aria-hidden="true">
                ✓
              </span>
              {tr('Знакомство завершено')}
            </h2>
            <p>{tr('Ответ открыт. Можно продолжить разбор здесь или перейти в рабочую область со всеми инструментами.')}</p>
            <div className="practice-guide__actions">
              <Button variant="primary" onClick={() => (controls.originalMeaningful ? controls.onReturn() : controls.onAdopt(state))}>
                {controls.originalMeaningful ? tr('Вернуться к своей работе') : tr('Открыть задачу в рабочей области')}
              </Button>
              {/* The chapter taught how to take a ready exercise; a teacher who already had work
              of their own should not have to find the same card a second time. */}
              {controls.originalMeaningful ? (
                <Button onClick={() => controls.onAdopt(state, true)}>{tr('Взять эту задачу в работу')}</Button>
              ) : null}
              {/* Where the lesson stops. Solving it has just shown, so the route out of it is
              the one thing it did not: a task of the teacher's own, over their own figure. */}
              <Popover
                label={
                  <>
                    {tr('Что дальше?')}
                    <span aria-hidden="true"> ▾</span>
                  </>
                }
                placement="below"
              >
                <div className="practice-guide__next">
                  <button className="help-link" onClick={() => onHelp('solve')}>
                    {tr('Как задать свою задачу →')}
                  </button>
                  <button className="help-link" onClick={() => onHelp('build')}>
                    {tr('Что ещё строится на фигуре →')}
                  </button>
                  <button className="help-link" onClick={() => onHelp('save')}>
                    {tr('Как сохранить и разобрать →')}
                  </button>
                </div>
              </Popover>
              <Button variant="ghost" onClick={() => setRestart(true)}>
                {tr('Начать заново')}
              </Button>
            </div>
            <p className="practice-guide__save-note">
              {controls.originalMeaningful
                ? tr('Ваша задача «{{0}}» осталась на месте. Прежде чем заменить её, площадка спросит.', [controls.originalTitle])
                : tr('В рабочей области задачу можно сохранить кнопкой «Сохранить».')}
            </p>
          </div>
        ) : inWindow ? null : (
          <ContextualGuidance
            root={root}
            step={step}
            target={target}
            first={state.pendingSegmentStart}
            names={names}
            feedback={feedback}
            active={active}
          />
        )}
        {complete ? null : (
          <div className="practice-guide__footer">
            {namedChoice ? (
              <Button
                practiceTarget="name-object"
                onClick={() => {
                  if (wait?.kind === 'line' && wait.role === 'object') namedSelectionStep.current = step;
                  onChooseNamed();
                }}
              >
                {tr('Выбрать {{0}} по имени', [namedChoice.name])}
              </Button>
            ) : (
              <span>{tr('Нужная кнопка, поле или объект выделены цветом')}</span>
            )}
            <button className="help-link" onClick={() => setRestart(true)}>
              {tr('Начать заново')}
            </button>
          </div>
        )}
      </section>
      {restart ? (
        <ConfirmModal
          title={tr('Начать знакомство заново?')}
          consequence={tr(
            'Знакомство начнётся с первого шага. Всё, что вы сделали в учебном примере, будет удалено; вернуть это нельзя. Ваша работа останется без изменений.',
          )}
          undoable={false}
          confirmLabel={tr('Начать заново')}
          onConfirm={controls.onRestart}
          onClose={() => setRestart(false)}
          headerActions={
            <PracticeExitButton
              onExit={() => {
                setRestart(false);
                controls.onReturn();
              }}
            />
          }
        />
      ) : null}
    </>
  );
}
