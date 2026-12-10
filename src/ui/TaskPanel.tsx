import { tr } from '../i18n/messages';
import { trRich } from './trRich';
/**
 * The problem column: the statement of the task, the data it asks for and the method, and the one
 * press that opens the solution walkthrough. The solution itself is explained on the walkthrough's
 * card (`Walkthrough.tsx`), not here.
 */

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { Action, AppState } from '../app/store';
import { taskReplacementConfirmation } from '../app/taskChange';
import type { StatementReference } from '../app/document';
import type { Pt, SolveOutcome, TaskKind } from '../solve/types';
import { offeredTaskSpecs } from '../solve/kindActivation';
import type { SolutionMethodOption } from '../solve/methods';
import {
  followedRefusal as refusalOf,
  methodBlockReason,
  questionFieldFilled,
  targetFieldValue,
  taskIsReady,
  taskPointRequirement,
} from '../app/taskReadiness';
import { TASK_GROUPS, getTaskSpec, slotHasValue, usesBodyFormulas, type SlotSpec } from '../solve/types';
import { sectionOnPlane, sectionPlaneRef } from '../model/sceneObjects';
import { describeSection } from '../model/sceneWording';
import { planSectionFromTask, sectionShifted, type SectionPlanePlan } from '../app/sectionConstructions';
import { planTaskConstruction, taskConstructionHint } from '../app/taskConstruction';
import type { FigureFace } from '../model/figure';
import type { ResolvedScene, Scene } from '../model/types';
import { taskFieldsMissingFromStatement } from '../app/statementTokens';
import { generatedStatementWarning } from '../tasks/statement';
import { classVariantsEligibility, classVariantsRefusalText } from '../tasks/classVariants';
import { Button, Callout, ExplainToggle, Explanation, Section, useExplanation } from './atoms';
import { ConfirmModal } from './Modals';
import { useClassVariantsTask } from './useClassVariantsTask';
import { StatementEditor, type StatementEditorHandle } from './StatementEditor';
import { MethodChooser } from './MethodChooser';
import { SolutionStatus, type SolutionStatusProps } from './SolutionStatus';
import { stepProgress } from './stepProgress';
import { useQuestionInput } from './useQuestionInput';
import { QuestionFields } from './QuestionFields';
import { SolidMeasureControls } from './SolidMeasureControls';
import './authoring.css';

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
  /** The teacher's own solution (D-104): write or change it, and present it. Neither waits for the task to be ready. */
  onEditTeacherSolution?: () => void;
  onOpenTeacherWalkthrough?: () => void;
  progressNotice?: string | null;
  progressRestoring?: boolean;
  onRetrySavedProgress?: () => void;
  onDiscardSavedProgress?: () => void;
  /**
   * Asks for «Варианты задачи». The dialog itself is not drawn here: this panel sits in a column that
   * is inert while another tab is selected. The app owns the dialog above the panels.
   */
  onOpenClassVariants?: () => void;
  dispatch: (action: Action) => void;
}

