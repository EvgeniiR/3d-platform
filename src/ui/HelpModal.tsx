import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Modal } from './Modals';
import { IntroDrawing } from './help/IntroDrawing';
import { ReferenceTopic } from './help/HelpReference';
import { HelpSessionContext } from './help/HelpPrimitives';
import { HELP_TOPICS, type HelpTopicId, type HelpSession, useHelpSession } from './help/useHelpSession';
import './help/help.css';

export { HELP_TOPICS, type HelpTopicId } from './help/useHelpSession';

export function HelpModal({ onClose, onTry, initialTopic = 'start', session: suppliedSession, practiceActive = false, hasPractice = false }: {
  onClose: () => void; onTry?: () => void; initialTopic?: HelpTopicId; session?: HelpSession;
  practiceActive?: boolean; hasPractice?: boolean;
}): ReactNode {
  const localSession = useHelpSession(initialTopic);
  const session = suppliedSession ?? localSession;
  const { topic, returnToStart } = session;
  const [topicsExpanded, setTopicsExpanded] = useState(false);
  const articleRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const focusArticleAfterRoute = useRef(false);
  const current = HELP_TOPICS.find((item) => item.id === topic)!;
  const scrollKey = topic;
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
  }, [scrollKey, session.scroll]);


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
          {!(practiceActive && topic === 'start' && onTry) ? <button type="button" className="help-link help-navigation__exit" onClick={onClose}>{practiceActive ? 'Продолжить знакомство' : 'Вернуться к работе'}</button> : null}
        </aside>
        <div className="help-content">
          <div ref={articleRef} className="help-article" role="tabpanel" id={`help-panel-${topic}`}
            aria-labelledby={`help-tab-${topic}`} tabIndex={0}
            onScroll={(event) => { session.scroll.current[scrollKey] = event.currentTarget.scrollTop; }}>
            {returnToStart && topic !== 'start' ? <button type="button" className="help-link help-return"
              onClick={() => { focusArticleAfterRoute.current = true; session.selectTopic('start'); }}>
              ← Вернуться к знакомству
            </button> : null}
            {topic === 'start' ? <div className="help-start">
              <div className="help-start__hero">
                <div className="help-start__copy">
                  <p className="help-start__eyebrow">Попробуйте вместе с подсказками</p>
                  <h3>Первый чертёж для урока</h3>
                  <p className="help-lead">Проведите диагональ грани, постройте сечение параллелепипеда, рассмотрите чертёж на развёртке и проекции. В конце откройте готовую задачу из задачника и решите её — с шагами и скрытым до времени ответом.</p>
                  <p className="help-start__meta">Около 10 минут · Мышь или касание</p>
                  {onTry ? <button type="button" className="help-button help-button--primary" onClick={onTry}>{practiceActive || hasPractice ? 'Продолжить знакомство' : 'Начать знакомство'}</button> : null}
                  <p className="help-start__safety">{practiceActive || hasPractice
                    ? 'Продолжите с того места, где остановились. Ваша работа осталась на месте.'
                    : 'Учебный пример откроется отдельно. Ваша работа останется на месте.'} Пример доступен до перезагрузки страницы.</p>
                  <p className="help-small">В веб-версии площадка считает дневные итоги действий и уникальных посетителей: случайная отметка хранится в браузере, а на сервере остаются только её хэш, страна и регион на срок до 90 дней. Страна и регион определяются по IP-адресу, сам адрес не сохраняется; cookie и учётная запись в статистику не попадают. Офлайн-версия ничего не отправляет.</p>
                </div>
                <figure className="help-start__visual help-lesson-visual">
                  <IntroDrawing />
                  <figcaption>Это сечение вы построите сами — так, как его строят у доски: по следу секущей плоскости в точке N.</figcaption>
                </figure>
              </div>
              <p className="help-start__orientation">В рабочем окне слева — «Построение», в центре — чертёж, справа — «Задача и решение». Закрытые панели открываются одноимёнными кнопками над чертежом.</p>
              <h4>Что пригодится дальше</h4>
              <div className="help-start__routes">
                <button type="button" className="help-start__route" aria-label="Построить и изменить" onClick={() => reference('build')}>
                  <strong>Построить и изменить</strong>
                  <span>Добавьте середину ребра, соедините точки и задайте размеры.</span>
                </button>
                <button type="button" className="help-start__route" aria-label="Задать и решить задачу" onClick={() => reference('solve')}>
                  <strong>Задать и решить задачу</strong>
                  <span>Выберите вопрос и раскрывайте шаги решения вместе с классом.</span>
                </button>
                <button type="button" className="help-start__route" aria-label="Сохранить и показать" onClick={() => reference('save')}>
                  <strong>Сохранить и показать</strong>
                  <span>Сохраните подготовку к уроку и откройте её на доске.</span>
                </button>
              </div>
            </div> : <><h3>{current.title}</h3><ReferenceTopic key={topic} topic={topic} reference={reference} /></>}
          </div>

        </div>
      </div>
    </HelpSessionContext.Provider>
  </Modal>;
}
