import { tr } from '../i18n/messages';
import { trRich } from './trRich';
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StatementReference } from '../app/document';
import type { SolutionScene } from '../app/solutionFocus';
import { lessonChangesText, type LessonChanges } from '../app/lessonChanges';
import type { Action, AppState } from '../app/store';
import type { WalkthroughSource } from '../app/store/types';
import { followedRefusal, methodBlockReason, targetFieldValue } from '../app/taskReadiness';
import type { FigureFace } from '../model/figure';
import { labelScaleFactor } from '../scene/view';
import type { SolutionMethodOption } from '../solve/methods';
import type { RouteCode } from '../solve/routes';
import type { Cue, Solution, SolutionMethod, SolutionStep, SolveOutcome, StepPlane } from '../solve/types';
import { getTaskSpec, usesBodyFormulas } from '../solve/types';
import { statementParts } from '../tasks/statement';
import { statementSolvedPart } from '../tasks/statementQuestions';
import { statementNamesTaskField } from '../app/statementTokens';
import { Button, Callout, Formula, Popover, Switch } from './atoms';
import type { FullscreenControl } from './fullscreen';
import { AnswerDefinitions } from './AnswerDefinitions';
import { MethodChooser } from './MethodChooser';
import { SolutionStatus, type SolutionStatusProps } from './SolutionStatus';
import { StatementView } from './StatementEditor';
import { proseTex } from './teacherSolution/teacherTex';
import { stepProgress } from './stepProgress';
import { referenceText, useSolutionHighlights } from './solutionHighlights';
import './walkthrough.css';

/** Only a canonical linked request can stand in for the solver's description of the question.
 * Authored/library statements and kinds with proof-specific question text retain that description.
 */
function statementOwnsQuestion(state: AppState): boolean {
  if (state.statement.mode !== 'scene' || state.statement.edited || state.statement.generator?.kind !== 'scene') return false;
  if (!getTaskSpec(state.taskKind).slots.every((slot) => statementNamesTaskField(state, slot.key))) return false;
  switch (state.taskKind) {
    case 'angle-lines':
    case 'angle-line-plane':
    case 'angle-planes':
    case 'dihedral-edge':
    case 'distance-point-plane':
    case 'distance-point-line':
    case 'distance-skew-lines':
    case 'segment-length':
    case 'segment-ratio':
    case 'lines-position':
    case 'prove-lines-perpendicular':
    case 'prove-line-plane-perpendicular':
    case 'prove-planes-perpendicular':
    case 'prove-lines-parallel':
    case 'prove-line-plane-parallel':
    case 'prove-planes-parallel':
    case 'prove-lines-skew':
    case 'prove-segments-concurrent':
    case 'segment-plane-ratio':
    case 'segment-plane-length':
    case 'plane-equation':
    case 'triangle-area':
    case 'tetrahedron-volume':
    case 'volume-ratio':
    case 'construct-section':
    case 'construct-parallel-line':
    case 'construct-projection':
    case 'construct-parallel-sections':
    case 'section-kind':
      return true;
    default:
      return false;
  }
}

/**
 * The longest short name of a step's plane that «Вынести на плоскость …» writes out in full.
 *
 * Twelve characters hold every name a plane is given by its points — «BDC₁», «A₁B₁C₁D₁» —
 * and the angles a school solution writes — «∠ при AB», «∠(AB, CD)». A longer name is no
 * longer a name read at a glance, and it would stretch the press across a second line of
 * the column; the press then says «Вынести на плоскость» and carries the name in its
 * accessible name and title instead.
 */
const VISIBLE_PLANE_NAME = 12;

/** A step title longer than this is set at the size of an ordinary step row instead of the large title of the step in focus. */
const LONG_STEP_TITLE = 48;

/** «Вынести на плоскость ABC»: the press that stands the flat drawing on a step's plane. */
function FlattenButton({ plane, onPress, size = 'sm' }: { plane: StepPlane; onPress: () => void; size?: 'md' | 'sm' }): ReactNode {
  const visible = [...plane.short].length <= VISIBLE_PLANE_NAME;
  return (
    <Button
      size={size}
      ariaLabel={visible ? undefined : tr('Вынести на плоскость: {{0}}', [plane.name])}
      title={tr('Плоский чертёж рядом с фигурой: {{0}} в истинную величину', [plane.name])}
      onClick={onPress}
    >
      {visible ? tr('Вынести на плоскость {{0}}', [plane.short]) : tr('Вынести на плоскость')}
    </Button>
  );
}