export function TaskPanel({
  state,
  classVariantsSource,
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
  onEditTeacherSolution,
  onOpenTeacherWalkthrough,
  progressNotice,
  progressRestoring = false,
  onRetrySavedProgress,
  onDiscardSavedProgress,
  onOpenClassVariants,
  dispatch,
}: TaskPanelProps): ReactNode {
  const panelRef = useRef<HTMLDivElement>(null);
  const questionInput = useQuestionInput(state, dispatch);
  const statementEditorRef = useRef<StatementEditorHandle>(null);
  const statementWarning = generatedStatementWarning(state);
  const spec = getTaskSpec(state.taskKind);
  const targetValue = (field: SlotSpec): string => targetFieldValue(state, field);
  const pointRequirement = taskPointRequirement(state, resolved);
  const ready = taskIsReady(state);
  const questionComplete = spec.slots.every((field) => questionFieldFilled(state, field));
  const [questionEditing, setQuestionEditing] = useState(!questionComplete);
  const editTaskButton = useRef<HTMLButtonElement>(null);
  const restoreEditFocus = useRef(false);
  const editingQuestion = questionEditing || !questionComplete || state.activeSlot !== null;
  useEffect(() => setQuestionEditing(!questionComplete), [state.documentId, state.taskKind]);
  useEffect(() => {
    if (!editingQuestion && restoreEditFocus.current) {
      editTaskButton.current?.focus();
      restoreEditFocus.current = false;
    }
  }, [editingQuestion]);

  const solution = outcome?.ok ? outcome.solution : null;
  const followedRefusal = refusalOf(state, outcome);
  const methodBlocked =
    methodsPending || computationError ? null : methodBlockReason(methodOptions, state.solutionMethod, ready, followedRefusal);
  const hasTaskData = Object.values(state.slots).some(slotHasValue);
  const [pendingKind, setPendingKind] = useState<TaskKind | null>(null);
  // Eligibility follows the current semantic question, not the visible wording.
  const classVariantsTask = useClassVariantsTask(state, null, undefined, classVariantsSource);
  const variantsEligibility = useMemo(() => classVariantsEligibility(classVariantsTask), [classVariantsTask]);
  const variantsBlocked = !variantsEligibility.ok ? classVariantsRefusalText(variantsEligibility.code) : null;
  const variantsApplicable =
    variantsEligibility.ok || !['no-template', 'no-length', 'answer-independent', 'scale-only'].includes(variantsEligibility.code);
  // What each block of the setup does is read on request, from a "?" in its heading.
  const statementHelp = useExplanation();
  const dataHelp = useExplanation();

  const chooseKind = (kind: TaskKind) => {
    if (kind === state.taskKind) return;
    if (taskReplacementConfirmation(state, kind)) setPendingKind(kind);
    else dispatch({ type: 'set-task-kind', kind });
  };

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
   * The one line under «Разбор решения»: why it cannot be pressed, or what the press will do.
   * The reason a method is unavailable stands under the method itself.
   */
  const total = solution?.steps.length ?? 0;
  const missingFields = spec.slots.filter((field) => !questionFieldFilled(state, field));
  const walkthroughHint = pointRequirement
    ? tr('Добавьте точки или измените фигуру. Текущий вопрос и выбранный метод сохранены.')
    : !ready
      ? tr('Укажите данные: {{0}}.', [missingFields.map((field) => field.label).join(', ')])
      : methodsPending
        ? tr('Проверяем доступные способы…')
        : solveBlocked
          ? solveBlocked
          : methodBlocked
            ? null
            : state.solutionStale
              ? state.solutionStaleCause === 'drawing'
                ? tr('Чертёж изменился — разбор начнётся с первого шага.')
                : tr('Задача изменилась — разбор начнётся заново.')
              : state.solved && state.revealed > 0 && total > 0
                ? tr('Разбор продолжится с шага {{0}} из {{1}}', [
                    stepProgress(state, solution?.steps.map((step) => step.id) ?? []).focus + 1,
                    total,
                  ])
                : null;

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
          <div className="task-subsection task-statement">
            <StatementEditor
              editorHandle={statementEditorRef}
              canEdit={editingQuestion}
              onTaskFieldRequest={(key) => questionInput.startField(key, 'name')}
              onBeginWording={() => {
                setQuestionEditing(true);
                questionInput.cancel();
              }}
              onReferenceInputStart={questionInput.cancel}
              heading={
                <div className="task-subsection__title">
                  <h3>{tr('Условие')}</h3>
                  <ExplainToggle explanation={statementHelp} subject={tr('Условие')} />
                </div>
              }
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
                {trRich('Условие не называет: {{0}}. Добавьте ссылки в блоке «Вопрос задачи».', [
                  unnamedFields.map((field) => field.label).join(', '),
                ])}
              </Callout>
            ) : null}
          </div>
          {!editingQuestion ? (
            <Button className="task-edit" buttonRef={editTaskButton} onClick={() => setQuestionEditing(true)}>
              {tr('Изменить задачу')}
            </Button>
          ) : null}

          <label className="field" hidden={!editingQuestion}>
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
                        {candidate.kind === 'solid-surface-area' ? tr('Площадь поверхности') : candidate.title}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>

          {pointRequirement ? (
            <Callout kind="info">
              <p>
                {pointRequirement.field
                  ? tr('Для поля «{{0}}» нужны точки: {{1}}. Сейчас на чертеже доступно: {{2}}.', [
                      pointRequirement.field.label,
                      pointRequirement.required,
                      pointRequirement.available,
                    ])
                  : tr('Для этого вопроса нужны точки: {{0}}. Сейчас на чертеже доступно: {{1}}.', [
                      pointRequirement.required,
                      pointRequirement.available,
                    ])}
              </p>
              <p>{tr('Добавьте точки или измените фигуру. Текущий вопрос и выбранный метод сохранены.')}</p>
              {bodies.length > 0 ? (
                <div className="task-scene-alternatives">
                  <p>{tr('Для тела можно явно выбрать другой вопрос:')}</p>
                  <Button onClick={() => chooseKind('solid-volume')}>{tr('Объём тела')}</Button>
                  <Button onClick={() => chooseKind('solid-surface-area')}>{tr('Площадь полной поверхности')}</Button>
                </div>
              ) : null}
            </Callout>
          ) : null}

          <section
            className={`task-subsection question-section${editingQuestion ? ' is-editing' : ''}`}
            data-practice-target="task-data"
            aria-labelledby="question-heading"
          >
            <div className="task-subsection__head" hidden={!editingQuestion}>
              <div className="task-subsection__title">
                <h3 id="question-heading">{tr('Вопрос задачи')}</h3>
                <ExplainToggle explanation={dataHelp} subject={tr('Вопрос задачи')} />
              </div>
              <Button size="sm" variant="ghost" disabled={!hasTaskData} onClick={() => dispatch({ type: 'clear-slots' })}>
                {tr('Очистить данные')}
              </Button>
            </div>
            <div hidden={!editingQuestion}>
              <Explanation explanation={dataHelp}>
                <p className="hint hint--tight">{tr('Решение использует эти поля. Ссылки в условии показывают те же данные.')}</p>
              </Explanation>
            </div>
            <QuestionFields
              hidden={!editingQuestion}
              input={questionInput}
              state={state}
              faces={faces}
              bodies={bodies}
              polyhedra={polyhedra}
              onFocus={onStatementReferenceFocus}
              dispatch={dispatch}
            />
            {editingQuestion ? <SolidMeasureControls state={state} dispatch={dispatch} /> : null}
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
          </section>
          {editingQuestion ? (
            <div className="task-edit-footer">
              {!questionComplete ? <span>{tr('Укажите объекты для решения')}</span> : null}
              <Button
                disabled={!questionComplete}
                onClick={() => {
                  questionInput.cancel();
                  onCancelStatementPick();
                  onStatementReferenceFocus(null);
                  restoreEditFocus.current = true;
                  setQuestionEditing(false);
                }}
              >
                {tr('Готово')}
              </Button>
            </div>
          ) : null}
        </div>
        {statementWarning ? (
          <Callout kind="info" live="polite">
            <strong>{tr('Условие нужно дополнить')}</strong>
            <p>{statementWarning}</p>
            <Button onClick={() => statementEditorRef.current?.editWording()}>{tr('Дополнить условие')}</Button>
          </Callout>
        ) : null}
        {onEditTeacherSolution ? (
          <section className="task-subsection teacher-solution-entry" aria-labelledby="teacher-solution-heading">
            <h3 id="teacher-solution-heading">{tr('Решение учителя')}</h3>
            <p className="hint hint--tight">{tr('Ваши шаги, формулы и ответ: площадка их показывает и не проверяет.')}</p>
            <div className="solve-row">
              <Button onClick={onEditTeacherSolution}>
                {state.scene.teacherSolution !== undefined ? tr('Изменить решение') : tr('Написать решение')}
              </Button>
              {onOpenTeacherWalkthrough && (state.scene.teacherSolution?.steps.length ?? 0) > 0 ? (
                <Button onClick={onOpenTeacherWalkthrough} disabled={opening}>
                  {tr('Показать моё решение')}
                </Button>
              ) : null}
              {state.scene.teacherSolution !== undefined ? (
                <Button variant="ghost" onClick={() => dispatch({ type: 'teacher-solution-remove' })}>
                  {tr('Удалить решение')}
                </Button>
              ) : null}
            </div>
          </section>
        ) : null}
        <section className="task-subsection solution-setup" aria-labelledby="solution-setup-heading">
          <h3 id="solution-setup-heading">{tr('Решение')}</h3>
          <MethodChooser
            authoring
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
              <p>{progressNotice ?? tr('Проверяем сохранённое решение и прогресс разбора…')}</p>
              {progressNotice && onRetrySavedProgress ? <Button onClick={onRetrySavedProgress}>{tr('Повторить проверку')}</Button> : null}
              {onDiscardSavedProgress ? (
                <Button variant="ghost" onClick={onDiscardSavedProgress}>
                  {tr('Открыть без сохранённого прогресса разбора')}
                </Button>
              ) : null}
            </Callout>
          ) : null}
          <div className="solve-row" data-practice-target="solve">
            <Button
              variant="primary"
              practiceTarget="solve-run"
              onClick={onOpenWalkthrough}
              disabled={!ready || methodsPending || solveBlocked !== null || methodBlocked !== null || opening}
            >
              {tr('Разбор решения')}
            </Button>
            {walkthroughHint ? (
              <span className="hint hint--tight solve-row__hint" data-testid="walkthrough-hint">
                {walkthroughHint}
              </span>
            ) : null}
          </div>
        </section>
        {onOpenClassVariants && ready && variantsApplicable ? (
          <div className="task-variants">
            <Button onClick={onOpenClassVariants} disabled={variantsBlocked !== null}>
              {tr('Варианты задачи')}
            </Button>
            {ready && variantsBlocked ? <p className="hint hint--tight">{variantsBlocked}</p> : null}
          </div>
        ) : null}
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
