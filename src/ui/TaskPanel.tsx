import { tr } from '../i18n/messages';
/** The right column: a single statement of the task and a controlled reveal of the solution. */

import { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Action, AppState } from '../app/store';
import { taskReplacementConfirmation } from '../app/taskChange';
import type { StatementReference } from '../app/document';
import { displayName } from '../math/format';
import type { Pt, Solution, SolutionMethod, SolutionStep, SolveOutcome, StepPlane, TaskKind } from '../solve/types';
import type { SolutionMethodOption } from '../solve/methods';
import { routeKey, type RouteCode } from '../solve/routes';
import { FIGURE_TARGET, TASK_GROUPS, TASK_SPECS, getTaskSpec, isPlaneSlotValue, slotFilled, slotHasValue, slotIds, targetTakes, usesBodyFormulas, type SlotSpec } from '../solve/types';
import { describePlane, describeSection, sectionOnPlane, sectionPlaneRef } from '../model/scene';
import { planSectionFromTask, sectionShifted, type SectionPlanePlan } from '../app/sectionConstructions';
import { planTaskConstruction, taskConstructionHint } from '../app/taskConstruction';
import type { FigureFace } from '../model/figure';
import type { Scene } from '../model/types';
import type { ResolvedScene } from '../model/types';
import { statementNamesTaskField, taskFieldsMissingFromStatement } from '../app/statementTokens';
import { generatedStatementWarning, statementParts } from '../tasks/statement';
import { classVariantsEligibility } from '../tasks/classVariants';
import { stepProgress } from './stepProgress';
import { Button, Callout, Chip, ExplainToggle, Explanation, Field, Formula, Section, Select, Switch, useExplanation } from './atoms';
import { ConfirmModal } from './Modals';
import { useClassVariantsTask } from './useClassVariantsTask';
import { StatementEditor, StatementView } from './StatementEditor';

export interface TaskPanelProps {
  state: AppState;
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
  /** Presentation exposes the prepared statement and solution, never its authoring form. */
  readOnly?: boolean;
  onEditStatement?: () => void;
  /** “View …”: fly the camera to a step's viewpoint (`SolutionStep.view`). */
  onLookAlong?: (step: SolutionStep) => void;
  /** “Show in a plane”: stand the flat drawing on a step's own plane. */
  onFlatten?: (step: SolutionStep) => void;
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
  points,
  outcome,
  methodOptions,
  solveBlocked,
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
  readOnly = false,
  onEditStatement,
  onLookAlong,
  onFlatten,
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
  /*
   * What a body field holds right now, read once for the whole panel.
   *
   * An empty field means the polyhedron — but only on a scene that has one. On a scene of
   * round bodies alone there is nothing for that default to point at, the reducer refuses
   * `figure` there, and the field must ask for a body instead of offering an object the
   * scene does not contain.
   */
  const hasFigure = state.scene.points.some((point) => point.role === 'vertex');
  /** Only a field that takes an object at all; a point field holds point ids. */
  const targetValue = (field: SlotSpec): string => (field.target === undefined ? '' :
    slotIds(state.slots[field.key])[0] ?? (targetTakes(field.target, 'figure') && hasFigure ? FIGURE_TARGET : ''));
  const ready = spec.slots.every(
    (field) => (field.target ? targetValue(field) !== '' : slotFilled(field, state.slots[field.key])),
  );
  const solution = outcome?.ok ? outcome.solution : null;
  /*
   * While the answer is followed, a position the solver refuses takes the answer's own
   * place (D-024, D-069): the class must not read the previous number next to the moved
   * point, and the switch that ends the exploration has to stay where it was pressed.
   */
  const followedRefusal = state.exploring && state.solved && outcome && !outcome.ok ? outcome.error : null;
  const selectedMethod = methodOptions.find((option) => option.method === state.solutionMethod);
  /*
   * A refusal every method gives in the same words is not about the method — a point of
   * the task that cannot be placed, say, while its ratio is being typed. Under a followed
   * answer it is said once, in the answer's place, rather than a second time as the reason
   * the method is unavailable.
   */
  const refusedByEveryMethod = followedRefusal !== null && methodOptions.length > 0
    && methodOptions.every((option) => !option.available && option.reason === followedRefusal);
  const methodBlocked = ready && selectedMethod?.available === false && !refusedByEveryMethod
    ? selectedMethod.reason ?? tr("Этот метод недоступен для выбранных данных.")
    : null;
  const visibleParts = statementParts(state, faces.map((face) => face.ids));
  const hasTaskData = Object.values(state.slots).some(slotHasValue);
  const [editing, setEditing] = useState(true);
  const [pendingKind, setPendingKind] = useState<TaskKind | null>(null);
  /*
   * «Варианты задачи» is offered while the task on the board can have variants at all; the finer
   * refusals are explained in the dialog itself. The check rebuilds the figure a few times (a couple of
   * milliseconds), and this panel renders on every keystroke in the statement, so it is memoised on what it
   * reads. The dialog follows the task live: when it changes while the dialog is open (an undo, any edit) the
   * dialog compares it with the question the set was made for; the dialog itself holds a change of the
   * document object that means nothing (a title saved) from restarting anything.
   */
  const classVariantsTask = useClassVariantsTask(state);
  const classVariantsOffered = useMemo(() => !readOnly && classVariantsEligibility(classVariantsTask).ok, [readOnly, classVariantsTask]);
  // What each block of the setup does is read on request, from a "?" in its heading.
  const statementHelp = useExplanation();
  const dataHelp = useExplanation();

