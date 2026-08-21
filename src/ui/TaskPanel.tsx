/** Правая колонка: единая постановка задачи и управляемое раскрытие решения. */

import { type ReactNode, useEffect, useState } from 'react';
import type { Action, AppState } from '../app/store';
import type { StatementReference } from '../app/document';
import { cssColor, PALETTE } from '../scene/palette';
import type { Pt, Solution, SolveOutcome, TaskKind } from '../solve/types';
import { FIGURE_TARGET, TASK_GROUPS, TASK_SPECS, getTaskSpec } from '../solve/types';
import { statementParts } from '../tasks/statement';
import { Button, Callout, Chip, Field, Formula, Section, Select } from './atoms';
import { ConfirmModal } from './Modals';
import { StatementEditor, StatementView } from './StatementEditor';

export interface TaskPanelProps {
  state: AppState;
  points: readonly Pt[];
  outcome: SolveOutcome | null;
  solveBlocked: string | null;
  faces: readonly { ids: readonly string[] }[];
  /** Круглые тела сцены — из них выбирается предмет сечения. */
  bodies: readonly { id: string; label: string }[];
  sceneHoverPointId: string | null;
  onStatementReferenceFocus: (reference: StatementReference | null) => void;
  statementPickActive: boolean;
  pickedStatementReference: StatementReference | null;
  onStartStatementPick: () => void;
  onCancelStatementPick: () => void;
  dispatch: (action: Action) => void;
}