/** The teacher's own solution may have no answer written; a solver's always has one. */
function hasAnswer(solution: Solution): boolean {
  return solution.answerTex !== '' || solution.answerText !== undefined;
}

/**
 * Whose steps the card presents, when the drawing has both a teacher's solution and the solver's argument (D-104).
 * Switching restarts the reveal, as a change of method does (D-091).
 */
function SourceSwitch({
  source,
  solverLabel,
  onChange,
}: {
  source: WalkthroughSource;
  solverLabel: string;
  onChange: (source: WalkthroughSource) => void;
}): ReactNode {
  return (
    <div className="walkthrough__source" role="group" aria-label={tr('Чьё решение показано')} data-testid="walkthrough-source">
      <Button active={source === 'teacher'} onClick={() => onChange('teacher')}>
        {tr('Решение учителя')}
      </Button>
      <Button active={source === 'solver'} onClick={() => onChange('solver')} title={tr('Разбор площадки: {{0}}', [solverLabel])}>
        {tr('Метод: {{0}}', [solverLabel])}
      </Button>
    </div>
  );
}

/**
 * The step remote of the folded walkthrough: what the bottom strip carries while the card is
 * put away, so the class sees the whole drawing and the teacher still drives the steps.
 *
 * It presses the very actions the card's own row does (`reveal-prev`, `reveal-next`,
 * `toggle-hide-answer`) and keeps no state of its own, so the two can never disagree about
 * which step is open. Only the next step, the step back and the answer are here: “Show all
 * steps” and “Collapse steps” stay on the card, because one press of either rewrites the whole
 * solution in front of the class and deserves the deliberate trip to unfold it. Once every
 * step is open the next-step button gives way to a caption rather than turning into something
 * else, for the same reason the card's row does: the teacher's repeated press must not land
 * on a different action.
 */
export function StepRemote({
  state,
  solution,
  dispatch,
  onExpand,
  onExit,
}: {
  state: Pick<AppState, 'revealed' | 'revealedStage' | 'hideAnswer' | 'activeStepId'>;
  /** Null for the moment a followed position is refused: the way back to the card and out stays. */
  solution: Solution | null;
  dispatch: (action: Action) => void;
  onExpand: () => void;
  onExit: () => void;
}): ReactNode {
  const stepIds = (solution?.steps ?? []).map((step) => step.id);
  const { total, revealed, allOpen, nextLabel, focus } = stepProgress(state, stepIds);
  return (
    <span className="step-remote" role="group" aria-label={tr('Шаги решения')}>
      {solution ? (
        <>
          <Button className="step-remote__back" disabled={revealed === 0} onClick={() => dispatch({ type: 'reveal-prev', stepIds })}>
            {tr('‹ Шаг назад')}
          </Button>
          {total > 0 ? (
            allOpen ? (
              <span className="step-remote__done">{tr('Все шаги показаны')}</span>
            ) : (
              <Button variant="primary" className="step-remote__next" onClick={() => dispatch({ type: 'reveal-next', stepIds })}>
                {nextLabel}
              </Button>
            )
          ) : null}
          {total > 0 ? (
            <span className="step-remote__counter" role="status" aria-live="polite">
              {trRich('шаг {{0}} из {{1}}', [focus + 1, total])}
            </span>
          ) : null}
          {hasAnswer(solution) ? (
            <Button className="step-remote__answer" onClick={() => dispatch({ type: 'toggle-hide-answer' })}>
              {state.hideAnswer ? tr('Показать ответ') : tr('Скрыть ответ')}
            </Button>
          ) : null}
        </>
      ) : null}
      <span className="step-remote__ways">
        <Button variant="ghost" className="step-remote__expand" onClick={onExpand}>
          {tr('Развернуть разбор')}
        </Button>
        <Button variant="ghost" className="step-remote__exit" onClick={onExit}>
          {tr('Вернуться к задаче')}
        </Button>
      </span>
    </span>
  );
}

