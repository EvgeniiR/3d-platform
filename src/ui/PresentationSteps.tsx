import { tr } from '../i18n/messages';
import type { CSSProperties, ReactNode } from 'react';
import type { Action, AppState } from '../app/store';
import { labelScaleFactor } from '../scene/view';
import type { Solution, SolutionStep } from '../solve/types';
import { Button, Formula } from './atoms';
import { stepProgress } from './stepProgress';
import { FlattenButton } from './TaskPanel';

/**
 * The lesson's step remote: what the bottom strip carries in presentation while the task
 * drawer is closed.
 *
 * It presses the very actions the panel's own row does (`reveal-next`, `toggle-hide-answer`)
 * and keeps no state of its own, so the two can never disagree about which step is open.
 * Only the next step and the answer are here: “Show all steps” and “Collapse steps”
 * stay in the panel, because one press of either rewrites the whole solution in front of
 * the class and deserves the deliberate trip to the drawer. Once every step is open the
 * next-step button gives way to a caption rather than turning into something else, for the
 * same reason the panel's row does: the teacher's repeated press must not land on a
 * different action.
 */
export function StepRemote({
  state,
  solution,
  dispatch,
}: {
  state: Pick<AppState, 'revealed' | 'revealedStage' | 'hideAnswer'>;
  solution: Solution;
  dispatch: (action: Action) => void;
}): ReactNode {
  const stepIds = solution.steps.map((step) => step.id);
  const { total, revealed, allOpen, nextLabel } = stepProgress(state, stepIds.length);
  return (
    <span className="step-remote" role="group" aria-label={tr("Шаги решения")}>
      {total > 0 ? (
        allOpen ? (
          <span className="step-remote__done">{tr("Все шаги показаны")}</span>
        ) : (
          <Button variant="primary" onClick={() => dispatch({ type: 'reveal-next', stepIds })}>{nextLabel}</Button>
        )
      ) : null}
      {total > 0 ? (
        <span className="step-remote__counter" role="status" aria-live="polite">{tr("шаг ")}{revealed}{tr(" из ")}{total}</span>
      ) : null}
      <Button onClick={() => dispatch({ type: 'toggle-hide-answer' })}>
        {state.hideAnswer ? tr("Показать ответ") : tr("Скрыть ответ")}
      </Button>
    </span>
  );
}

/**
 * The step in focus, written large over the drawing: «4/9  <title>».
 *
 * A layer, not a control — it takes no presses (`pointer-events: none` in CSS), so the
 * drawing under it stays as grabbable as without it. It names the step the drawing is
 * showing (`activeStepId`, which `reveal-next` moves to the step it opens), so it follows
 * a step chosen in the panel too. With the final drawing chosen, or nothing revealed,
 * no step is in focus and the layer is not rendered at all.
 */
export function StepCaption({
  state,
  solution,
}: {
  state: Pick<AppState, 'revealed' | 'activeStepId'>;
  solution: Solution;
}): ReactNode {
  const index = solution.steps.findIndex((step) => step.id === state.activeStepId);
  if (index < 0 || index >= state.revealed) return null;
  return (
    <div className="step-caption" data-testid="step-caption" role="status" aria-live="polite">
      <span className="step-caption__number">{index + 1}/{solution.steps.length}</span>
      <span className="step-caption__title">{solution.steps[index].title}</span>
    </div>
  );
}

/**
 * “Walkthrough”: the third presentation layout. The drawing keeps the left of the workspace, and
 * this is its right side — only the step in focus, written large, with the controls that
 * drive the lesson in a bar under it.
 *
 * Like the strip's remote it keeps no state of its own. What it shows and presses is the
 * reveal the panel already has (`revealed`, `revealedStage`, `activeStepId`), the answer's
 * `hideAnswer` and the drawings' `labelScale`, so leaving the layout or the lesson loses
 * nothing and the drawer and this card can never disagree about the step open.
 *
 * The type size follows “Labels → Size” rather than a setting of its own: one choice for
 * the one complaint, “cannot be seen from the back desk”. The scale is the step's factor over the
 * default one, so the default size is the designed 24 px title and the larger steps grow
 * from it; a step that no longer fits scrolls inside its card (never the page).
 *
 * The step in focus is `activeStepId` when it names an open step; with the final drawing
 * chosen (no focus) it is the last open step, the one the class has just read.
 */
