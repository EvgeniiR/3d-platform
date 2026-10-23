import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ExplorationSnapshot } from '../../app/explorationService';
import { tr } from '../../i18n/messages';
import type { ApqExplorationLanguage, ExplorationLanguage, ExplorationNextChoice, ExplorationView } from '../../solve/exploration/types';
import { Button, Callout, Formula } from '../atoms';
import { Modal } from '../Modals';
import {
  explorationActionText,
  explorationChoiceHint,
  explorationPerformText,
  explorationPresentationReady,
  explorationQuantityText,
} from './presentation';
import './exploration.css';

export interface ExplorationCardProps<L extends ExplorationLanguage = ApqExplorationLanguage> {
  statement?: ReactNode;
  collapsed?: boolean;
  scale?: number;
  onCollapse: () => void;
  snapshot: ExplorationSnapshot<L>;
  onClose: () => void;
  onFocus: (goal: string) => void;
  onChoose: (choice: string) => void;
  onBacktrack: (ancestor: string) => void;
  onComplete: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onPresent: () => void;
  onResume: () => void;
}

function Choice<L extends ExplorationLanguage>({
  choice,
  view,
  selected,
  disabled,
  onSelect,
}: {
  choice: ExplorationNextChoice<L>;
  view: ExplorationView<L>;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}): ReactNode {
  return (
    <button
      type="button"
      className={`exploration__choice${selected ? ' is-selected' : ''}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
    >
      <span className="exploration__choice-title">{explorationActionText(choice.action, view, choice.presentation)}</span>
      <span className="exploration__choice-hint">{explorationChoiceHint(choice, view)}</span>
    </button>
  );
}

function StepExplanation({
  explanation,
}: {
  explanation: { readonly note: string; readonly premises: readonly string[]; readonly lines: readonly string[] };
}): ReactNode {
  return (
    <div className="exploration__proof">
      <p>{explanation.note}</p>
      <div className="exploration__proof-lines">
        {explanation.lines.map((line, index) => (
          <Formula key={index} tex={line} block fit />
        ))}
      </div>
      <details className="exploration__details">
        <summary>{tr('Использованные факты')}</summary>
        <ul>
          {explanation.premises.map((premise, index) => (
            <li key={index}>
              <Formula tex={premise} block fit />
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** A checked prefix and its remaining obligations, alongside the original live drawing. */
export function ExplorationCard<L extends ExplorationLanguage = ApqExplorationLanguage>({
  statement,
  collapsed = false,
  scale = 1,
  onCollapse,
  snapshot,
  onClose,
  onFocus,
  onChoose,
  onBacktrack,
  onComplete,
  onCancel,
  onRetry,
  onPresent,
  onResume,
}: ExplorationCardProps<L>): ReactNode {
  const { view, completion } = snapshot;
  const [choiceId, setChoiceId] = useState<string | null>(null);
  const [confirmCompletion, setConfirmCompletion] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const currentGoal = view?.openGoals.find((goal) => goal.ref.id === view.activeGoal?.id);
  const selected = view?.choices.find((choice) => choice.ref.id === choiceId) ?? view?.choices[0];
  const waiting =
    snapshot.status === 'candidate' ||
    snapshot.status === 'checking' ||
    snapshot.busy ||
    snapshot.restoring ||
    (snapshot.status === 'supported' && view?.status === 'pending');
  const presentationReady = !view || explorationPresentationReady(view);
  const actionable = snapshot.status === 'supported' && !waiting && !snapshot.rejection && presentationReady;
  const history = view?.history ?? [];
  const prior = history.length > 1 ? history[history.length - 2].state.id : snapshot.root;
  const performCount = history.filter((event) => event.kind === 'perform').length;
  const latestPerformed = [...history].reverse().find((event) => event.kind === 'perform');
  useLayoutEffect(() => {
    if (!collapsed) heading.current?.focus({ preventScroll: true });
  }, [collapsed]);
  useEffect(() => {
    setChoiceId(null);
    setConfirmCompletion(false);
  }, [view?.state.id, view?.activeGoal?.id]);

  return (
    <section
      className={`exploration${collapsed ? ' exploration--collapsed' : ''}`}
      inert={collapsed}
      aria-label={tr('Исследовать решение')}
      data-testid="exploration"
      style={{ '--exploration-scale': scale } as CSSProperties}
    >
      <header className="exploration__head">
        <h2 ref={heading} tabIndex={-1}>
          {tr('Исследовать решение')}
        </h2>
        <div className="exploration__head-actions">
          <Button variant="ghost" onClick={onCollapse}>
            {tr('Свернуть')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {tr('Вернуться к задаче')}
          </Button>
        </div>
      </header>
      <div className="exploration__scroll">
        {statement ? (
          <details className="exploration__details">
            <summary>{tr('Условие')}</summary>
            {statement}
          </details>
        ) : null}
        {snapshot.status === 'unsupported' ? (
          <Callout kind="info">{tr('Для этих данных исследование пока недоступно. Можно открыть обычный разбор решения.')}</Callout>
        ) : null}
        {snapshot.status === 'error' || snapshot.rejection || !presentationReady ? (
          <Callout kind="error" live="assertive">
            <strong>
              {snapshot.rejection === 'capacity' ? tr('Этот путь пока нельзя продолжить') : tr('Не удалось продолжить исследование')}
            </strong>
            <p>
              {snapshot.rejection === 'capacity'
                ? tr('Достигнут предел доступного исследования. Это не означает, что у задачи нет решения.')
                : tr('Повторите проверку. Уже выбранные шаги будут проверены заново для этой задачи.')}
            </p>
            <Button onClick={onRetry}>{tr('Повторить проверку')}</Button>
          </Callout>
        ) : null}
        {snapshot.status === 'cancelled' ? (
          <Callout kind="info" live="polite">
            <p>{tr('Проверка остановлена. Выбранный путь можно проверить и продолжить.')}</p>
            <Button onClick={onRetry}>{tr('Продолжить исследование')}</Button>
          </Callout>
        ) : null}
        {waiting ? (
          <div className="exploration__pending" role="status" aria-live="polite">
            <strong>{snapshot.restoring ? tr('Проверяем сохранённый путь…') : tr('Проверяем доступные подходы…')}</strong>
            <Button variant="ghost" onClick={onCancel}>
              {tr('Остановить проверку')}
            </Button>
          </div>
        ) : null}
        {view && !snapshot.restoring ? (
          <>
            {currentGoal || view.status === 'complete' ? (
              <section className="exploration__goal" aria-label={tr('Текущая цель')}>
                <p className="exploration__eyebrow">{tr('Текущая цель')}</p>
                <h3>
                  {currentGoal
                    ? explorationQuantityText(currentGoal.quantity, view, currentGoal.presentation)
                    : tr('Искомая величина найдена')}
                </h3>
                {currentGoal?.committed ? (
                  <p>{explorationActionText(currentGoal.committed, view, currentGoal.committedPresentation)}</p>
                ) : null}
                {!history.length ? (
                  <p>
                    {tr('Выберите способ, затем обосновывайте необходимые величины. Результаты появятся только после выполненных шагов.')}
                  </p>
                ) : null}
              </section>
            ) : null}
            {view.status === 'inconclusive' ? (
              <Callout kind="info">
                {tr('Проверка пока не установила доступный путь для этих данных. Это не означает, что у задачи нет решения.')}
              </Callout>
            ) : null}
            {(view.status === 'ready' || view.status === 'complete') && view.continuation.stops.length > 0 ? (
              <Callout kind="info">{tr('Доступны проверенные подходы. Проверка других подходов пока не завершена.')}</Callout>
            ) : null}
            {latestPerformed?.kind === 'perform' ? (
              <details key={latestPerformed.state.id} className="exploration__details exploration__active-proof" open>
                <summary>{tr('Обоснование последнего шага')}</summary>
                <StepExplanation explanation={latestPerformed.explanation} />
              </details>
            ) : null}
            {completion ? (
              <Callout kind="info" live="polite">
                <strong>{tr('Выбранное решение готово к разбору')}</strong>
                <p>
                  {completion.automatic.length
                    ? tr('Оставшиеся шаги проверены отдельно. Исследование сохранилось на выбранном вами шаге.')
                    : tr('Все выбранные шаги проверены.')}
                </p>
                <p>{tr('В разборе шаги и ответ сначала будут скрыты.')}</p>
                <Button onClick={onResume} disabled={!actionable}>
                  {tr('Продолжить исследование с этого шага')}
                </Button>
              </Callout>
            ) : null}
            {!completion && view.choices.length ? (
              <section className="exploration__choices" aria-label={tr('Следующий математический шаг')}>
                <h3>{selected?.kind === 'perform' ? explorationPerformText(selected, view) : tr('Выбрать способ')}</h3>
                {view.choices.map((choice) => (
                  <Choice
                    key={choice.ref.id}
                    choice={choice}
                    view={view}
                    selected={choice.ref.id === selected?.ref.id}
                    disabled={!actionable}
                    onSelect={() => setChoiceId(choice.ref.id)}
                  />
                ))}
              </section>
            ) : null}
            {view.openGoals.length > 1 ? (
              <section className="exploration__obligations" aria-label={tr('Ещё нужно обосновать')}>
                <h3>{tr('Ещё нужно обосновать')}</h3>
                <div className="exploration__goal-list">
                  {view.openGoals.map((goal) => (
                    <Button
                      key={goal.ref.id}
                      active={goal.ref.id === view.activeGoal?.id}
                      disabled={!actionable || completion !== null}
                      onClick={() => onFocus(goal.ref.id)}
                    >
                      {explorationQuantityText(goal.quantity, view, goal.presentation)}
                    </Button>
                  ))}
                </div>
              </section>
            ) : null}
            <section className="exploration__known" aria-label={tr('Доказанные факты')}>
              <h3>
                {tr('Доказанные факты')} <span className="exploration__count">{view.proven.length}</span>
              </h3>
              {view.proven.length ? (
                <ul>
                  {view.proven.map((fact) => (
                    <li key={fact.ref.id}>
                      <Formula tex={fact.tex} block fit />
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{tr('Пока нет выполненных доказательных шагов.')}</p>
              )}
            </section>
            <details className="exploration__details">
              <summary>{tr('Исходные данные')}</summary>
              <ul>
                {view.givens.map((fact) => (
                  <li key={fact.ref.id}>
                    <Formula tex={fact.tex} block fit />
                  </li>
                ))}
              </ul>
            </details>
            {history.length ? (
              <details className="exploration__details" open>
                <summary>{tr('Выбранный путь')}</summary>
                <ol className="exploration__history">
                  {history.map((event, index) => (
                    <li key={event.state.id} className={`exploration__event exploration__event--${event.kind}`}>
                      <span className="exploration__event-kind">{event.kind === 'perform' ? tr('Выполнено') : tr('Выбран способ')}</span>
                      <span>{explorationActionText(event.action, view, event.presentation)}</span>
                      {event.kind === 'choose-method' ? (
                        <Button
                          variant="ghost"
                          disabled={!actionable}
                          onClick={() => onBacktrack(index === 0 ? snapshot.root! : history[index - 1].state.id)}
                        >
                          {index === 0 ? tr('Изменить подход') : tr('Пересмотреть этот выбор')}
                        </Button>
                      ) : null}
                      {event.kind === 'perform' && event.state.id !== latestPerformed?.state.id ? (
                        <details className="exploration__details">
                          <summary>{tr('Обоснование')}</summary>
                          <StepExplanation explanation={event.explanation} />
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
          </>
        ) : null}
      </div>
      <footer className="exploration__footer">
        {completion ? (
          <Button variant="primary" onClick={onPresent} disabled={!actionable}>
            {tr('Открыть выбранный разбор')}
          </Button>
        ) : view?.status === 'complete' ? (
          <Button variant="primary" onClick={onComplete} disabled={!actionable}>
            {tr('Подготовить выбранный разбор')}
          </Button>
        ) : selected ? (
          <Button variant="primary" onClick={() => onChoose(selected.ref.id)} disabled={!actionable}>
            {selected.kind === 'perform' && view ? explorationPerformText(selected, view) : tr('Применить выбранный способ')}
          </Button>
        ) : null}
        {view && history.length ? (
          <div className="exploration__footer-secondary">
            <Button variant="ghost" disabled={!actionable || !prior} onClick={() => prior && onBacktrack(prior)}>
              {tr('К предыдущему выбору')}
            </Button>
            {!completion && view.status !== 'complete' && performCount > 0 ? (
              <Button disabled={!actionable} onClick={() => setConfirmCompletion(true)}>
                {tr('Завершить этот путь')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </footer>
      {confirmCompletion && view ? (
        <Modal title={tr('Завершить выбранное решение?')} onClose={() => setConfirmCompletion(false)}>
          <p>
            {tr('Будут проверены оставшиеся шаги с сохранением выбранных способов: {{0}}. Текущий шаг исследования останется доступен.', [
              view.openGoals.map((goal) => explorationQuantityText(goal.quantity, view, goal.presentation)).join('; '),
            ])}
          </p>
          <div className="exploration__footer-secondary">
            <Button
              variant="primary"
              onClick={() => {
                setConfirmCompletion(false);
                onComplete();
              }}
            >
              {tr('Завершить этот путь')}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmCompletion(false)}>
              {tr('Продолжить по шагам')}
            </Button>
          </div>
        </Modal>
      ) : null}
    </section>
  );
}