/**
 * The step in focus, written large over the drawing: «4/9  <title>».
 *
 * A layer, not a control — it takes no presses (`pointer-events: none` in CSS), so the
 * drawing under it stays as grabbable as without it. It names the step the drawing is
 * showing (`activeStepId`, which `reveal-next` moves to the step it opens), so it follows
 * a step chosen on the card too. With the final drawing chosen, or nothing revealed,
 * no step is in focus and the layer is not rendered at all.
 */
export function StepCaption({
  state,
  solution,
}: {
  state: Pick<AppState, 'revealed' | 'revealedStage' | 'activeStepId'>;
  solution: Solution;
}): ReactNode {
  // The step in focus is the one `stepProgress` names; with the final drawing chosen there is none to caption.
  const { focus: index } = stepProgress(
    state,
    solution.steps.map((step) => step.id),
  );
  if (index < 0 || state.activeStepId !== solution.steps[index].id) return null;
  return (
    <div className="step-caption" data-testid="step-caption" role="status" aria-live="polite">
      <span className="step-caption__number">
        {index + 1}/{solution.steps.length}
      </span>
      <span className="step-caption__title" data-long={solution.steps[index].title.length > LONG_STEP_TITLE ? '' : undefined}>
        {solution.steps[index].title}
      </span>
    </div>
  );
}

export interface WalkthroughCardProps extends SolutionStatusProps {
  visible?: boolean;
  referenceScene?: SolutionScene;
  onReferenceFocus?: (cues: readonly Cue[] | null) => void;
  prioritizeAnswer?: boolean;
  methodsPending?: boolean;
  state: AppState;
  outcome: SolveOutcome | null;
  solution: Solution | null;
  methodOptions: readonly SolutionMethodOption[];
  /** Every field of the task holds what it needs (`taskIsReady`). */
  ready: boolean;
  faces: readonly FigureFace[];
  sceneHoverPointId: string | null;
  /** What differs from the drawing the walkthrough began with; `null` when nothing does. */
  changes: LessonChanges | null;
  fullscreen: FullscreenControl;
  onStatementReferenceFocus: (reference: StatementReference | null) => void;
  /** “View …”: fly the camera to a step's viewpoint (`SolutionStep.view`). */
  onLookAlong?: (step: SolutionStep) => void;
  /** “Draw in true shape”: stand the flat drawing on a step's own plane. */
  onFlatten?: (step: SolutionStep) => void;
  onMethod: (method: SolutionMethod) => void;
  onAutomaticSolution?: () => void;
  onRoute: (route: RouteCode | null) => void;
  onCollapse: () => void;
  onExit: () => void;
  onReturnToStart: () => void;
  followBlockedReason?: string;
  /** The solver has an argument for the task as it stands (`useSolution`): the other source the card can switch to. */
  solverAvailable?: boolean;
  dispatch: (action: Action) => void;
}

/**
 * The solution walkthrough (D-099): the statement and the steps on a large card beside the
 * drawing, which stays fully editable.
 *
 * Its answer notation disclosure is local and reopens closed. Lesson progress remains in the
 * store (`revealed`, `revealedStage`, `activeStepId`), together with the answer's `hideAnswer`
 * and the drawing's `labelScale`, so folding the card preserves the lesson progress.
 *
 * The type size follows “View → Labels → Size” rather than a setting of its own: one choice
 * for the one complaint, “cannot be seen from the back desk”. The scale is the step's factor
 * over the default one, so the default size is the designed 24 px title and the larger steps
 * grow from it. A step that no longer fits scrolls inside the card (never the page); the
 * controls under it do not scroll away.
 *
 * Revealed steps are compact rows; the step in focus is written out below its row — it is
 * `activeStepId` when that names an open step, and with the final drawing chosen (no focus)
 * the last open step, the one the class has just read.
 */