  useEffect(() => {
    if (solution) setEditing(false);
    if (!state.solved) setEditing(true);
  }, [solution, state.solved]);

  useEffect(() => {
    if (!readOnly) return;
    setEditing(false);
    setPendingKind(null);
  }, [readOnly]);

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

  const summarySlots = spec.slots.filter((field) => !statementNamesTaskField(state, field.key));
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
  const dataSummary = summarySlots.map((field) => {
    if (field.target) {
      const value = targetValue(field);
      const body = [...bodies, ...polyhedra].find((item) => item.id === value);
      return field.label + ': ' + (body ? body.label : value === FIGURE_TARGET ? tr("многогранник") : tr("не выбрано"));
    }
    const value = fieldText(field.key);
    return `${field.label}: ${value || tr("не выбрано")}`;
  }).join('; ');

  return (
    <div className="panel task-panel" ref={panelRef}>
      {pendingKind ? (
        <ConfirmModal
          title={taskReplacementConfirmation(state, pendingKind)?.title ?? tr("Изменить тип задачи?")}
          consequence={taskReplacementConfirmation(state, pendingKind)?.consequence ?? ''}
          confirmLabel={taskReplacementConfirmation(state, pendingKind)?.confirmLabel ?? tr("Создать новый шаблон")}
          onConfirm={() => dispatch({ type: 'set-task-kind', kind: pendingKind })}
          onClose={() => setPendingKind(null)}
        />
      ) : null}

      <Section
        title={tr("Задача")}
        actions={classVariantsOffered || (!readOnly && state.solved && !editing) ? <>
          {classVariantsOffered && onOpenClassVariants ? <Button size="sm" variant="ghost" onClick={onOpenClassVariants}>{tr("Варианты задачи")}</Button> : null}
          {!readOnly && state.solved && !editing ? <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>{tr("Изменить")}</Button> : null}
        </> : null}
      >
        {readOnly || (state.solved && !editing) ? (
          <div className="task-summary">
            <span className="task-summary__kind">{spec.title}</span>
            <StatementView parts={visibleParts} activePointId={sceneHoverPointId} onFocus={onStatementReferenceFocus} />
            {dataSummary ? <p className="task-summary__data">{dataSummary}</p> : null}
            {readOnly && !ready ? <Callout kind="info">{tr("Данные задачи ещё не заполнены. Завершите показ, чтобы указать их.")}</Callout> : null}
          </div>
        ) : (
          <div className="task-setup">
            <label className="field">
              <span className="field__label">{tr("Что найти")}</span>
              <select
                className="select select--wide"
                value={state.taskKind}
                onChange={(event) => chooseKind(event.target.value as TaskKind)}
                aria-label={tr("Что найти")}
                data-practice-target="task-kind"
              >
                {TASK_GROUPS.map((group) => (
                  <optgroup key={group.id} label={group.title}>
                    {TASK_SPECS.filter((candidate) => candidate.group === group.id).map((candidate) => (
                      <option key={candidate.kind} value={candidate.kind}>{candidate.title}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>

            <div className="task-subsection">
              <div className="task-subsection__head">
                <div className="task-subsection__title">
                  <h3>{tr("Условие")}</h3>
                  <ExplainToggle explanation={statementHelp} subject={tr("Условие")} />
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
                <Callout kind="info">{tr("Условие не называет: ")}{unnamedFields.map((field) => field.label).join(', ')}{tr(". Решение всё равно строится по этим полям — вернуть их в текст можно в «Данных задачи».")}</Callout>
              ) : null}
            </div>

            <div className="task-subsection" data-practice-target="task-data">
              <div className="task-subsection__head">
                <div className="task-subsection__title">
                  <h3>{tr("Данные задачи")}</h3>
                  <ExplainToggle explanation={dataHelp} subject={tr("Данные задачи")} />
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
                    <Button size="sm" variant="ghost" disabled={!hasTaskData} onClick={() => dispatch({ type: 'clear-slots' })}>{tr("Очистить данные")}</Button>
                  ) : null}
                  {dataFoldable ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      ariaExpanded={dataOpen}
                      ariaControls="task-data-slots"
                      onClick={() => setDataOpen(!dataOpen)}
                    >
                      {dataOpen ? tr("Скрыть поля") : tr("Показать поля")}
                    </Button>
                  ) : null}
                </div>
              </div>
              <Explanation explanation={dataHelp}>
                <p className="hint hint--tight task-data-hint">
                  {dataShown
                    ? tr("Поля здесь и в условии связаны. Нажмите поле, затем укажите объект на чертеже.")
                    : tr("Все поля есть в условии. Нажмите нужное поле в тексте, затем укажите объект на чертеже.")}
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
                  const unnamed = state.statement.mode === 'scene' && !named ? (
                    <p className="slot__unnamed">
                      <span>{tr("Условие не называет это поле")}</span>
                      <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'mention-task-field', key: field.key })}>{tr("Вернуть в условие")}</Button>
                    </p>
                  ) : null;
                  const focusField = {
                    onMouseEnter: () => onStatementReferenceFocus({ kind: 'taskField', key: field.key }),
                    onMouseLeave: () => onStatementReferenceFocus(null),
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
                      ...(figureOption ? [{ value: FIGURE_TARGET, label: tr("многогранник") }] : []),
                      ...(figureOption ? [] : [{ value: '', label: offeredBodies.length + offeredPolyhedra.length > 0 ? tr("выберите тело") : tr("нет вычисляемых тел") }]),
                      ...offeredBodies.map((body) => ({ value: body.id, label: body.label })),
                      ...offeredPolyhedra.map((item) => ({ value: item.id, label: item.error ? tr("{{0}} (не построен)", [item.label]) : item.label })),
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
                          {state.activeSlot === field.key ? tr("Остановить выбор") : tr("Выбрать на чертеже")}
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
                    <div
                      key={field.key}
                      className={`slot${isActive ? ' is-active' : ''}${isFull ? ' is-full' : ''}`}
                      {...focusField}
                    >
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
                          {givenPlane ? null : <span className="slot__count" aria-live="polite">{chosen.length}/{field.count}</span>}
                          <span className="slot__action">{isActive ? tr("Остановить выбор") : tr("Выбрать на чертеже")}</span>
                        </button>
                        {chosen.length > 0 ? (
                          <button
                            type="button"
                            className="slot__clear"
                            aria-label={tr("Очистить поле «{{0}}»", [field.label])}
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
                            removeLabel={tr("Убрать плоскость из поля «{{0}}»", [field.label])}
                          >
                            {fieldText(field.key)}
                          </Chip>
                        ) : chosen.map((id, index) => (
                          <Chip
                            key={`${id}-${index}`}
                            onRemove={() => dispatch({ type: 'slot-remove-point', key: field.key, index })}
                            removeLabel={tr("Убрать точку {{0}} из поля «{{1}}»", [nameOf(id), field.label])}
                          >
                            {nameOf(id)}
                          </Chip>
                        ))}
                        {!isFull ? (
                          <select
                            className="slot__picker"
                            value=""
                            aria-label={tr("Добавить точку: {{0}}", [field.label])}
                            onChange={(event) => {
                              if (event.target.value) dispatch({ type: 'slot-add-point', key: field.key, id: event.target.value });
                            }}
                          >
                            <option value="">{tr("+ точка")}</option>
                            {points.map((point) => <option key={point.id} value={point.id}>{displayName(point.name)}</option>)}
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
                  >{tr("Построить сечение на чертеже")}</Button>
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
        )}
        {statementWarning ? <Callout kind="info" live="polite">
          <strong>{tr("Условие нужно дополнить")}</strong>
          <p>{statementWarning}</p>
          <Button onClick={() => {
            onEditStatement?.();
            setEditing(true);
            requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>(`[aria-label="${tr("Условие, связанное с фигурой")}"]`)?.focus());
          }}>{tr("Дополнить условие")}</Button>
        </Callout> : null}
        <MethodChooser
          method={state.solutionMethod}
          options={methodOptions}
          ready={ready}
          /* D-091: only a body task answered by the body's own formula has nothing to
             compare. Over the polyhedron these same kinds are ordinary figure tasks and
             keep the method list, unavailable methods included with their reason. */
          formulaOnly={spec.slots.some((field) => field.target !== undefined && usesBodyFormulas(state.taskKind, targetValue(field)))}
          reason={methodBlocked}
          // Solved or presented: one line; «Изменить» and a new solution bring the choice back open.
          summary={readOnly || (state.solved && !editing)}
          onChange={(method) => dispatch({ type: 'set-solution-method', method })}
          routes={solution?.routes}
          route={solution?.route}
          routeFallback={solution?.routeFallback === true}
          onRoute={(route) => dispatch({ type: 'set-solution-route', route })}
        />
        {!readOnly && (!state.solved || editing) ? (
          <div className="solve-row" data-practice-target="solve">
            <Button variant="primary" practiceTarget="solve-run" onClick={() => dispatch({ type: 'solve' })} disabled={!ready || solveBlocked !== null || methodBlocked !== null}>{tr("Решить")}</Button>
            {!ready ? <span className="hint hint--tight">{tr("Заполните все данные задачи.")}</span> : null}
            {ready && solveBlocked ? <span className="hint hint--tight">{solveBlocked}</span> : null}
          </div>
        ) : null}
      </Section>

      {state.solutionStale ? <Callout kind="info" live="polite">{tr("Задача изменилась — решите заново.")}</Callout> : null}
      {outcome && !outcome.ok && !methodBlocked && !followedRefusal ? <Callout kind="error" live="assertive">{outcome.error}</Callout> : null}
      {solution || followedRefusal ? <SolutionView state={state} solution={solution} refusal={followedRefusal} solveIsMain={!readOnly && editing} onLookAlong={onLookAlong} onFlatten={onFlatten} dispatch={dispatch} /> : null}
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
function existingSectionHint(
  scene: Scene,
  plan: Pick<Extract<SectionPlanePlan, { ok: true }>, 'plane' | 'form' | 'target'>,
): string {
  const section = sectionOnPlane(scene, sectionPlaneRef(plan), plan.target);
  const named = describeSection(scene, section ?? plan);
  return section && sectionShifted(section)
    ? tr("На чертеже уже стоит {{0}}: его плоскость перенесена параллельно, и «Вернуть» в свойствах сечения ставит её на эти три точки.", [named])
    : tr("На чертеже уже стоит {{0}}.", [named]);
}

/**
 * Method switching is lesson navigation, available during classroom presentation too (D-091).
 *
 * While the task is being prepared the choice stands open: the method list, what the chosen
 * method does, and the comparison folded under its own summary. Once the task is solved, and
 * in presentation, it is one line — «Метод · <name> [Сменить ▾]» — because the method was
 * chosen at preparation and is changed rarely; the line is what the class reads. «Сменить ▾»
 * opens the same choice in place, with the comparison laid out, and «Готово» folds it. The
 * folded body is not in the tree, so no hidden control stays an active area. The body is a
 * column of blocks: the place the route choice of a method (stage 7, R2) goes, beside the
 * method list and before the comparison.
 *
 * Each text is said once. The chosen method's description stands under its list; the reason
 * it is unavailable stands in one callout, and the comparison says «причина выше» about it;
 * the comparison describes the other methods only.
 */
function MethodChooser({ method, options, ready, formulaOnly, reason, summary, onChange, routes, route, routeFallback, onRoute }: {
  method: SolutionMethod;
  options: readonly SolutionMethodOption[];
  ready: boolean;
  formulaOnly: boolean;
  reason: string | null;
  /** The task is solved or presented: the choice is folded into one line. */
  summary: boolean;
  onChange: (method: SolutionMethod) => void;
  /** The routes of the solved task, best first (`Solution.routes`); only when there are two or more. */
  routes?: Solution['routes'];
  /** The route the steps follow now. */
  route?: RouteCode;
  /** The requested route no longer fits and the default is shown. */
  routeFallback: boolean;
  /** `null` is the default route, which the document then stores as absent. */
  onRoute: (route: RouteCode | null) => void;
}): ReactNode {
  const [opened, setOpened] = useState(false);
  // What the chosen method (and the choice of a route) means is read on request, from the
  // "?" beside the label; the name of the method is always on screen.
  const help = useExplanation();
  const bodyId = useId();
  const openerRef = useRef<HTMLButtonElement>(null);
  const selected = options.find((option) => option.method === method);
  const alternative = options.find((option) => option.available && option.method !== method);
  // Back to preparing the task: the choice stands open by itself again, and the next fold
  // starts from the line.
  useEffect(() => { if (!summary) setOpened(false); }, [summary]);
  if (formulaOnly) {
    const formula = options.find((option) => option.method === 'coordinate');
    return <div className="solution-method" data-practice-target="solution-method">
      <div className="field__head">
        <span className="field__label">{tr("Метод решения")}</span>
        {formula?.description ? <ExplainToggle explanation={help} subject={tr("Метод решения")} /> : null}
      </div>
      <p className="solution-method__name">{formula?.label}</p>
      <Explanation explanation={help}><p className="hint hint--tight">{formula?.description}</p></Explanation>
      {reason ? <Callout kind="info" live="polite">
        <p className="solution-method__reason">{reason}</p>
        {method !== 'coordinate' && formula?.available
          ? <Button onClick={() => onChange('coordinate')}>{tr("Выбрать: ")}{formula.label}</Button> : null}
      </Callout> : null}
    </div>;
  }
  const close = () => {
    setOpened(false);
    openerRef.current?.focus({ preventScroll: true });
  };
  const picker = <>
    <div className="field">
      <div className="field__head">
        <span className="field__label">{tr("Метод решения")}</span>
        {selected?.description ? <ExplainToggle explanation={help} subject={tr("Метод решения")} /> : null}
      </div>
      <select className="select select--wide" aria-label={tr("Метод решения")} value={method}
        onChange={(event) => onChange(event.target.value as SolutionMethod)}>
        {options.map((option) => <option key={option.method} value={option.method}>
          {option.label}{ready && !option.available ? tr(" — недоступен") : ''}
        </option>)}
      </select>
    </div>
    <Explanation explanation={help}>
      <p className="hint hint--tight">{selected?.description}</p>
      {routes && routes.length >= 2 ? <p className="hint hint--tight">{tr("Ответ тот же; меняются вспомогательные построения.")}</p> : null}
    </Explanation>
  </>;
  /*
   * The route list is not capped. A task of the book has up to seven routes, but they come best
   * first with the default named, a native list scrolls and is drawn as a picker on a touch
   * screen, and a cap would hide a valid route the teacher may need for exactly this task. Each
   * label names the construction in the task's own letters, so the list reads as a list of
   * arguments. The fallback is one quiet line beside the list: it is a fact about preparation,
   * not a warning to read out before the class.
   */
  const routeChoice = (routes && routes.length >= 2) || routeFallback ? (
    <div className="route-choice">
      {routes && routes.length >= 2 ? <>
        <label className="field">
          <span className="field__label">{tr("Ход решения")}</span>
          <select className="select select--wide" aria-label={tr("Ход решения")}
            value={route ? routeKey(route) : routeKey(routes[0].code)}
            onChange={(event) => {
              const chosen = routes.find((option) => routeKey(option.code) === event.target.value);
              onRoute(!chosen || routeKey(chosen.code) === routeKey(routes[0].code) ? null : chosen.code);
            }}>
            {routes.map((option, index) => <option key={routeKey(option.code)} value={routeKey(option.code)}>
              {option.label}{index === 0 ? tr(" — по умолчанию") : ''}
            </option>)}
          </select>
        </label>
      </> : null}
      {routeFallback ? <p className="hint hint--tight route-choice__fallback">{tr("Выбранный ход не подходит к этим данным — показан ход по умолчанию.")}</p> : null}
    </div>
  ) : null;
  const currentRoute = routes && routes.length >= 2
    ? routes.find((option) => route && routeKey(option.code) === routeKey(route))?.label ?? routes[0].label
    : null;
  const comparison = <ul className="solution-method__options">
    {options.map((option) => <li key={option.method}>
      <Button active={method === option.method} onClick={() => { onChange(option.method); if (summary) close(); }}>
        {option.label}
      </Button>
      {option.method === method ? null : <p>{option.description}</p>}
      {ready ? <p className={option.available ? 'solution-method__available' : undefined}>
        {option.method === method
          ? (option.available ? tr("Выбран.") : reason ? tr("Не подходит — причина выше.") : option.reason)
          : (option.available ? tr("Доступен для этой задачи.") : option.reason)}
      </p> : null}
    </li>)}
  </ul>;
  const refusal = reason ? (
    <Callout kind="info" live="polite">
      <p className="solution-method__reason">{reason}</p>
      {alternative ? <Button onClick={() => onChange(alternative.method)}>{tr("Выбрать: ")}{alternative.label}</Button> : null}
    </Callout>
  ) : null;
  if (!summary) {
    return (
      <div className="solution-method" data-practice-target="solution-method">
        {picker}
        {routeChoice}
        {refusal}
        <details className="method-details">
          <summary>{tr("Сравнить методы")}</summary>
          <p className="hint">{tr("Смените метод, чтобы сравнить объяснения одной задачи. Ответ и шаги снова скроются; чертёж и условие сохранятся.")}</p>
          {comparison}
        </details>
      </div>
    );
  }
  return (
    <div className="solution-method solution-method--line" data-practice-target="solution-method">
      <div className="method-line">
        <span className="method-line__text">
          <span className="method-line__label">{tr("Метод")}</span>
          <strong>{selected?.label}</strong>
          {currentRoute ? <span className="method-line__route"> · {currentRoute}</span> : null}
        </span>
        <Button variant="ghost" buttonRef={openerRef} ariaExpanded={opened} ariaControls={bodyId} onClick={() => setOpened(!opened)}>{tr("Сменить ")}{opened ? '▴' : '▾'}
        </Button>
      </div>
      {refusal}
      {opened ? (
        <div className="method-body" id={bodyId}>
          {picker}
          {routeChoice}
          <p className="hint">{tr("Смените метод, чтобы сравнить объяснения одной задачи. Ответ и шаги снова скроются; чертёж и условие сохранятся.")}</p>
          {comparison}
          <Button onClick={close}>{tr("Готово")}</Button>
        </div>
      ) : null}
    </div>
  );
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

/** «Вынести на плоскость ABC»: the press that stands the flat drawing on a step's plane. */
export function FlattenButton({ plane, onPress, size = 'sm' }: { plane: StepPlane; onPress: () => void; size?: 'md' | 'sm' }): ReactNode {
  const visible = [...plane.short].length <= VISIBLE_PLANE_NAME;
  return (
    <Button
      size={size}
      ariaLabel={visible ? undefined : tr("Вынести на плоскость: {{0}}", [plane.name])}
      title={tr("Плоский чертёж рядом с фигурой: {{0}} в истинную величину", [plane.name])}
      onClick={onPress}
    >
      {visible ? tr("Вынести на плоскость {{0}}", [plane.short]) : tr("Вынести на плоскость")}
    </Button>
  );
}

function SolutionView({
  state,
  solution,
  refusal,
  solveIsMain,
  onLookAlong,
  onFlatten,
  dispatch,
}: {
  state: AppState;
  /** The task is being edited again: “Решить” above is the column's one primary action. */
  solveIsMain: boolean;
  /** Null only while the answer is followed and the solver refuses the current position. */
  solution: Solution | null;
  refusal: string | null;
  onLookAlong?: (step: SolutionStep) => void;
  onFlatten?: (step: SolutionStep) => void;
  dispatch: (action: Action) => void;
}): ReactNode {
  const steps = solution?.steps ?? [];
  const total = steps.length;
  const { revealed, waiting, allOpen, nextLabel } = stepProgress(state, total);
  // The reveal is computed by the stable step names: after the solution is recomputed, what
  // was shown stays shown, even if the list shifted by a scale step.
  const stepIds = steps.map((step) => step.id);
  const listRef = useRef<HTMLOListElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const openedBefore = useRef(revealed);
  const waitingBefore = useRef(waiting);
  const totalBefore = useRef(total);

  /*
   * The step that was just opened comes to the teacher, instead of being scrolled to.
   *
   * The controls are pinned to the bottom of the column, so the press always happens in
   * the same place; but what the press adds lands below the fold on any solution taller
   * than the column. So the first step this press opened is brought into view — as little
   * as it takes (`nearest`) and clear of the pinned row, whose height is measured right
   * here because a narrow column wraps it onto a second line.
   *
   * Only a longer list of open steps scrolls the column, and it lands in the same place
   * whichever made it longer. A press brings the step it opened into view; a recompute
   * that inserts the scale-normalizing step at the front — `sync-step-progress` shifting
   * the counter by one — brings back the step the class was reading, which the taller
   * list had just pushed down by that step's own height. A recompute that leaves the
   * count alone scrolls nothing at all — except the press that opens the formulas of a
   * step waiting at its question: the step grows downwards, and that growth is what the
   * class is about to read. Nor does a list that comes back after a refused position of a
   * followed answer: nothing was pressed, and the steps simply stand where they stood.
   */
  useLayoutEffect(() => {
    const opened = openedBefore.current;
    const wasWaiting = waitingBefore.current;
    const returned = totalBefore.current === 0 && total > 0;
    openedBefore.current = revealed;
    waitingBefore.current = waiting;
    totalBefore.current = total;
    if (returned) return;
    const list = listRef.current;
    const completed = revealed === opened && wasWaiting && !waiting && revealed > 0;
    const first = list?.children[completed ? revealed - 1 : opened];
    if ((revealed <= opened && !completed) || !list || !(first instanceof HTMLElement)) return;
    const controls = controlsRef.current;
    if (controls) list.style.setProperty('--steps-controls-height', `${controls.offsetHeight}px`);
    first.scrollIntoView({ block: 'nearest' });

    /*
     * The last press takes its own button away, and a keyboard standing on it falls to the
     * page — from where the whole application has to be tabbed through to come back. The
     * step that press opened takes the keyboard over instead; pressing it only re-selects
     * the step it is already on. Focus that went anywhere else is the teacher's own and is
     * left alone, which is why this asks whether it was dropped rather than moving it.
     */
    if (revealed === total && !waiting && document.activeElement === document.body) {
      list.children[revealed - 1]?.querySelector('button')?.focus({ preventScroll: true });
    }
  }, [revealed, total, waiting]);

  /*
   * «Следить за ответом» is offered over a shown answer, and stays in place while it is on
   * — including over a refusal, which is where the teacher looks for the way out of it.
   */
  const followOffered = state.exploring || (solution !== null && !state.hideAnswer);

  return (
    <Section title={tr("Решение")}>
      {solution ? <p className="solution__question">{solution.question}</p> : null}

      <div className="answer" aria-live="polite" data-practice-target="answer">
        <span className="answer__label">{tr("Ответ")}</span>
        {refusal !== null ? (
          <span className="answer__refusal" data-testid="answer-refusal">{refusal}</span>
        ) : state.hideAnswer || !solution ? (
          <span className="answer__hidden">{tr("скрыт")}</span>
        ) : (
          <span className="answer__value">
            {solution.answerText !== undefined ? <span className="answer__words" data-testid="answer-words">{solution.answerText}</span> : null}
            <Formula tex={solution.answerTex} />
          </span>
        )}
        {/* Revealing the answer in front of the class is an explicit primary action with a large
            button, not a switch before the calculation or a link next to the answer itself. Over
            a refusal there is no answer to hide or show. A column has one primary at a time:
            while the answer is hidden that is this button; once it is shown, hiding it is an
            ordinary action and the next step takes over; and while the task is being edited
            again, «Решить» above is the main action. */}
        {refusal === null ? (
          <Button variant={state.hideAnswer && !solveIsMain ? 'primary' : 'default'} practiceTarget="answer-reveal" onClick={() => dispatch({ type: 'toggle-hide-answer' })}>
            {state.hideAnswer ? tr("Показать ответ") : tr("Скрыть ответ")}
          </Button>
        ) : null}
      </div>

      {followOffered ? (
        <div className="answer-follow">
          <Switch
            checked={state.exploring}
            onChange={(value) => dispatch({ type: 'set-exploring', value })}
            label={tr("Следить за ответом")}
          />
          {state.exploring ? (
            <p className="hint hint--tight">{tr("Двигайте точку или меняйте размер — ответ и открытые шаги пересчитаются. Другая правка задачи снова скроет ответ.")}</p>
          ) : null}
        </div>
      ) : null}

      {solution && solution.warnings.length > 0 ? (
        <Callout kind="info">{solution.warnings.map((warning) => <div key={warning}>{warning}</div>)}</Callout>
      ) : null}

      {solution ? (
        <>
          <ol className="steps" ref={listRef}>
            {steps.slice(0, revealed).map((step, index) => {
              const atQuestion = waiting && index === revealed - 1;
              const active = state.activeStepId === step.id;
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    data-practice-target={step.id === 'distance' ? 'solution-distance' : undefined}
                    data-step-stage={atQuestion ? 'question' : 'full'}
                    className={`step${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => dispatch({ type: 'set-active-step', id: step.id })}
                  >
                    <span className="step__head"><span className="step__number">{index + 1}</span><span className="step__title">{step.title}</span></span>
                    {atQuestion ? (
                      // The same card, visibly closed below its title: the class says what
                      // to compute before the teacher opens how.
                      <span className="step__closed">{tr("Вычисление пока скрыто")}</span>
                    ) : (
                      <>
                        <span className="step__lines">{step.lines.map((line, lineIndex) => <Formula key={lineIndex} tex={line} block />)}</span>
                        {step.note ? <span className="step__note">{step.note}</span> : null}
                      </>
                    )}
                  </button>
                  {/*
                    Where the step is best read from, under its card rather than inside it: a
                    press inside the card only re-selects the step. Only under the active step
                    — the one whose cues are on the drawing — so a long solution does not carry
                    two presses under every card; pressing a card makes it active, and both
                    presses keep their step active. Offered from the question stage on — the
                    class should look at the figure before it computes — and in presentation
                    alike.
                  */}
                  {step.view && active && (onLookAlong || onFlatten) ? (
                    <div className="step__views">
                      {onLookAlong ? (
                        <Button size="sm" onClick={() => onLookAlong(step)}>{tr("Взглянуть {{0}}", [step.view.along])}</Button>
                      ) : null}
                      {onFlatten && step.view.trueShape ? <FlattenButton plane={step.view.plane} onPress={() => onFlatten(step)} /> : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>

          {revealed > 0 ? (
            <div className="steps-footer">
              <Button size="sm" variant={state.activeStepId === null ? 'default' : 'ghost'} onClick={() => dispatch({ type: 'set-active-step', id: null })}>{tr("Итоговый чертёж")}</Button>
              <span className="legend">
                <span className="legend__item" style={{ color: 'var(--cue-a)' }}>{tr("первый объект")}</span>
                <span className="legend__item" style={{ color: 'var(--cue-b)' }}>{tr("второй объект")}</span>
                <span className="legend__item" style={{ color: 'var(--cue-result)' }}>{tr("ответ")}</span>
              </span>
            </div>
          ) : null}

          {/*
            Steps open downwards, so the control that opens them stands below the list and
            holds on to the bottom edge of the column: the next step appears right where the
            teacher has just read the previous one, with no scrolling down after the step and
            back up after the button.

            The places in the row belong to roles, not to whichever button exists now. On the
            left is the one action that shows more; on the right the jump to the whole
            solution — «Показать все шаги» while something is still closed, «Свернуть шаги»
            once everything is open. On the last step the left place holds a caption instead
            of a button: a teacher presses «Следующий шаг» over and over, and «Свернуть шаги»
            moving under that press would close the whole solution in front of the class.

            With «Шаг в два касания» the left button says what its next press opens: a step
            waiting at its question is completed by «Показать вычисление», so the teacher
            never has to guess whether the press brings formulas or a new step.
          */}
          <div className="steps-controls" data-practice-target="solution-next" ref={controlsRef}>
            {!allOpen ? (
              <Button size="sm" variant={!state.hideAnswer && !solveIsMain ? 'primary' : 'default'} practiceTarget="solution-step" onClick={() => dispatch({ type: 'reveal-next', stepIds })}>
                {nextLabel}
              </Button>
            ) : (
              <span className="steps-controls__done">{tr("Все шаги показаны")}</span>
            )}
            <span className="steps-controls__counter" role="status" aria-live="polite">{tr("шаг ")}{revealed}{tr(" из ")}{total}</span>
            <span className="steps-controls__jump">
              {!allOpen ? (
                <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'reveal-all', stepIds })}>{tr("Показать все шаги")}</Button>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'collapse-steps' })}>{tr("Свернуть шаги")}</Button>
              )}
            </span>
          </div>
        </>
      ) : null}
    </Section>
  );
}