export function TaskPanel({
  state,
  points,
  outcome,
  solveBlocked,
  faces,
  bodies,
  sceneHoverPointId,
  onStatementReferenceFocus,
  statementPickActive,
  pickedStatementReference,
  onStartStatementPick,
  onCancelStatementPick,
  dispatch,
}: TaskPanelProps): ReactNode {
  const spec = getTaskSpec(state.taskKind);
  const nameOf = (id: string) => points.find((point) => point.id === id)?.name ?? '?';
  const ready = spec.slots.every(
    (field) => field.target === 'figure-or-body'
      || (state.slots[field.key]?.length ?? 0) === field.count,
  );
  const solution = outcome?.ok ? outcome.solution : null;
  const visibleParts = statementParts(state, faces.map((face) => face.ids));
  const hasTaskData = Object.values(state.slots).some((ids) => ids.length > 0);
  const [editing, setEditing] = useState(true);
  const [pendingKind, setPendingKind] = useState<TaskKind | null>(null);

  useEffect(() => {
    if (solution) setEditing(false);
    if (!state.solved) setEditing(true);
  }, [solution, state.solved]);

  const chooseKind = (kind: TaskKind) => {
    if (kind === state.taskKind) return;
    const filled = Object.values(state.slots).reduce((sum, ids) => sum + ids.length, 0);
    if (state.statement.edited || filled > 0) setPendingKind(kind);
    else dispatch({ type: 'set-task-kind', kind });
  };

  const dataSummary = spec.slots.map((field) => {
    if (field.target) {
      const value = (state.slots[field.key] ?? [])[0]
        ?? (field.target === 'figure-or-body' ? FIGURE_TARGET : '');
      const body = bodies.find((item) => item.id === value);
      return field.label + ': ' + (body ? body.label : value === FIGURE_TARGET ? 'многогранник' : 'не выбрано');
    }
    const value = (state.slots[field.key] ?? []).map(nameOf).join('');
    return `${field.label}: ${value || 'не выбрано'}`;
  }).join('; ');

  return (
    <div className="panel task-panel">
      {pendingKind ? (
        <ConfirmModal
          title="Изменить тип задачи?"
          consequence={`Условие и заполненные данные будут заменены шаблоном «${getTaskSpec(pendingKind).title}». Фигура и построения останутся без изменений.`}
          confirmLabel="Создать новый шаблон"
          onConfirm={() => dispatch({ type: 'set-task-kind', kind: pendingKind })}
          onClose={() => setPendingKind(null)}
        />
      ) : null}

      <Section
        title="Задача"
        actions={state.solved && !editing ? <Button size="sm" onClick={() => setEditing(true)}>Изменить</Button> : null}
      >
        {state.solved && !editing ? (
          <div className="task-summary">
            <span className="task-summary__kind">{spec.title}</span>
            <StatementView parts={visibleParts} activePointId={sceneHoverPointId} onFocus={onStatementReferenceFocus} />
            <p className="task-summary__data">{dataSummary}</p>
          </div>
        ) : (
          <div className="task-setup">
            <label className="field">
              <span className="field__label">Что найти</span>
              <select
                className="select select--wide"
                value={state.taskKind}
                onChange={(event) => chooseKind(event.target.value as TaskKind)}
                aria-label="Тип задачи"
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

            <details className="method-details">
              <summary>Формула и метод</summary>
              <p className="hint">{spec.method}</p>
              <div className="task-formula"><Formula tex={spec.formulaTex} block /></div>
            </details>

            <div className="task-subsection">
              <h3>Условие</h3>
              <StatementEditor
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
            </div>

            <div className="task-subsection">
              <div className="task-subsection__head">
                <div>
                  <h3>Данные задачи</h3>
                  <p className="hint hint--tight">По этим полям строится решение. Выберите поле, затем укажите объекты на чертеже.</p>
                </div>
                <Button size="sm" variant="ghost" disabled={!hasTaskData} onClick={() => dispatch({ type: 'clear-slots' })}>Очистить данные</Button>
              </div>
              <div className="slots">
                {spec.slots.map((field) => {
                  if (field.target) {
                    const value = (state.slots[field.key] ?? [])[0]
                      ?? (field.target === 'figure-or-body' ? FIGURE_TARGET : '');
                    const options = field.target === 'figure-or-body'
                      ? [
                          { value: FIGURE_TARGET, label: 'многогранник' },
                          ...bodies.map((body) => ({ value: body.id, label: body.label })),
                        ]
                      : [
                          { value: '', label: bodies.length > 0 ? 'выберите тело' : 'нет вычисляемых тел' },
                          ...bodies.map((body) => ({ value: body.id, label: body.label })),
                        ];
                    return (
                      <div className={'slot' + (value ? ' is-full' : '')} key={field.key}>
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
                          disabled={bodies.length === 0}
                          onClick={() => dispatch({ type: 'set-active-slot', key: state.activeSlot === field.key ? null : field.key })}
                        >
                          {state.activeSlot === field.key ? 'Остановить выбор' : 'Выбрать на чертеже'}
                        </Button>
                      </div>
                    );
                  }
                  const chosen = state.slots[field.key] ?? [];
                  const isActive = state.activeSlot === field.key;
                  const isFull = chosen.length === field.count;
                  return (
                    <div
                      key={field.key}
                      className={`slot${isActive ? ' is-active' : ''}${isFull ? ' is-full' : ''}`}
                    >
                      <button
                        type="button"
                        className="slot__select"
                        aria-pressed={isActive}
                        onClick={() => dispatch(isFull
                          ? { type: 'restart-slot', key: field.key }
                          : { type: 'set-active-slot', key: isActive ? null : field.key })}
                      >
                        <span className="slot__label">{field.label}</span>
                        <span className="slot__count" aria-live="polite">{chosen.length}/{field.count}</span>
                        <span className="slot__action">{isFull ? 'Выбрать заново' : isActive ? 'Остановить выбор' : 'Выбрать на чертеже'}</span>
                      </button>
                      <div className="slot__chips">
                        {chosen.map((id, index) => (
                          <Chip
                            key={`${id}-${index}`}
                            onRemove={() => dispatch({ type: 'slot-remove-point', key: field.key, index })}
                            removeLabel={`Убрать точку ${nameOf(id)} из поля «${field.label}»`}
                          >
                            {nameOf(id)}
                          </Chip>
                        ))}
                        {chosen.length < field.count ? (
                          <select
                            className="slot__picker"
                            value=""
                            aria-label={`Добавить точку: ${field.label}`}
                            onChange={(event) => {
                              if (event.target.value) dispatch({ type: 'slot-add-point', key: field.key, id: event.target.value });
                            }}
                          >
                            <option value="">+ точка</option>
                            {points.map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}
                          </select>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="solve-row">
              <Button variant="primary" onClick={() => dispatch({ type: 'solve' })} disabled={!ready || solveBlocked !== null}>
                Решить
              </Button>
              {!ready ? <span className="hint hint--tight">Заполните все данные задачи.</span> : null}
              {ready && solveBlocked ? <span className="hint hint--tight">{solveBlocked}</span> : null}
            </div>
          </div>
        )}
      </Section>

      {state.solutionStale ? <Callout kind="info" live="polite">Задача изменилась — решите заново.</Callout> : null}
      {outcome && !outcome.ok ? <Callout kind="error" live="assertive">{outcome.error}</Callout> : null}
      {solution ? <SolutionView state={state} solution={solution} dispatch={dispatch} /> : null}
    </div>
  );
}
function SolutionView({
  state,
  solution,
  dispatch,
}: {
  state: AppState;
  solution: Solution;
  dispatch: (action: Action) => void;
}): ReactNode {
  const total = solution.steps.length;
  const revealed = Math.min(state.revealed, total);
  // Раскрытие считается по устойчивым именам шагов: после пересчёта решения показанное
  // остаётся показанным, даже если список сдвинулся на шаг масштаба.
  const stepIds = solution.steps.map((step) => step.id);

  return (
    <Section title="Решение">
      <p className="solution__question">{solution.question}</p>

      <div className="answer" aria-live="polite">
        <span className="answer__label">Ответ</span>
        {state.hideAnswer ? <span className="answer__hidden">скрыт</span> : <span className="answer__value"><Formula tex={solution.answerTex} /></span>}
        {/* Раскрытие ответа перед классом — явное основное действие крупной кнопкой,
            а не переключатель до расчёта или ссылка рядом с самим ответом. */}
        <Button variant="primary" onClick={() => dispatch({ type: 'toggle-hide-answer' })}>
          {state.hideAnswer ? 'Показать ответ' : 'Скрыть ответ'}
        </Button>
      </div>

      {solution.warnings.length > 0 ? (
        <Callout kind="info">{solution.warnings.map((warning) => <div key={warning}>{warning}</div>)}</Callout>
      ) : null}

      <div className="steps-controls">
        {revealed < total ? (
          <Button size="sm" onClick={() => dispatch({ type: 'reveal-next', stepIds })}>
            {revealed === 0 ? 'Показать первый шаг' : 'Следующий шаг'}
          </Button>
        ) : null}
        {revealed < total ? (
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'reveal-all', stepIds })}>Показать все шаги</Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'collapse-steps' })}>Свернуть шаги</Button>
        )}
        <span className="steps-controls__counter" role="status" aria-live="polite">шаг {revealed} из {total}</span>
      </div>

      <ol className="steps">
        {solution.steps.slice(0, revealed).map((step, index) => (
          <li key={step.id}>
            <button
              type="button"
              className={`step${state.activeStepId === step.id ? ' is-active' : ''}`}
              aria-pressed={state.activeStepId === step.id}
              onClick={() => dispatch({ type: 'set-active-step', id: step.id })}
            >
              <span className="step__head"><span className="step__number">{index + 1}</span><span className="step__title">{step.title}</span></span>
              <span className="step__lines">{step.lines.map((line, lineIndex) => <Formula key={lineIndex} tex={line} block />)}</span>
              {step.note ? <span className="step__note">{step.note}</span> : null}
            </button>
          </li>
        ))}
      </ol>

      {revealed > 0 ? (
        <div className="steps-footer">
          <Button size="sm" variant={state.activeStepId === null ? 'default' : 'ghost'} onClick={() => dispatch({ type: 'set-active-step', id: null })}>
            Итоговый чертёж
          </Button>
          <span className="legend">
            <span className="legend__item" style={{ color: cssColor(PALETTE.cue.a) }}>первый объект</span>
            <span className="legend__item" style={{ color: cssColor(PALETTE.cue.b) }}>второй объект</span>
            <span className="legend__item" style={{ color: cssColor(PALETTE.cue.result) }}>ответ</span>
          </span>
        </div>
      ) : null}
    </Section>
  );
}
