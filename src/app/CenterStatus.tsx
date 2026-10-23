/** The strip under the drawing: what is wanted next, what just happened, and the one button that answers it. */

import type { Dispatch, ReactNode } from 'react';
import { tr } from '../i18n/messages';
import { Button, Formula } from '../ui/atoms';
import { AnswerDefinitions } from '../ui/AnswerDefinitions';
import { StepRemote } from '../ui/Walkthrough';
import { stepStatusText } from '../ui/stepProgress';
import type { SceneReport } from '../ui/ScenePanel';
import type { Solution } from '../solve/types';
import { lessonChangesInline, type LessonChanges } from './lessonChanges';
import type { Action, AppState } from './store';
import type { CaptureRequest, StripStatus } from './workspaceView/statusStrip';

function sceneStatus(mode: string | null, content: ReactNode, kind: 'default' | 'action' | 'warning' | 'error' = 'default'): ReactNode {
  return (
    <span className={`status${kind === 'default' ? '' : ` status--${kind}`}`}>
      {mode ? <span className="status__mode">{mode}</span> : null}
      <span className="status__message">{content}</span>
    </span>
  );
}

export function CenterStatus({
  state,
  dispatch,
  practice,
  strip,
  captureRequest,
  readSolution,
  sceneReport,
  removalNotice,
  exitOffer,
  canRepairFigure,
  collecting,
  collectingAtLeast,
  collectedCount,
  onFinishCollecting,
  onStopCapture,
  explanationHint,
  explanationRemote,
}: {
  state: AppState;
  dispatch: Dispatch<Action>;
  practice: boolean;
  strip: StripStatus;
  captureRequest: CaptureRequest | null;
  readSolution: Solution | null;
  sceneReport: SceneReport;
  removalNotice: AppState['message'];
  exitOffer: LessonChanges | null;
  /** The figure is broken or warned about and an edit of it can be taken back. */
  canRepairFigure: boolean;
  /** A request over several objects is waiting for the rest of them. */
  collecting: boolean;
  collectingAtLeast: number | undefined;
  collectedCount: number;
  onFinishCollecting: () => void;
  onStopCapture: () => void;
  /** Replaces task guidance without hiding scene, selection, or construction instructions. */
  explanationHint?: { mode: string; message: string };
  explanationRemote?: ReactNode;
}): ReactNode {
  const cardShown = state.walkthrough === 'card';
  const stepRemoteShown = state.walkthrough === 'collapsed';
  // The folded walkthrough writes the answer in the strip, the one place it leaves for it.
  const solvedStatus: ReactNode =
    stepRemoteShown && readSolution ? (
      state.hideAnswer ? (
        tr('Решение готово · ответ скрыт')
      ) : (
        <span data-testid="strip-answer">
          {tr('Ответ: ')}
          {readSolution.answerText !== undefined ? `${readSolution.answerText} ` : null}
          <Formula tex={readSolution.answerTex} />
          <AnswerDefinitions
            key={JSON.stringify([state.taskKind, state.solutionMethod, state.solutionRoute, readSolution.question])}
            definitions={readSolution.answerDefinitions}
            revision={readSolution}
            preserveOpen={state.exploring}
          />
        </span>
      )
    ) : cardShown && readSolution ? (
      stepStatusText(
        state,
        readSolution.steps.map((step) => step.id),
      )
    ) : (
      tr('Решение готово — шаги и ответ в «Разборе решения»')
    );

  const statusLine: ReactNode =
    strip.taskFallback && explanationHint
      ? sceneStatus(explanationHint.mode, explanationHint.message)
      : sceneStatus(strip.mode, typeof strip.message === 'string' ? strip.message : solvedStatus, strip.kind);
  return (
    <div className="center-status">
      {captureRequest && !practice ? (
        <span className="capture-bar" role="status" aria-live="polite">
          <span className="capture-bar__copy">
            <strong>{captureRequest.title}</strong>
            <span>{captureRequest.message}</span>
          </span>
          {captureRequest.progress ? <span className="capture-bar__progress">{captureRequest.progress}</span> : null}
          {collecting && collectingAtLeast !== undefined && collectedCount >= collectingAtLeast ? (
            <Button size="sm" variant="primary" onClick={onFinishCollecting}>
              {tr('Готово')}
            </Button>
          ) : null}
          <Button size="sm" onClick={onStopCapture}>
            {tr('Остановить выбор')}
          </Button>
        </span>
      ) : (
        <span className="center-status__text" tabIndex={0} aria-label={tr('Подсказка для чертежа')}>
          {removalNotice ? (
            <span data-testid="removal-notice" role="status" aria-live="polite" aria-atomic="true">
              {sceneStatus(removalNotice.label ?? tr('Удалено'), removalNotice.text, 'action')}
              <span className="sr-only">{tr('Доступно действие «Отменить».')}</span>
            </span>
          ) : sceneReport.unfolded ? (
            sceneStatus(tr('Развёртка'), tr('Точки не ставятся; любой режим работы сложит фигуру обратно'), 'action')
          ) : sceneReport.freeze === 'discontinuous' ? (
            <span data-testid="drag-status">
              {sceneStatus(tr('Перенос'), tr('Приостановлен: ведите медленнее или поверните сцену'), 'warning')}
            </span>
          ) : sceneReport.freeze === 'grazing' ? (
            <span data-testid="drag-status">
              {sceneStatus(tr('Перенос'), tr('Поверните сцену или смените направление: луч скользит вдоль поверхности'), 'warning')}
            </span>
          ) : exitOffer ? (
            <span data-testid="walkthrough-offer">
              {sceneStatus(
                tr('Разбор'),
                <>
                  {tr('Построенное во время разбора осталось на чертеже')}: {lessonChangesInline(exitOffer)}
                </>,
                'action',
              )}
            </span>
          ) : practice ? (
            sceneStatus(tr('Знакомство'), tr('Учебный чертёж'), 'action')
          ) : (
            statusLine
          )}
        </span>
      )}

      {/* The way back stands beside the reason, not behind the fold of the left
            column: one movement of the mouse is enough to break the figure and
            one key is enough to delete a construction, so the answer to «как
            вернуть» has to be visible where it is said what happened. An
            interactive whiteboard has no Ctrl+Z, and the undo button in the
            header is far from the object that has just gone. */}
      {removalNotice ? (
        <span className="center-status__action">
          <Button size="sm" onClick={() => dispatch({ type: 'undo' })} title={tr('Отменить последнее изменение (Ctrl+Z)')}>
            {tr('Отменить')}
          </Button>
        </span>
      ) : exitOffer ? (
        <span className="center-status__action center-status__offer">
          <Button size="sm" onClick={() => dispatch({ type: 'keep-walkthrough-changes' })}>
            {tr('Оставить')}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              dispatch({ type: 'return-to-walkthrough-start' });
              dispatch({ type: 'keep-walkthrough-changes' });
            }}
            title={tr('Вернуть чертёж таким, каким он был в начале разбора')}
          >
            {tr('Убрать')}
          </Button>
        </span>
      ) : canRepairFigure ? (
        <span className="center-status__action">
          <Button
            size="sm"
            onClick={() => dispatch({ type: 'undo-figure-edits' })}
            title={tr('Вернуть фигуру такой, какой она была до правки вершин')}
          >
            {tr('Вернуть как было')}
          </Button>
        </span>
      ) : null}

      {explanationRemote}
      {stepRemoteShown ? (
        <StepRemote
          state={state}
          solution={readSolution}
          dispatch={dispatch}
          onExpand={() => dispatch({ type: 'set-walkthrough-view', view: 'card' })}
          onExit={() => dispatch({ type: 'exit-walkthrough' })}
        />
      ) : null}
    </div>
  );
}
