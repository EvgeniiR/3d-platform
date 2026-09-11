import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Modal } from './Modals';
import { GuideStep, STEPS } from './help/HelpLesson';
import { ReferenceTopic } from './help/HelpReference';
import { HelpSessionContext } from './help/HelpPrimitives';
import { HELP_TOPICS, type HelpTopicId, type HelpSession, useHelpSession } from './help/useHelpSession';
import './help/help.css';

export { HELP_TOPICS, type HelpTopicId } from './help/useHelpSession';

export function HelpModal({ onClose, onTry, initialTopic = 'start', session: suppliedSession }: {
  onClose: () => void; onTry?: () => void; initialTopic?: HelpTopicId; session?: HelpSession;
}): ReactNode {
  const localSession = useHelpSession(initialTopic);
  const session = suppliedSession ?? localSession;
  const { topic, step, returnStep, setStep, setTopic, setReturnStep } = session;
  const [topicsExpanded, setTopicsExpanded] = useState(false);
  const articleRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const focusArticleAfterRoute = useRef(false);
  const current = HELP_TOPICS.find((item) => item.id === topic)!;
  const scrollKey = topic === 'start' ? `start:${step}` : topic;
  const reference = (id: HelpTopicId) => { focusArticleAfterRoute.current = true; session.reference(id); };
  const selectTopic = (id: HelpTopicId) => {
    if (topicsExpanded) {
      focusArticleAfterRoute.current = true;
      articleRef.current?.focus({ preventScroll: true });
    }
    session.selectTopic(id); setTopicsExpanded(false);
  };
  useLayoutEffect(() => {
    if (articleRef.current) articleRef.current.scrollTop = session.scroll.current[scrollKey] ?? 0;
    if (focusArticleAfterRoute.current) {
      articleRef.current?.focus({ preventScroll: true });
      focusArticleAfterRoute.current = false;
    }
  }, [scrollKey, session.scroll, session.navigationRevision]);
  const moveStep = session.moveStep;

  return <Modal title="Как работать с площадкой" className="modal--help" closeText="Закрыть" onClose={onClose}>
    <HelpSessionContext.Provider value={session}>
      <div className="help-shell">
        <aside className={`help-navigation${topicsExpanded ? ' is-expanded' : ''}`}>
          <button className="help-topic-toggle help-button" type="button" aria-expanded={topicsExpanded}
            aria-controls="help-topics" onClick={() => setTopicsExpanded(!topicsExpanded)}>Разделы справки · {current.title}</button>
          <div id="help-topics" ref={tabsRef} className="help-navigation__tabs" role="tablist" aria-label="Темы справки" aria-orientation="vertical"
            onKeyDown={(event) => {
              const index = HELP_TOPICS.findIndex((item) => item.id === topic);
              const delta = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1
                : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
              const next = delta ? (index + delta + HELP_TOPICS.length) % HELP_TOPICS.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? HELP_TOPICS.length - 1 : -1;
              if (next < 0) return;
              event.preventDefault(); event.stopPropagation();
              session.selectTopic(HELP_TOPICS[next].id);
              tabsRef.current?.querySelector<HTMLButtonElement>(`#help-tab-${HELP_TOPICS[next].id}`)?.focus();
            }}>
            {HELP_TOPICS.map((item, index) => <div className="help-navigation__item" key={item.id} role="presentation">
              {index === 0 || index === 1 ? <p className="help-navigation__label">{index === 0 ? 'Знакомство' : 'Справочник'}</p> : null}
              <button id={`help-tab-${item.id}`} className={`help-navigation__tab${item.id === topic ? ' is-active' : ''}`}
                type="button" role="tab" aria-selected={item.id === topic} aria-controls={`help-panel-${item.id}`}
                tabIndex={item.id === topic ? 0 : -1} onClick={() => selectTopic(item.id)}>
                <span className="help-navigation__title">{item.title}</span>
              </button>
            </div>)}
          </div>
          <button type="button" className="help-link help-navigation__exit" onClick={onClose}>Вернуться к работе</button>
        </aside>
        <div className="help-content">
          <div ref={articleRef} className="help-article" role="tabpanel" id={`help-panel-${topic}`}
            aria-labelledby={`help-tab-${topic}`} tabIndex={0}
            onScroll={(event) => { session.scroll.current[scrollKey] = event.currentTarget.scrollTop; }}>
            {returnStep !== null && topic !== 'start' ? <button type="button" className="help-link help-return"
              onClick={() => { focusArticleAfterRoute.current = true; setStep(returnStep); setTopic('start'); setReturnStep(null); }}>
              ← Вернуться к шагу {returnStep + 1}
            </button> : null}
            {topic === 'start' ? <>
              <div className="help-lesson-heading"><h3>{STEPS[step].title}</h3><button type="button" className="help-link" onClick={session.restart}>К первому шагу</button></div>
              <p className="help-lead">Дан куб с ребром 4. M — середина AB. Найдём расстояние от точки M до прямой CC₁.</p>
              <div className="help-step-map" role="group" aria-label="Шаги первого урока">
                {STEPS.map((item, index) => <button type="button" key={item.title} onClick={() => moveStep(index)}
                  aria-label={`Шаг ${index + 1}: ${item.title}`} aria-current={step === index ? 'step' : undefined}>
                  <span>{index + 1}</span><span>{item.short}</span>
                </button>)}
              </div>
              <p className="help-small help-demo-note">Пример экрана. Кнопки на иллюстрациях не меняют вашу задачу.</p>
              <GuideStep step={step} reference={reference} />
            </> : <><h3>{current.title}</h3><ReferenceTopic key={topic} topic={topic} reference={reference} /></>}
          </div>
          {topic === 'start' ? <footer className="help-footer">
            <span className="help-footer__progress" aria-live="polite">Шаг {step + 1} из {STEPS.length}</span>
            {onTry ? <button type="button" className="help-button help-button--primary" onClick={onTry}>Попробовать с подсказкой</button> : null}
            <div className="help-footer__actions">
              <button type="button" className="help-button" disabled={step === 0} onClick={() => moveStep(step - 1)}>Назад</button>
              <button type="button" className="help-button" onClick={() => step === STEPS.length - 1 ? onClose() : moveStep(step + 1)}>{step === STEPS.length - 1 ? 'К работе' : 'Далее →'}</button>
            </div>
          </footer> : null}
        </div>
      </div>
    </HelpSessionContext.Provider>
  </Modal>;
}