export function WalkthroughCard({
  state,
  referenceScene,
  onReferenceFocus,
  outcome,
  solution,
  methodOptions,
  ready,
  methodsPending = false,
  computationPending = false,
  computationError = null,
  onRetryComputation,
  solutionNameConflict,
  onInspectNameConflict,
  faces,
  sceneHoverPointId,
  changes,
  fullscreen,
  onStatementReferenceFocus,
  onLookAlong,
  onFlatten,
  onMethod,
  onRoute,
  onAutomaticSolution,
  onCollapse,
  onExit,
  onReturnToStart,
  followBlockedReason,
  solverAvailable = false,
  dispatch,
  visible = true,
  prioritizeAnswer = false,
}: WalkthroughCardProps): ReactNode {
  const [closeActions, setCloseActions] = useState(false);
  useEffect(() => {
    if (closeActions) setCloseActions(false);
  }, [closeActions]);
  const runHeaderAction = (action: () => void) => () => {
    setCloseActions(true);
    action();
  };
  const steps = solution?.steps ?? [];
  const stepIds = steps.map((step) => step.id);
  const { total, revealed, waiting, allOpen, nextLabel, focus: index } = stepProgress(state, stepIds);
  // The teacher's own steps (D-104) need no task, no method and no computation: none of the solver's states applies to them.
  const teaching = state.walkthroughSource === 'teacher';
  const refusal = teaching ? null : followedRefusal(state, outcome);
  const methodBlocked =
    teaching || methodsPending || computationError ? null : methodBlockReason(methodOptions, state.solutionMethod, ready, refusal);
  const hasTeacherSteps = (state.scene.teacherSolution?.steps.length ?? 0) > 0;
  const showSwitch = hasTeacherSteps && (!teaching || solverAvailable);
  const answerWritten = solution === null || hasAnswer(solution);
  const solverLabel = methodOptions.find((option) => option.method === state.solutionMethod)?.label ?? '';
  const solvedPart = teaching ? null : statementSolvedPart(state.statement.parts);
  const answerLabel = teaching ? tr('Ответ учителя') : solvedPart ? tr('Ответ к пункту {{0}}', [solvedPart]) : tr('Ответ');
  const scale = labelScaleFactor(state.presentation.labelScale) / labelScaleFactor('normal');
  const spec = getTaskSpec(state.taskKind);
  const listRef = useRef<HTMLOListElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef<{ id: string; top: number } | null>(null);
  const solutionBefore = useRef(solution);
  const recalculated = useRef(false);
  const pressed = useRef(false);
  /** The teacher turns to another step or opens one: nothing of a recalculation is pending any more. */
  const turn = (action: Action, opening = false): void => {
    recalculated.current = false;
    placeRef.current = null;
    pressed.current = opening;
    dispatch(action);
  };
  const stepWhenHidden = useRef<string | null | undefined>(undefined);
  useLayoutEffect(() => {
    if (!visible) {
      stepWhenHidden.current = state.activeStepId;
      return;
    }
    // A tab return preserves its reading position unless the remote changed the focused step.
    if (index >= 0 && stepWhenHidden.current !== state.activeStepId) listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' });
    stepWhenHidden.current = state.activeStepId;
  }, [visible]);
  const openedBefore = useRef(revealed);
  const waitingBefore = useRef(waiting);

  /*
   * A recalculation does not take the class away from the place being read. A new unit of
   * length puts a step of its own in front of the list, and every row below it moves down by
   * its height; the browser's own scroll anchoring does nothing while the list stands at its
   * top, which is where a short list stays, and is switched off for the list besides
   * (`overflow-anchor`). So the step under discussion is measured on every commit and on every
   * scroll, and once the solution has been recomputed under it the list is scrolled by exactly
   * the distance that step moved. The step may be missing from the first commit after the
   * recalculation (the opened count follows the new list one commit later), so the
   * recalculation stays pending, with the old place kept, until the step is on the page
   * again, or until the teacher turns to another step (`turn`).
   */
  const anchorId = ((): string | null => {
    const at = steps.findIndex((step) => step.id === state.activeStepId);
    if (at >= 0 && at < revealed) return steps[at].id;
    return index >= 0 ? steps[index].id : null;
  })();
  const anchorRow = (): Element | undefined => {
    const at = anchorId === null ? -1 : steps.findIndex((step) => step.id === anchorId);
    return at >= 0 && at < revealed ? listRef.current?.children[at] : undefined;
  };
  const measurePlace = (): void => {
    if (!visible) return;
    const row = anchorRow();
    const scroll = scrollRef.current;
    if (row && scroll && anchorId !== null && !(recalculated.current && placeRef.current && placeRef.current.id !== anchorId)) {
      placeRef.current = { id: anchorId, top: row.getBoundingClientRect().top - scroll.getBoundingClientRect().top };
    }
  };
  useLayoutEffect(() => {
    if (solutionBefore.current !== solution) {
      solutionBefore.current = solution;
      recalculated.current = true;
    }
    const before = placeRef.current;
    if (!visible) return;
    const row = anchorRow();
    const scroll = scrollRef.current;
    if (recalculated.current && before && row && scroll && before.id === anchorId) {
      const moved = row.getBoundingClientRect().top - scroll.getBoundingClientRect().top - before.top;
      if (Math.abs(moved) > 0.5) scroll.scrollTop += moved;
      recalculated.current = false;
    }
    measurePlace();
  });

  /*
   * The step that was just opened comes to the teacher, instead of being scrolled to: a press
   * of the next step brings the row it opened — and its formulas, which grow downwards — into
   * view, as little as it takes (`nearest`). Only a press does it: a recalculation that lets the
   * opened count follow a new list is not the teacher asking for a step, and a step back
   * scrolls nothing either.
   */
  useLayoutEffect(() => {
    const opened = openedBefore.current;
    const wasWaiting = waitingBefore.current;
    openedBefore.current = revealed;
    waitingBefore.current = waiting;
    const completed = revealed === opened && wasWaiting && !waiting && revealed > 0;
    const byPress = pressed.current;
    pressed.current = false;
    if ((revealed <= opened && !completed) || index < 0 || !byPress) return;
    const list = listRef.current;
    list?.children[index]?.scrollIntoView({ block: 'nearest' });

    /*
     * The last press takes its own button away (it becomes a statement), and a keyboard standing
     * on it falls to the page — from where the whole application has to be tabbed through to come
     * back. The step that press opened takes the keyboard over instead; pressing it only
     * re-selects the step it is already on. Focus that went anywhere else is the teacher's own
     * and is left alone, which is why this asks whether it was dropped rather than moving it.
     */
    const holder = document.activeElement;
    const dropped = holder === document.body || (holder instanceof HTMLButtonElement && holder.disabled);
    if (revealed === total && !waiting && dropped) {
      list?.children[revealed - 1]?.querySelector('button')?.focus({ preventScroll: true });
    }
  }, [revealed, waiting, index, total]);

  /*
   * «Следить за ответом» is offered over a shown answer, and stays in place while it is on
   * — including over a refusal, which is where the teacher looks for the way out of it.
   */
  const followOffered = !teaching && (state.followAnswer || (solution !== null && !state.hideAnswer));
  const current = index >= 0 ? steps[index] : null;
  const atQuestion = waiting && index === revealed - 1;
  const hiddenAnswerInline =
    (ready || teaching) && solution !== null && answerWritten && refusal === null && state.hideAnswer && !state.followAnswer;
  const statement = statementParts(
    state,
    faces.map((face) => face.ids),
  );

  // Under the teacher's own steps the statement is what the teacher typed or a complete generated one, never a half-filled template (D-104).
  const showStatement = !teaching || state.statement.edited || ready;
  const showQuestion = !teaching && !statementOwnsQuestion(state);
  const { notation, control, events, host, description } = useSolutionHighlights({
    scene: referenceScene,
    onFocus: onReferenceFocus,
    state,
    revealed,
    index,
    solution: visible && (ready || teaching) ? solution : null,
    question: showQuestion,
    answer: answerWritten && refusal === null && !state.hideAnswer,
  });
  return (
    <section
      ref={host}
      {...events}
      className="walkthrough"
      aria-label={tr('Разбор решения')}
      data-testid="walkthrough"
      style={{ '--walkthrough-scale': scale } as CSSProperties}
    >
      <header className="walkthrough__head">
        <div className="walkthrough__title">
          <h2 className="walkthrough__heading">{tr('Разбор')}</h2>
          {teaching ? (
            <p className="walkthrough__unchecked" data-testid="teacher-solution-label">
              {tr('Решение учителя · площадка его не проверяла')}
            </p>
          ) : null}
        </div>
        {control}
        <Popover
          size="md"
          label={tr('Действия разбора')}
          placement="below"
          practiceTarget="walkthrough-actions"
          closeRequested={!visible || closeActions}
        >
          <div className="walkthrough__tools">
            {fullscreen.available ? (
              <Button onClick={runHeaderAction(fullscreen.toggle)}>
                {fullscreen.active ? tr('Выйти из полноэкранного режима') : tr('Во весь экран')}
              </Button>
            ) : null}
            <Button onClick={runHeaderAction(onCollapse)} title={tr('Убрать карточку: шаги останутся на нижней панели')}>
              {tr('Свернуть')}
            </Button>
            <Button className="walkthrough__exit" onClick={runHeaderAction(onExit)}>
              {tr('Вернуться к задаче')}
            </Button>
          </div>
        </Popover>
      </header>

      <span className="sr-only" aria-live="polite">
        {description}
      </span>
      <div
        className="walkthrough__scroll"
        ref={scrollRef}
        onScroll={measurePlace}
        tabIndex={0}
        aria-label={tr('Решение')}
        aria-keyshortcuts={notation?.targets.length ? 'ArrowLeft ArrowRight Enter' : undefined}
      >
        {showStatement ? <StatementView parts={statement} activePointId={sceneHoverPointId} onFocus={onStatementReferenceFocus} /> : null}

        {showSwitch ? (
          <SourceSwitch
            source={state.walkthroughSource}
            solverLabel={solverLabel}
            onChange={(source) => dispatch({ type: 'set-walkthrough-source', source })}
          />
        ) : null}

        {!ready && !teaching ? (
          <Callout kind="info">
            <p>{tr('Данные задачи заполнены не полностью.')}</p>
            <Button onClick={onExit}>{tr('Вернуться к задаче')}</Button>
          </Callout>
        ) : (
          <>
            {solvedPart ? <p className="solution__question">{tr('Решение пункта {{0}}', [solvedPart])}</p> : null}
            {solution && showQuestion ? <p className="solution__question">{referenceText(solution.question, notation?.question)}</p> : null}
            {solution && solution.warnings.length > 0 ? (
              <Callout kind="info">
                {solution.warnings.map((warning, at) => (
                  <div key={warning}>{referenceText(warning, notation?.warnings[at])}</div>
                ))}
              </Callout>
            ) : null}

            {teaching ? null : (
              <MethodChooser
                method={state.solutionMethod}
                options={methodOptions}
                status={computationError ? 'error' : methodsPending ? 'pending' : undefined}
                ready={ready}
                formulaOnly={spec.slots.some(
                  (field) => field.target !== undefined && usesBodyFormulas(state.taskKind, targetFieldValue(state, field)),
                )}
                reason={methodBlocked}
                onChange={onMethod}
                routes={solution?.routes}
                route={solution?.route}
                selectedArgument={state.solutionProgress?.walkthrough?.selection.kind === 'argument'}
                onAutomatic={onAutomaticSolution}
                routeLabel={solution?.routeLabel}
                routeFallback={solution?.routeFallback === true}
                onRoute={onRoute}
              />
            )}

            {teaching ? null : (
              <SolutionStatus
                computationPending={computationPending}
                computationError={computationError}
                onRetryComputation={onRetryComputation}
                solutionNameConflict={solutionNameConflict}
                onInspectNameConflict={onInspectNameConflict}
              />
            )}
            {!teaching && outcome && !outcome.ok && !methodBlocked && !refusal ? (
              <Callout kind="error" live="assertive">
                {outcome.error}
              </Callout>
            ) : null}

            {solution ? (
              <>
                {revealed > 0 ? (
                  <ol className="steps steps--walkthrough" ref={listRef}>
                    {steps.slice(0, revealed).map((step, at) => {
                      const isCurrent = at === index;
                      const closed = waiting && at === revealed - 1;
                      const active = state.activeStepId === step.id;
                      return (
                        <li key={step.id} className={isCurrent ? 'is-current' : undefined}>
                          <button
                            type="button"
                            data-practice-target={step.id === 'distance' ? 'solution-distance' : undefined}
                            data-step-stage={closed ? 'question' : 'full'}
                            className={`step${active ? ' is-active' : ''}${isCurrent ? ' is-current' : ''}`}
                            aria-pressed={active}
                            aria-current={isCurrent ? 'step' : undefined}
                            onClick={() => turn({ type: 'set-active-step', id: step.id })}
                          >
                            <span className="step__head">
                              <span className="step__number">{at + 1}</span>
                              <span className="step__title" data-long={step.title.length > LONG_STEP_TITLE ? '' : undefined}>
                                {referenceText(step.title, notation?.titles[at])}
                              </span>
                            </span>
                          </button>
                          {isCurrent ? (
                            <div
                              className="walkthrough__step"
                              data-testid="walkthrough-step"
                              data-step-stage={atQuestion ? 'question' : 'full'}
                            >
                              {atQuestion ? (
                                <p className="step__closed">{tr('Вычисление пока скрыто')}</p>
                              ) : (
                                <>
                                  {/* The teacher's step reads as the editor writes it: title, prose, formulas. */}
                                  {teaching && step.note ? (
                                    <p className="step__note step__note--first">{referenceText(step.note, notation?.note)}</p>
                                  ) : null}
                                  <div className="walkthrough__lines">
                                    {step.lines.map((line, lineIndex) => (
                                      <Formula
                                        key={lineIndex}
                                        tex={teaching ? proseTex(line) : line}
                                        block
                                        fit
                                        verbatim={teaching}
                                        references={notation?.lines[lineIndex]}
                                      />
                                    ))}
                                  </div>
                                  {!teaching && step.note ? <p className="step__note">{referenceText(step.note, notation?.note)}</p> : null}
                                </>
                              )}
                              {step.view && (onLookAlong || onFlatten) ? (
                                <div className="walkthrough__views">
                                  {onLookAlong ? (
                                    <Button onClick={() => onLookAlong(step)}>{tr('Взглянуть {{0}}', [step.view.along])}</Button>
                                  ) : null}
                                  {onFlatten && step.view.trueShape ? (
                                    <FlattenButton size="md" plane={step.view.plane} onPress={() => onFlatten(step)} />
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="walkthrough__closed">{trRich('Нажмите «{{0}}», чтобы открыть первый шаг.', [nextLabel])}</p>
                )}
                {revealed > 0 ? (
                  <div className="steps-footer">
                    <Button
                      size="sm"
                      variant={state.activeStepId === null ? 'default' : 'ghost'}
                      onClick={() => turn({ type: 'set-active-step', id: null })}
                    >
                      {tr('Итоговый чертёж')}
                    </Button>
                    {teaching ? null : (
                      <span className="legend">
                        <span className="legend__item" style={{ color: 'var(--cue-a)' }}>
                          {tr('первый объект')}
                        </span>
                        <span className="legend__item" style={{ color: 'var(--cue-b)' }}>
                          {tr('второй объект')}
                        </span>
                        <span className="legend__item" style={{ color: 'var(--cue-result)' }}>
                          {tr('ответ')}
                        </span>
                      </span>
                    )}
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </div>

      {(ready || teaching) && answerWritten && !hiddenAnswerInline && (solution || refusal !== null || state.followAnswer) ? (
        <div className="walkthrough__answer">
          <div className="answer" aria-live="polite" data-practice-target="answer" data-testid="walkthrough-answer">
            <span className="answer__label">{answerLabel}</span>
            {refusal !== null ? (
              <span className="answer__refusal" data-testid="answer-refusal">
                {refusal}
              </span>
            ) : state.hideAnswer || !solution ? (
              <span className="answer__hidden">{tr('скрыт')}</span>
            ) : (
              <span className="answer__value">
                {solution.answerText !== undefined ? (
                  <span className="answer__words" data-testid="answer-words">
                    {referenceText(solution.answerText, notation?.answerText)}
                  </span>
                ) : null}
                <Formula
                  tex={teaching ? proseTex(solution.answerTex) : solution.answerTex}
                  verbatim={teaching}
                  references={notation?.answerTex}
                />
              </span>
            )}
          </div>

          {refusal === null && solution && !state.hideAnswer ? (
            <AnswerDefinitions
              key={JSON.stringify([state.taskKind, state.solutionMethod, state.solutionRoute, solution.question])}
              definitions={solution.answerDefinitions}
              revision={solution}
              preserveOpen={state.followAnswer}
            />
          ) : null}

          {followOffered ? (
            <div className="answer-follow">
              <Switch
                checked={state.followAnswer}
                onChange={(value) => dispatch({ type: 'set-follow-answer', value })}
                label={tr('Следить за ответом')}
                disabled={followBlockedReason !== undefined}
              />
              {followBlockedReason ? (
                <p className="hint hint--tight">{followBlockedReason}</p>
              ) : state.followAnswer ? (
                <p className="hint hint--tight">
                  {tr('Двигайте точку или меняйте размер — ответ и открытые шаги пересчитаются. Другая правка задачи снова скроет ответ.')}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {changes ? (
        <div className="walkthrough__changes" data-testid="lesson-changes" role="status">
          <div className="walkthrough__changes-text">
            <strong>{tr('Изменено во время разбора')}</strong>
            <span>{lessonChangesText(changes)}</span>
          </div>
          <Button onClick={onReturnToStart}>{tr('Вернуть чертёж к началу разбора')}</Button>
        </div>
      ) : null}

      {solution ? (
        <div className="walkthrough__nav" role="group" aria-label={tr('Шаги решения')} data-practice-target="solution-next">
          <div className="walkthrough__steps">
            <Button onClick={() => turn({ type: 'reveal-prev', stepIds })} disabled={revealed === 0}>
              {tr('‹ Шаг назад')}
            </Button>
            <span className="walkthrough__progress">
              <span className="walkthrough__counter" role="status" aria-live="polite">
                {current ? tr('Шаг {{0}} из {{1}}', [index + 1, total]) : tr('Шагов: {{0}}', [total])}
              </span>
              {/* An indicator, not controls: no presses, and no place in the Tab order. */}
              <span className="walkthrough__dots" role="img" aria-label={tr('Открыто шагов: {{0}} из {{1}}', [revealed, total])}>
                {stepIds.map((id, dot) => (
                  <span
                    key={id}
                    className={`walkthrough__dot${dot < revealed ? ' is-open' : ''}${dot === index ? ' is-current' : ''}`}
                    aria-hidden="true"
                  />
                ))}
              </span>
            </span>
            <Button
              variant={prioritizeAnswer ? 'default' : 'primary'}
              practiceTarget="solution-step"
              disabled={allOpen}
              onClick={() => turn({ type: 'reveal-next', stepIds }, true)}
            >
              {allOpen ? (
                tr('Все шаги показаны')
              ) : (
                <>
                  {nextLabel}
                  <span aria-hidden="true"> ›</span>
                </>
              )}
            </Button>
          </div>
          <div className="walkthrough__more-controls">
            {refusal === null && answerWritten ? (
              <div className="walkthrough__answer-control">
                {hiddenAnswerInline ? (
                  <span className="answer answer--inline" aria-live="polite" data-practice-target="answer" data-testid="walkthrough-answer">
                    <span className="answer__label">{answerLabel}</span> <span className="answer__hidden">{tr('скрыт')}</span>
                  </span>
                ) : null}
                <Button
                  variant={prioritizeAnswer ? 'primary' : 'default'}
                  practiceTarget="answer-reveal"
                  onClick={() => dispatch({ type: 'toggle-hide-answer' })}
                >
                  {state.hideAnswer ? tr('Показать ответ') : tr('Скрыть ответ')}
                </Button>
              </div>
            ) : null}
            {!allOpen ? (
              <Button variant="ghost" onClick={() => turn({ type: 'reveal-all', stepIds }, true)}>
                {tr('Показать все шаги')}
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => turn({ type: 'collapse-steps' })}>
                {tr('Свернуть шаги')}
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
