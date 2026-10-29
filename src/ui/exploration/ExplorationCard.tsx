import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ExplorationSnapshot } from '../../app/explorationService';
import { tr } from '../../i18n/messages';
import type { ExplorationLanguage } from '../../solve/exploration/types';
import { Button, Callout, Segmented } from '../atoms';
import { Modal } from '../Modals';
import { ExplorationMove, type ExplorationChoose } from './ExplorationMove';
import { ExplorationEnd, ExplorationNotebook } from './ExplorationNotebook';
import { ExplorationOutline } from './ExplorationOutline';
import { explorationPresentationReady, explorationReplacementGoal, explorationTitle } from './presentation';
import './exploration.css';

export interface ExplorationCardProps<L extends ExplorationLanguage = ExplorationLanguage> {
  statement?: ReactNode;
  collapsed?: boolean;
  scale?: number;
  onCollapse: () => void;
  snapshot: ExplorationSnapshot<L>;
  onClose: () => void;
  onFocus: (goal: string) => void;
  onChoose: ExplorationChoose;
  /** Takes every move that needs no decision, up to the next choice between ways. */
  onForced: () => void;
  /** Undoes the last step, or the choice and step one press made. */
  onStepBack: () => void;
  onBacktrack: (ancestor: string) => void;
  onComplete: () => void;
  /** Stops, and lets go on, the search for further ways; offered only by providers that search. */
  onStopSearch?: () => void;
  onResumeSearch?: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onPresent: () => void;
  onResume: () => void;
  /** The way open on its tile, by its stable id, or none: the scene shows what it needs. */
  onPreview?: (way: string | null) => void;
}

