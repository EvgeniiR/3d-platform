import { tr } from '../i18n/messages';
import { trRich } from './trRich';
/**
 * The problem column: the statement of the task, the data it asks for and the method, and the one
 * press that opens the solution walkthrough. The solution itself is explained on the walkthrough's
 * card (`Walkthrough.tsx`), not here.
 */

import { type PointerEvent, type ReactNode, useMemo, useRef, useState } from 'react';
import type { Action, AppState } from '../app/store';
import { taskReplacementConfirmation } from '../app/taskChange';
import type { StatementReference } from '../app/document';
import { displayName } from '../math/format';
import type { Pt, SolveOutcome, TaskKind } from '../solve/types';
import { offeredTaskSpecs } from '../solve/kindActivation';
import type { SolutionMethodOption } from '../solve/methods';
import { followedRefusal as refusalOf, methodBlockReason, targetFieldValue, taskIsReady } from '../app/taskReadiness';
import {
  FIGURE_TARGET,
  TASK_GROUPS,
  getTaskSpec,
  isPlaneSlotValue,
  slotFilled,
  slotHasValue,
  slotIds,
  targetTakes,
  usesBodyFormulas,
  type SlotSpec,
} from '../solve/types';
import { sectionOnPlane, sectionPlaneRef } from '../model/sceneObjects';
import { describePlane, describeSection } from '../model/sceneWording';
import { planSectionFromTask, sectionShifted, type SectionPlanePlan } from '../app/sectionConstructions';
import { planTaskConstruction, taskConstructionHint } from '../app/taskConstruction';
import type { FigureFace } from '../model/figure';
import type { ResolvedScene, Scene } from '../model/types';
import { statementNamesTaskField, taskFieldsMissingFromStatement } from '../app/statementTokens';
import { generatedStatementWarning } from '../tasks/statement';
import { classVariantsEligibility, classVariantsRefusalText } from '../tasks/classVariants';
import { Button, Callout, Chip, ExplainToggle, Explanation, Field, Section, Select, useExplanation } from './atoms';
import { ConfirmModal } from './Modals';
import { useClassVariantsTask } from './useClassVariantsTask';
import { StatementEditor } from './StatementEditor';
import { MethodChooser } from './MethodChooser';
import { SolutionStatus, type SolutionStatusProps } from './SolutionStatus';
import { stepProgress } from './stepProgress';

export interface TaskPanelProps extends SolutionStatusProps {
  methodsPending?: boolean;
  onAutomaticSolution?: () => void;
  opening?: boolean;
  state: AppState;
  /** The existing solver question projection, excluding unrelated lesson additions. */
  classVariantsSource?: Scene;
  points: readonly Pt[];
  outcome: SolveOutcome | null;
  methodOptions: readonly SolutionMethodOption[];
  solveBlocked: string | null;
  faces: readonly FigureFace[];
  /**
   * The scene's coordinates, resolved once above.
   *
   * “Construct a section in the drawing” needs them: whether that press is available is a
   * question of geometry, answered by the very `planSectionFromTask` the reducer obeys.
   */
  resolved: ResolvedScene;
  /** The round bodies of the scene — the subject of a section is chosen from them. */
  bodies: readonly { id: string; label: string }[];
  /** Polyhedra on chosen points — measured and named, never cut; `error` says why one cannot be built. */
  polyhedra: readonly { id: string; label: string; error: string | null }[];
  sceneHoverPointId: string | null;
  onStatementReferenceFocus: (reference: StatementReference | null) => void;
  statementPickActive: boolean;
  pickedStatementReference: StatementReference | null;
  onStartStatementPick: () => void;
  onCancelStatementPick: () => void;
  /** “Solution walkthrough”: prepare the explanation and open its card beside the drawing. */
  onOpenWalkthrough: () => void;
  onOpenExploration?: () => void;
  explorationDisabled?: boolean;
  explorationHint?: string;
  progressNotice?: string | null;
  progressRestoring?: boolean;
  onRetrySavedProgress?: () => void;
  onDiscardSavedProgress?: () => void;
  /**
   * Asks for «Варианты задачи». The dialog itself is not drawn here: this panel sits in a column that
   * can be folded away (and is inert while it is), and a dialog kept in it would fold with it and come
   * back when the column does. The app draws it above the columns.
   */
  onOpenClassVariants?: () => void;
  dispatch: (action: Action) => void;
}