export function StepReview({
  state,
  solution,
  dispatch,
  onLookAlong,
  onFlatten,
}: {
  state: Pick<AppState, 'revealed' | 'revealedStage' | 'activeStepId' | 'hideAnswer' | 'labelScale'>;
  solution: Solution;
  dispatch: (action: Action) => void;
  onLookAlong?: (step: SolutionStep) => void;
  onFlatten?: (step: SolutionStep) => void;
}): ReactNode {
  const stepIds = solution.steps.map((step) => step.id);
  const { total, revealed, waiting, allOpen, nextLabel } = stepProgress(state, stepIds.length);
  const focused = solution.steps.findIndex((step) => step.id === state.activeStepId);
  const index = focused >= 0 && focused < revealed ? focused : revealed - 1;
  const step = index >= 0 ? solution.steps[index] : null;
  // The question stage only closes the step that was opened last.
  const atQuestion = waiting && index === revealed - 1;
  const scale = labelScaleFactor(state.labelScale) / labelScaleFactor('normal');
  return (
    <section
      className="razbor"
      aria-label={tr("Разбор решения")}
      data-testid="razbor"
      style={{ '--razbor-scale': scale } as CSSProperties}
    >
      <div className="razbor__card">
        <p className="razbor__counter" role="status" aria-live="polite">
          {step ? tr("Шаг {{0}} из {{1}}", [index + 1, total]) : tr("Шагов: {{0}}", [total])}
        </p>
        <div className="razbor__scroll" tabIndex={0} aria-label={tr("Текущий шаг решения")}>
          {step ? (
            <div className="razbor__step" data-step-stage={atQuestion ? 'question' : 'full'}>
              <h2 className="razbor__title">{step.title}</h2>
              {atQuestion ? (
                <p className="razbor__closed">{tr("Вычисление пока скрыто")}</p>
              ) : (
                <>
                  <div className="razbor__lines">
                    {step.lines.map((line, lineIndex) => <Formula key={lineIndex} tex={line} block />)}
                  </div>
                  {step.note ? <p className="razbor__note">{step.note}</p> : null}
                </>
              )}
              {step.view && (onLookAlong || onFlatten) ? (
                <div className="razbor__views">
                  {onLookAlong ? <Button onClick={() => onLookAlong(step)}>{tr("Взглянуть {{0}}", [step.view.along])}</Button> : null}
                  {onFlatten && step.view.trueShape ? <FlattenButton size="md" plane={step.view.plane} onPress={() => onFlatten(step)} /> : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="razbor__step">
              <h2 className="razbor__title">{solution.question}</h2>
              <p className="razbor__closed">{tr("Нажмите «")}{nextLabel}{tr("», чтобы открыть первый шаг.")}</p>
            </div>
          )}
        </div>
        {state.hideAnswer ? null : (
          <p className="razbor__answer" data-testid="razbor-answer">
            <span className="razbor__answer-label">{tr("Ответ")}</span>
            {solution.answerText !== undefined ? <span>{solution.answerText}</span> : null}
            <Formula tex={solution.answerTex} />
          </p>
        )}
      </div>
      <div className="razbor__bar" role="group" aria-label={tr("Шаги решения")}>
        <Button onClick={() => dispatch({ type: 'reveal-prev', stepIds })} disabled={revealed === 0}>{tr("‹ Шаг назад")}</Button>
        {/* An indicator, not controls: no presses, and no place in the Tab order. */}
        <span className="razbor__dots" role="img" aria-label={tr("Открыто шагов: {{0}} из {{1}}", [revealed, total])}>
          {stepIds.map((id, dot) => (
            <span key={id} className={`razbor__dot${dot < revealed ? ' is-open' : ''}${dot === index ? ' is-current' : ''}`} aria-hidden="true" />
          ))}
        </span>
        <Button
          variant="primary"
          disabled={allOpen}
          onClick={() => dispatch({ type: 'reveal-next', stepIds })}
        >
          {allOpen ? tr("Все шаги показаны") : `${nextLabel} ›`}
        </Button>
        <Button onClick={() => dispatch({ type: 'toggle-hide-answer' })}>
          {state.hideAnswer ? tr("Показать ответ") : tr("Скрыть ответ")}
        </Button>
      </div>
    </section>
  );
}