/** A checked prefix and its remaining obligations, alongside the original live drawing. */
export function ExplorationCard<L extends ExplorationLanguage = ExplorationLanguage>({
  statement,
  collapsed = false,
  scale = 1,
  onCollapse,
  snapshot,
  onClose,
  onFocus,
  onChoose,
  onForced,
  onStepBack,
  onBacktrack,
  onComplete,
  onStopSearch,
  onResumeSearch,
  onCancel,
  onRetry,
  onPresent,
  onResume,
  onPreview,
}: ExplorationCardProps<L>): ReactNode {
  const { view, completion } = snapshot;
  const [selectedWay, setSelectedWay] = useState<string | null>(null);
  const [confirmCompletion, setConfirmCompletion] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [pane, setPane] = useState<'record' | 'map'>('record');
  // What the map brings into view: a goal tapped in the breadcrumb, or the choices that offered other ways.
  const [mapTarget, setMapTarget] = useState<string | null>(null);
  const [mapForks, setMapForks] = useState(false);
  const [scrollStep, setScrollStep] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const waiting =
    snapshot.status === 'candidate' ||
    snapshot.status === 'checking' ||
    snapshot.busy ||
    snapshot.restoring ||
    (snapshot.status === 'supported' && view?.status === 'pending');
  // Until the session has something to show, the panel says what is being prepared instead of staying blank.
  const preparing =
    snapshot.status === 'candidate' ||
    snapshot.status === 'checking' ||
    snapshot.restoring ||
    (snapshot.status === 'supported' && (!view || view.status === 'pending'));
  const presentationReady = !view || explorationPresentationReady(view);
  const actionable = snapshot.status === 'supported' && !waiting && !snapshot.rejection && presentationReady;
  const history = view?.history ?? [];
  const performCount = history.filter((event) => event.kind === 'perform' || event.kind === 'replace').length;
  const replacing = Boolean(view && explorationReplacementGoal(view));
  const ways = view?.choices.filter((choice) => choice.kind === 'choose-method') ?? [];
  const ended = Boolean(!replacing && view && (completion || view.status === 'complete'));
  const movable = Boolean(view?.status === 'ready' && (view.choices.some((choice) => choice.kind === 'perform') || ways.length === 1));
  useLayoutEffect(() => {
    if (!collapsed) heading.current?.focus({ preventScroll: true });
  }, [collapsed]);
  useEffect(() => {
    setSelectedWay(null);
    setConfirmCompletion(false);
    setConfirmRestart(false);
  }, [view?.state.id, view?.activeGoal?.id]);
  useEffect(() => {
    if (pane === 'map' && !view?.outline) setPane('record');
  }, [pane, view?.outline]);
  useEffect(() => {
    if (pane !== 'record' || scrollStep === null) return;
    const step = scroller.current?.querySelector<HTMLElement>(`[data-step="${scrollStep}"]`);
    const details = step?.querySelector('details');
    if (details) details.open = true;
    step?.scrollIntoView?.({ block: 'nearest' });
    setScrollStep(null);
  }, [pane, scrollStep]);
  useEffect(() => {
    onPreview?.(selectedWay);
    return () => onPreview?.(null);
    // The callback only reads the way; it must not restart the report.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWay]);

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
        <Segmented
          value={pane}
          onChange={(next) => {
            setMapTarget(null);
            setMapForks(false);
            setPane(next);
          }}
          ariaLabel={tr('Вид исследования')}
          options={[
            { value: 'record', label: tr('Запись') },
            { value: 'map', label: tr('Схема'), disabled: !view?.outline },
          ]}
        />
        <div className="exploration__head-actions">
          <Button variant="ghost" onClick={onCollapse}>
            {tr('Свернуть')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {tr('Вернуться к задаче')}
          </Button>
        </div>
      </header>
      <div className="exploration__scroll" ref={scroller}>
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
        {view?.status === 'inconclusive' ? (
          <Callout kind="info">
            {tr('Проверка пока не установила доступный путь для этих данных. Это не означает, что у задачи нет решения.')}
          </Callout>
        ) : null}
        {view && (view.status === 'ready' || view.status === 'complete') && view.continuation.stops.length > 0 ? (
          <Callout kind="info">{tr('Доступны проверенные способы. Проверка других способов пока не завершена.')}</Callout>
        ) : null}
        {view && !snapshot.restoring && pane === 'map' && view.outline ? (
          <ExplorationOutline
            view={view}
            actionable={actionable}
            target={mapTarget}
            forks={mapForks}
            onFocus={(goal) => {
              setPane('record');
              onFocus(goal.id);
            }}
            onBacktrack={(ancestor) => {
              setPane('record');
              onBacktrack(ancestor);
            }}
            onShowStep={(step) => {
              setPane('record');
              setScrollStep(step);
            }}
          />
        ) : view && !snapshot.restoring ? (
          <ExplorationNotebook view={view} statement={statement} />
        ) : null}
      </div>
      {preparing ? (
        <section className="exploration__move exploration__pending" aria-label={tr('Сейчас')} role="status" aria-live="polite">
          <strong>
            {snapshot.restoring ? tr('Проверяем сохранённый путь…') : tr('Готовим способы решения… Для сложных задач — до 15 секунд')}
          </strong>
          <Button onClick={onCancel}>{tr('Остановить проверку')}</Button>
        </section>
      ) : view && !snapshot.restoring && !replacing && (completion || view.status === 'complete') ? (
        <ExplorationEnd
          view={view}
          completion={completion}
          actionable={actionable}
          onPresent={onPresent}
          onResume={onResume}
          onShowForks={() => {
            setMapTarget(null);
            setMapForks(true);
            setPane('map');
          }}
        />
      ) : view && !snapshot.restoring ? (
        <ExplorationMove
          snapshot={snapshot}
          view={view}
          actionable={actionable}
          selectedWay={selectedWay}
          onSelectWay={setSelectedWay}
          onChoose={onChoose}
          onFocus={onFocus}
          onStopSearch={onStopSearch}
          onResumeSearch={onResumeSearch}
          onShowInMap={(goal) => {
            setMapTarget(goal);
            setMapForks(false);
            setPane('map');
          }}
        />
      ) : null}
      {!replacing ? (
        <footer className="exploration__footer">
          {view && history.length ? (
            <Button variant="ghost" disabled={!actionable} onClick={onStepBack}>
              {tr('‹ Шаг назад')}
            </Button>
          ) : null}
          {ended ? (
            <Button disabled={!actionable || !snapshot.root} onClick={() => setConfirmRestart(true)}>
              {tr('Начать заново')}
            </Button>
          ) : view ? (
            <>
              <Button disabled={!actionable || !movable} onClick={onForced}>
                {tr('Дальше до развилки')}
              </Button>
              {performCount > 0 ? (
                <Button disabled={!actionable} onClick={() => setConfirmCompletion(true)}>
                  {tr('Досказать решение')}
                </Button>
              ) : null}
            </>
          ) : null}
        </footer>
      ) : null}
      {confirmRestart && snapshot.root ? (
        <Modal title={tr('Начать исследование заново?')} onClose={() => setConfirmRestart(false)}>
          <p>{tr('Записанные шаги пропадут.')}</p>
          <div className="exploration__footer-secondary">
            <Button
              variant="primary"
              onClick={() => {
                setConfirmRestart(false);
                setPane('record');
                onBacktrack(snapshot.root!);
              }}
            >
              {tr('Начать заново')}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmRestart(false)}>
              {tr('Оставить как есть')}
            </Button>
          </div>
        </Modal>
      ) : null}
      {confirmCompletion && view ? (
        <Modal title={tr('Завершить выбранное решение?')} onClose={() => setConfirmCompletion(false)}>
          <p>
            {tr('Будут проверены оставшиеся шаги с сохранением выбранных способов: {{0}}. Текущий шаг исследования останется доступен.', [
              view.openGoals.map((goal) => explorationTitle(goal.presentation)).join('; '),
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
