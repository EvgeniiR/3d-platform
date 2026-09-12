import { type ReactNode, type RefObject, useEffect, useState } from 'react';
import type { AppState } from '../../app/store';
import { Button } from '../atoms';
import { ConfirmModal } from '../Modals';
import './practice.css';
import { ContextualGuidance } from './ContextualGuidance';
import type { HelpTopicId } from './useHelpSession';

export interface PracticeControls {
  originalTitle: string; originalMeaningful: boolean; originalUnavailable: boolean;
  onReturn: () => void; onRestart: () => void; onAdopt: (state: AppState) => void;
}
export function PracticeGuide({ state, step, active, feedback, controls, root, revealFigure, onHelp }: {
  state: AppState; step: number; active: boolean; feedback: string | null; controls: PracticeControls; root: RefObject<HTMLDivElement | null>;
  revealFigure: (open: boolean) => void; onHelp: (topic?: HelpTopicId) => void;
}): ReactNode {
  const [restart, setRestart] = useState(false);
  const [target, setTarget] = useState('');
  const complete = step >= 9;
  const drawing = step === 1 && state.mode === 'draw';
  const chapter = step === 0 ? 1 : step <= 2 ? 2 : step <= 6 ? 3 : 4;
  const chapters = ['Фигура', 'Построение', 'Виды чертежа', 'Оформление'];

  useEffect(() => {
    const app = root.current;
    if (!app || !active) return;
    app.dataset.practiceResult = step === 4 ? 'net' : step === 6 ? 'projection' : '';
    const cleanup = () => {
      app.querySelectorAll<HTMLElement>('[data-practice-gated]').forEach((el) => { el.inert = false; delete el.dataset.practiceGated; el.classList.remove('practice-unavailable'); });
      app.querySelectorAll('.practice-target').forEach((el) => el.classList.remove('practice-target'));
      app.querySelectorAll<HTMLOptionElement>('option[data-practice-disabled]').forEach((el) => { el.disabled = false; delete el.dataset.practiceDisabled; });
    };
    const update = () => {
      cleanup();
      const has = (selector: string) => app.querySelector(selector);
      const key = step === 0 ? has('select[aria-label="Шаблон многогранника"]') ? 'template' : 'figure-editor'
        : step === 1 ? drawing ? 'endpoint' : 'draw-tool'
        : ['','', 'select-tool', 'net-tab', 'projection-tab', 'projection-base', 'figure-tab'][step]
          || (has('.display-settings') ? step === 7 ? 'wireframe' : 'normal' : 'appearance');
      setTarget(complete ? '' : key);
      const selectors: Record<string, string> = {
        'figure-editor': '[data-practice-target="figure-editor"]', template: 'select[aria-label="Шаблон многогранника"]',
        'draw-tool': '.tool[aria-label^="Построить отрезок"]', 'select-tool': '.tool[aria-label^="Выбрать —"]',
        'net-tab': '.center-tabs__views [data-control-value="net"]', 'projection-tab': '.center-tabs__views [data-control-value="projection"]',
        'figure-tab': '.center-tabs__views [data-control-value="figure"]', 'projection-base': 'select[aria-label="Относительно чего строить чертёж"]',
        appearance: '.center-status .popover__button', wireframe: '[data-practice-target="wireframe"]', normal: '[data-practice-target="normal"]',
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
      app.querySelectorAll<HTMLElement>('button,input,select,textarea,summary,[contenteditable="true"],[role="button"]').forEach((el) => {
        const always = el.closest('.practice-guide,.practice-callout,.practice-topbar,[role="dialog"],.center-tabs__camera')
          || el.matches('.net-panel .overlay-group button,.proj-panel .overlay-group button')
          || el.matches('[data-practice-target="cancel-segment"]')
          || ((step === 7 || step === 8 || complete) && el.matches('.center-status .popover__button'));
        if (el !== current && !always) { el.inert = true; el.dataset.practiceGated = 'true'; el.classList.add('practice-unavailable'); }
      });
      if (current instanceof HTMLSelectElement) {
        const wanted = step === 0 ? 'box' : 'v:A';
        [...current.options].forEach((option) => { if (!option.disabled && option.value !== wanted && option.value !== current.value) { option.disabled = true; option.dataset.practiceDisabled = 'true'; } });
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
    requestAnimationFrame(() => root.current?.querySelector('.practice-target')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }, [step, target, active]);
  return <>
    <section className="practice-guide" aria-label="Практическое знакомство" data-phase={complete ? 'complete' : step}>
      <div className="practice-guide__progress">
        <span className="practice-guide__eyebrow">{complete ? 'Знакомство завершено' : `Знакомство · ${chapter} из 4`}</span>
        <ol className="practice-guide__chapters" aria-label="Этапы знакомства">
          {chapters.map((title, index) => <li key={title} aria-label={title} className={complete || index < chapter - 1 ? 'is-done' : ''} aria-current={!complete && index === chapter - 1 ? 'step' : undefined}>
            <span aria-hidden="true">{complete || index < chapter - 1 ? '✓' : index + 1}</span><span>{title}</span>
          </li>)}
        </ol>
      </div>
      {complete ? <div className="practice-guide__completion">
        <div className="practice-guide__success" aria-hidden="true">✓</div>
        <h2>Первый чертёж готов</h2>
        <p>Вы выбрали фигуру, провели диагональ и рассмотрели её на развёртке и проекции.</p>
        <Button variant="primary" onClick={() => controls.originalMeaningful ? controls.onReturn() : controls.onAdopt(state)}>{controls.originalMeaningful ? 'Вернуться к своей работе' : 'Продолжить работу с этим примером'}</Button>
        <p className="practice-guide__save-note">{controls.originalMeaningful ? `Ваша задача «${controls.originalTitle}» осталась на месте.` : 'Пример станет вашей рабочей сценой. Чтобы оставить его в библиотеке, нажмите «Сохранить».'}</p>
        <div className="practice-guide__next">
          <span>Дальше — со справкой</span>
          <button className="help-link" onClick={() => onHelp('solve')}>Как задать и решить задачу →</button>
          <button className="help-link" onClick={() => onHelp('save')}>Как сохранить и показать →</button>
        </div>
      </div> : <ContextualGuidance root={root} step={step} target={target} first={state.pendingSegmentStart} feedback={feedback} active={active} />}
      <div className="practice-guide__footer">
        {!complete ? <span>Нужная кнопка, поле или точка выделена</span> : null}
        <button className="help-link" onClick={() => setRestart(true)}>Начать заново</button>
      </div>
    </section>
    {restart ? <ConfirmModal title="Начать знакомство заново?" consequence="Знакомство начнётся с первого шага. Построения в учебном примере будут удалены; восстановить их нельзя. Ваша работа останется без изменений." undoable={false} confirmLabel="Начать заново" onConfirm={controls.onRestart} onClose={() => setRestart(false)} /> : null}
  </>;
}