export function TaskPanel({
  state,
  classVariantsSource,
  points,
  outcome,
  methodOptions,
  solveBlocked,
  methodsPending = false,
  onAutomaticSolution,
  computationPending = false,
  computationError = null,
  onRetryComputation,
  solutionNameConflict,
  onInspectNameConflict,
  opening = false,
  faces,
  resolved,
  bodies,
  polyhedra,
  sceneHoverPointId,
  onStatementReferenceFocus,
  statementPickActive,
  pickedStatementReference,
  onStartStatementPick,
  onCancelStatementPick,
  onOpenWalkthrough,
  onOpenExploration,
  explorationDisabled = false,
  explorationHint,
  progressNotice,
  progressRestoring = false,
  onRetrySavedProgress,
  onDiscardSavedProgress,
  onOpenClassVariants,
  dispatch,
}: TaskPanelProps): ReactNode {
  const panelRef = useRef<HTMLDivElement>(null);
  const statementWarning = generatedStatementWarning(state);
  const spec = getTaskSpec(state.taskKind);
  const nameOf = (id: string) => displayName(points.find((point) => point.id === id)?.name ?? '?');
  /** What a field holds, written the way its chip and the statement write it. */
  const fieldText = (key: string): string => {
    const value = state.slots[key];
    return isPlaneSlotValue(value) ? describePlane(state.scene, value, 'field') : slotIds(value).map(nameOf).join('');
  };
  const hasFigure = state.scene.points.some((point) => point.role === 'vertex');
  const targetValue = (field: SlotSpec): string => targetFieldValue(state, field);
  const ready = taskIsReady(state);
  const solution = outcome?.ok ? outcome.solution : null;
  const followedRefusal = refusalOf(state, outcome);
  const methodBlocked =
    methodsPending || computationError ? null : methodBlockReason(methodOptions, state.solutionMethod, ready, followedRefusal);
  const hasTaskData = Object.values(state.slots).some(slotHasValue);
  const [pendingKind, setPendingKind] = useState<TaskKind | null>(null);
  /*
   * The variants button stays visible; structural refusals explain its disabled state. The finer
   * refusals are explained in the dialog itself. The check rebuilds the figure a few times (a couple of
   * milliseconds), and this panel renders on every keystroke in the statement, so it is memoised on what it
   * reads. The dialog follows the task live: when it changes while the dialog is open (an undo, any edit) the
   * dialog compares it with the question the set was made for; the dialog itself holds a change of the
   * document object that means nothing (a title saved) from restarting anything.
   */
  const classVariantsTask = useClassVariantsTask(state, null, undefined, classVariantsSource);
  const variantsEligibility = useMemo(() => classVariantsEligibility(classVariantsTask), [classVariantsTask]);
  const variantsBlocked = !ready
    ? tr('Заполните все данные задачи, чтобы подобрать варианты.')
    : !variantsEligibility.ok
      ? classVariantsRefusalText(variantsEligibility.code)
      : null;
  // What each block of the setup does is read on request, from a "?" in its heading.
  const statementHelp = useExplanation();
  const dataHelp = useExplanation();

  const chooseKind = (kind: TaskKind) => {
    if (kind === state.taskKind) return;
    if (taskReplacementConfirmation(state, kind)) setPendingKind(kind);
    else dispatch({ type: 'set-task-kind', kind });
  };

  // The values of the fields already stand in the statement text as placeholders. Listing
  // them once more as a line would create a third form of one and the same thing; the line
  // stays only for fields the statement does not name.
  /**
   * A “Plane section” task whose plane is filled can put that cut on the drawing.
   * `null` for every other task and for an incomplete plane: there is nothing to build.
   *
   * Whether the press is available, and what it says when it is not, is decided by the one
   * module the reducer obeys too (D-072) — including the case the panel used to miss: a
   * task about a cylinder, whose cut is not this object at all.
   */
  const sectionFromTask = useMemo(
    // Memoised because the answer costs a walk of the figure in exact arithmetic, while
    // this panel re-renders on every keystroke in the statement.
    () => planSectionFromTask(state.scene, resolved, faces, state.taskKind, state.slots),
    [state.scene, resolved, faces, state.taskKind, state.slots],
  );

  /**
   * The press of a construction task — a pair of parallel sections, a line through a point
   * or the projection of a point. Like the section press it is decided by the module the
   * reducer obeys too (D-072); `null` when the task has none or its fields are not filled yet.
   */
  const constructionFromTask = useMemo(
    () => planTaskConstruction(state.scene, resolved, faces, state.taskKind, state.slots),
    [state.scene, resolved, faces, state.taskKind, state.slots],
  );

  const unnamedFields = taskFieldsMissingFromStatement(state);

  /*
   * The same thought carried into the editing form: two views of one state must not be
   * two lists of the same fields.
   *
   * When a linked statement names every task field, each field already stands in the
   * sentence as its own placeholder — clicked to arm it, crossed out to clear it, filled
   * by the very actions the rows below send (D-061). Repeating the rows underneath said
   * nothing new and pushed “Solve”, the main action of the product, past the bottom of
   * the screen. So the block keeps its heading and gives the rows back on request.
   *
   * A field the statement does not name is the one case where the two views genuinely
   * differ, and this block is where that difference is stated and repaired — so a block
   * holding any unnamed field never folds. A plain-text statement has no placeholders at
   * all: there the block is the only surface of the task data and always stays open.
   *
   * Folded or unfolded is state of this screen and not of the lesson: it lives in the
   * component, and so is absent from the document, the undo companion, autosave, the
   * exported file, and the share link.
   */
  const dataFoldable = state.statement.mode === 'scene' && unnamedFields.length === 0;
  const [dataOpen, setDataOpen] = useState(false);
  const dataShown = !dataFoldable || dataOpen;
  /*
   * The one line under «Разбор решения»: why it cannot be pressed, or what the press will do.
   * The reason a method is unavailable stands under the method itself.
   */
  const total = solution?.steps.length ?? 0;
  const walkthroughHint = !ready
    ? tr('Заполните все данные задачи.')
    : solveBlocked
      ? solveBlocked
      : methodBlocked
        ? tr('Выберите доступный метод решения.')
        : state.solutionStale
          ? state.solutionStaleCause === 'drawing'
            ? tr('Чертёж изменился — разбор начнётся с первого шага.')
            : tr('Задача изменилась — разбор начнётся заново.')
          : state.solved && state.revealed > 0 && total > 0
            ? tr('Разбор продолжится с шага {{0}} из {{1}}', [
                stepProgress(state, solution?.steps.map((step) => step.id) ?? []).focus + 1,
                total,
              ])
            : tr('Ответ и шаги останутся скрытыми, пока вы их не откроете');

  return (
    <div className="panel task-panel" ref={panelRef}>
      {pendingKind ? (
        <ConfirmModal
          title={taskReplacementConfirmation(state, pendingKind)?.title ?? tr('Изменить тип задачи?')}
          consequence={taskReplacementConfirmation(state, pendingKind)?.consequence ?? ''}
          confirmLabel={taskReplacementConfirmation(state, pendingKind)?.confirmLabel ?? tr('Заменить условие и данные')}
          onConfirm={() => dispatch({ type: 'set-task-kind', kind: pendingKind })}
          onClose={() => setPendingKind(null)}
        />
      ) : null}

      <Section title={tr('Задача')} titleHidden>
        <div className="task-setup">
          <label className="field">
            <span className="field__label">{tr('Что найти')}</span>
            <select
              className="select select--wide"
              value={state.taskKind}
              onChange={(event) => chooseKind(event.target.value as TaskKind)}
              aria-label={tr('Что найти')}
              data-practice-target="task-kind"
            >
              {TASK_GROUPS.map((group) => (
                <optgroup key={group.id} label={group.title}>
                  {offeredTaskSpecs(state.taskKind)
                    .filter((candidate) => candidate.group === group.id)
                    .map((candidate) => (
                      <option key={candidate.kind} value={candidate.kind}>
                        {candidate.title}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>

          <div className="task-subsection">
            <div className="task-subsection__head">
              <div className="task-subsection__title">
                <h3>{tr('Условие')}</h3>
                <ExplainToggle explanation={statementHelp} subject={tr('Условие')} />
              </div>
            </div>
            <StatementEditor
              explanation={statementHelp}
              state={state}
              faces={faces}
              sceneHoverPointId={sceneHoverPointId}
              onReferenceFocus={onStatementReferenceFocus}
              dispatch={dispatch}
              scenePickActive={statementPickActive}
              pickedReference={pickedStatementReference}
              onStartScenePick={onStartStatementPick}
              onCancelScenePick={onCancelStatementPick}
            />
            {unnamedFields.length > 0 ? (
              <Callout kind="info">
                {trRich(
                  'Условие не называет: {{0}}. Решение всё равно строится по этим полям — вернуть их в текст можно в «Данных задачи».',
                  [unnamedFields.map((field) => field.label).join(', ')],
                )}
              </Callout>
            ) : null}
          </div>

          <div className="task-subsection" data-practice-target="task-data">
            <div className="task-subsection__head">
              <div className="task-subsection__title">
                <h3>{tr('Данные задачи')}</h3>
                <ExplainToggle explanation={dataHelp} subject={tr('Данные задачи')} />
              </div>
              <div className="task-subsection__actions">
                {/*
                  «Очистить данные» clears every field at once, so it belongs to the rows
                  it clears and appears with them. Folded, nothing is lost: each field is
                  named by the statement and carries its own cross there (D-061), and the
                  bulk form is one press away. A destructive button standing over rows
                  that are not on screen would be the same defect in mirror.
                */}
                {dataShown ? (
                  <Button size="sm" variant="ghost" disabled={!hasTaskData} onClick={() => dispatch({ type: 'clear-slots' })}>
                    {tr('Очистить данные')}
                  </Button>
                ) : null}
                {dataFoldable ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    ariaExpanded={dataOpen}
                    ariaControls="task-data-slots"
                    onClick={() => setDataOpen(!dataOpen)}
                  >
                    {dataOpen ? tr('Скрыть поля') : tr('Показать поля')}
                  </Button>
                ) : null}
              </div>
            </div>
            <Explanation explanation={dataHelp}>
              <p className="hint hint--tight task-data-hint">
                {dataShown
                  ? tr('Поля здесь и в условии связаны. Нажмите поле, затем укажите объект на чертеже.')
                  : tr('Все поля есть в условии. Нажмите нужное поле в тексте, затем укажите объект на чертеже.')}
              </p>
            </Explanation>
            <div className="slots" id="task-data-slots" hidden={!dataShown}>
              {spec.slots.map((field) => {
                const named = statementNamesTaskField(state, field.key);
                /**
                 * A field the statement does not name is the only place where the two forms of
                 * one state diverge: the teacher may write a linked statement in their own
                 * words (D-012). The divergence is therefore visible here and is repaired with
                 * one button instead of staying silent.
                 */
                const unnamed =
                  state.statement.mode === 'scene' && !named ? (
                    <p className="slot__unnamed">
                      <span>{tr('Условие не называет это поле')}</span>
                      <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'mention-task-field', key: field.key })}>
                        {tr('Вернуть в условие')}
                      </Button>
                    </p>
                  ) : null;
                const focusField = {
                  // A mouse's hover only: a tap raises the compatibility events and never ends them.
                  onPointerEnter: (event: PointerEvent) => {
                    if (event.pointerType === 'mouse') onStatementReferenceFocus({ kind: 'taskField', key: field.key });
                  },
                  onPointerLeave: (event: PointerEvent) => {
                    if (event.pointerType === 'mouse') onStatementReferenceFocus(null);
                  },
                };
                if (field.target) {
                  const value = targetValue(field);
                  // «многогранник» is offered only where there is one: on a scene of
                  // round bodies the reducer refuses that value, and a list has no
                  // business showing a choice that cannot be made.
                  const figureOption = targetTakes(field.target, 'figure') && hasFigure;
                  // A polyhedron on points is offered only to a field that takes one, and an
                  // object that cannot be built says so in its option instead of vanishing.
                  const offeredBodies = targetTakes(field.target, 'body') ? bodies : [];
                  const offeredPolyhedra = targetTakes(field.target, 'polyhedron') ? polyhedra : [];
                  const options = [
                    ...(figureOption ? [{ value: FIGURE_TARGET, label: tr('многогранник') }] : []),
                    ...(figureOption && field.defaultTarget !== null
                      ? []
                      : [
                          {
                            value: '',
                            label: offeredBodies.length + offeredPolyhedra.length > 0 ? tr('выберите тело') : tr('нет вычисляемых тел'),
                          },
                        ]),
                    ...offeredBodies.map((body) => ({ value: body.id, label: body.label })),
                    ...offeredPolyhedra.map((item) => ({
                      value: item.id,
                      label: item.error ? tr('{{0}} (не построен)', [item.label]) : item.label,
                    })),
                  ];
                  return (
                    <div className={'slot' + (value ? ' is-full' : '')} key={field.key} {...focusField}>
                      <Field label={field.label}>
                        <Select
                          value={value}
                          onChange={(next) => dispatch({ type: 'set-slot-target', key: field.key, value: next })}
                          options={options}
                          ariaLabel={field.label}
                        />
                      </Field>
                      <Button
                        size="sm"
                        active={state.activeSlot === field.key}
                        disabled={bodies.length + polyhedra.length === 0 && !figureOption}
                        onClick={() => dispatch({ type: 'set-active-slot', key: state.activeSlot === field.key ? null : field.key })}
                      >
                        {state.activeSlot === field.key ? tr('Остановить выбор') : tr('Выбрать на чертеже')}
                      </Button>
                      {unnamed}
                    </div>
                  );
                }
                const chosen = slotIds(state.slots[field.key]);
                // A plane given by parallelism is one value, not points to count: one chip
                // names it whole, and its «×» clears the field.
                const givenPlane = isPlaneSlotValue(state.slots[field.key]);
                const isActive = state.activeSlot === field.key;
                const isFull = slotFilled(field, state.slots[field.key]);
                return (
                  <div key={field.key} className={`slot${isActive ? ' is-active' : ''}${isFull ? ' is-full' : ''}`} {...focusField}>
                    <div className="slot__row">
                      <button
                        type="button"
                        className="slot__select"
                        aria-pressed={isActive}
                        // A click on the row does the same as a click on the placeholder in the text:
                        // the field starts waiting for an object. The chosen value does not vanish —
                        // the cross erases it, and the same cross stands at the placeholder.
                        onClick={() => dispatch({ type: 'set-active-slot', key: isActive ? null : field.key })}
                      >
                        <span className="slot__label">{field.label}</span>
                        {givenPlane ? null : (
                          <span className="slot__count" aria-live="polite">
                            {chosen.length}/{field.count}
                          </span>
                        )}
                        <span className="slot__action">{isActive ? tr('Остановить выбор') : tr('Выбрать на чертеже')}</span>
                      </button>
                      {chosen.length > 0 ? (
                        <button
                          type="button"
                          className="slot__clear"
                          aria-label={tr('Очистить поле «{{0}}»', [field.label])}
                          onClick={() => dispatch({ type: 'restart-slot', key: field.key })}
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                    <div className="slot__chips">
                      {givenPlane ? (
                        <Chip
                          onRemove={() => dispatch({ type: 'slot-remove-point', key: field.key, index: 0 })}
                          removeLabel={tr('Убрать плоскость из поля «{{0}}»', [field.label])}
                        >
                          {fieldText(field.key)}
                        </Chip>
                      ) : (
                        chosen.map((id, index) => (
                          <Chip
                            key={`${id}-${index}`}
                            onRemove={() => dispatch({ type: 'slot-remove-point', key: field.key, index })}
                            removeLabel={tr('Убрать точку {{0}} из поля «{{1}}»', [nameOf(id), field.label])}
                          >
                            {nameOf(id)}
                          </Chip>
                        ))
                      )}
                      {!isFull ? (
                        <select
                          className="slot__picker"
                          value=""
                          aria-label={tr('Добавить точку: {{0}}', [field.label])}
                          onChange={(event) => {
                            if (event.target.value) dispatch({ type: 'slot-add-point', key: field.key, id: event.target.value });
                          }}
                        >
                          <option value="">{tr('+ точка')}</option>
                          {points.map((point) => (
                            <option key={point.id} value={point.id}>
                              {displayName(point.name)}
                            </option>
                          ))}
                        </select>
                      ) : null}
                    </div>
                    {unnamed}
                  </div>
                );
              })}
            </div>
            {/*
              The plane is named; the cut itself can be on the drawing before the task is
              solved. The section is an object of the scene (D-092), and the task's target
              and three points define it, so this is the one press that turns the task's
              data into something the class can look at. The same plane over the same body
              is the same section (D-039), and the reducer refuses the second copy in the
              same words this hint uses.
            */}
            {sectionFromTask ? (
              <div className="task-subsection__actions" data-task-action="add-section">
                <Button
                  size="sm"
                  disabled={!sectionFromTask.ok || sectionFromTask.existing}
                  onClick={() => dispatch({ type: 'add-section-from-task' })}
                >
                  {tr('Построить сечение на чертеже')}
                </Button>
                {/*
                  A disabled press says why, in the sentence the object itself would
                  carry. When the cut is already there it is named, so the teacher can
                  find it in the catalogue instead of pressing again.
                */}
                {!sectionFromTask.ok ? (
                  <p className="hint hint--tight" data-testid="section-from-task-refusal">
                    {sectionFromTask.reason}
                  </p>
                ) : sectionFromTask.existing ? (
                  <p className="hint hint--tight">
                    {/* The object on these three points may have its plane moved: then it
                        stands on the drawing, but is not the cut this task asks about, and
                        the sentence says how to make it that cut again. */}
                    {existingSectionHint(state.scene, sectionFromTask)}
                  </p>
                ) : null}
              </div>
            ) : null}
            {/* The answer of a construction task is the construction; only this press puts it on the drawing. */}
            {constructionFromTask ? (
              <div className="task-subsection__actions" data-task-action="add-construction">
                <Button
                  size="sm"
                  disabled={!constructionFromTask.plan.ok || constructionFromTask.plan.done}
                  onClick={() => dispatch({ type: 'add-construction-from-task' })}
                >
                  {constructionFromTask.label}
                </Button>
                {taskConstructionHint(state.scene, constructionFromTask) ? (
                  <p className="hint hint--tight" data-testid="construction-from-task-hint">
                    {taskConstructionHint(state.scene, constructionFromTask)}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        {statementWarning ? (
          <Callout kind="info" live="polite">
            <strong>{tr('Условие нужно дополнить')}</strong>
            <p>{statementWarning}</p>
            <Button
              onClick={() => {
                requestAnimationFrame(() =>
                  panelRef.current?.querySelector<HTMLElement>(`[aria-label="${tr('Условие, связанное с фигурой')}"]`)?.focus(),
                );
              }}
            >
              {tr('Дополнить условие')}
            </Button>
          </Callout>
        ) : null}
        <MethodChooser
          method={state.solutionMethod}
          options={methodOptions}
          status={computationError ? 'error' : methodsPending ? 'pending' : undefined}
          ready={ready}
          /* D-091: only a body task answered by the body's own formula has nothing to
             compare. Over the polyhedron these same kinds are ordinary figure tasks and
             keep the method list, unavailable methods included with their reason. */
          formulaOnly={spec.slots.some((field) => field.target !== undefined && usesBodyFormulas(state.taskKind, targetValue(field)))}
          reason={methodBlocked}
          onChange={(method) => dispatch({ type: 'set-solution-method', method })}
          routes={solution?.routes}
          route={solution?.route}
          selectedArgument={state.solutionProgress?.walkthrough?.selection.kind === 'argument'}
          onAutomatic={onAutomaticSolution ?? (() => dispatch({ type: 'automatic-solution-choice' }))}
          routeLabel={solution?.routeLabel}
          routeFallback={solution?.routeFallback === true}
          onRoute={(route) => dispatch({ type: 'set-solution-route', route })}
        />
        <SolutionStatus
          computationPending={computationPending}
          computationError={computationError}
          onRetryComputation={onRetryComputation}
          solutionNameConflict={solutionNameConflict}
          onInspectNameConflict={onInspectNameConflict}
        />
        {progressNotice || progressRestoring ? (
          <Callout kind="info" live="polite">
            <p>{progressNotice ?? tr('Проверяем сохранённое решение и прогресс…')}</p>
            {progressNotice && onRetrySavedProgress ? <Button onClick={onRetrySavedProgress}>{tr('Повторить проверку')}</Button> : null}
            {onDiscardSavedProgress ? (
              <Button variant="ghost" onClick={onDiscardSavedProgress}>
                {tr('Открыть без сохранённого прогресса')}
              </Button>
            ) : null}
          </Callout>
        ) : null}
        <div className="solve-row" data-practice-target="solve">
          <Button
            variant="primary"
            practiceTarget="solve-run"
            onClick={onOpenWalkthrough}
            disabled={!ready || solveBlocked !== null || methodBlocked !== null || opening}
          >
            {tr('Разбор решения')}
          </Button>
          {onOpenExploration ? (
            <Button className="exploration-entry" onClick={onOpenExploration} disabled={!ready || explorationDisabled}>
              {tr('Исследовать решение')}
            </Button>
          ) : null}
          {/* Beside the walkthrough, not in the section header: the header is hidden, and an action there
              made a whole row for one small button at the far edge. */}
          {onOpenClassVariants ? (
            <Button
              onClick={onOpenClassVariants}
              disabled={variantsBlocked !== null}
              title={variantsBlocked ?? tr('Подобрать варианты этой задачи с другими числовыми данными.')}
            >
              {tr('Варианты задачи')}
            </Button>
          ) : null}
          <span className="hint hint--tight solve-row__hint" data-testid="walkthrough-hint">
            {walkthroughHint}
          </span>
          {onOpenExploration && explorationHint ? (
            <span className="hint hint--tight solve-row__hint" data-testid="exploration-hint">
              {explorationHint}
            </span>
          ) : null}
        </div>
      </Section>

      {outcome && !outcome.ok && !methodBlocked && !followedRefusal ? (
        <Callout kind="error" live="assertive">
          {outcome.error}
        </Callout>
      ) : null}
    </div>
  );
}
/**
 * «На чертеже уже стоит …» under a disabled «Построить сечение на чертеже».
 *
 * The same three points over the same body are the same object (D-039), so the press is
 * refused either way. When that object's plane has been moved, though, what stands on the
 * drawing is not the cut the task names, and the sentence says how to make it that cut.
 */
function existingSectionHint(scene: Scene, plan: Pick<Extract<SectionPlanePlan, { ok: true }>, 'plane' | 'form' | 'target'>): string {
  const section = sectionOnPlane(scene, sectionPlaneRef(plan), plan.target);
  const named = describeSection(scene, section ?? plan);
  return section && sectionShifted(section)
    ? tr('На чертеже уже стоит {{0}}: его плоскость перенесена параллельно, и «Вернуть» в свойствах сечения ставит её на эти три точки.', [
        named,
      ])
    : tr('На чертеже уже стоит {{0}}.', [named]);
}
