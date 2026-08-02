/** Правая колонка: что найти, какие объекты выбраны и пошаговое решение. */

import { type ReactNode } from 'react';
import type { Action, AppState } from '../app/store';
import { cssColor, PALETTE } from '../scene/palette';
import type { Pt, Solution, SolveOutcome } from '../solve/types';
import { TASK_GROUPS, TASK_SPECS, getTaskSpec } from '../solve/types';
import { Button, Callout, Chip, Formula, Section } from './atoms';

export interface TaskPanelProps {
  state: AppState;
  points: readonly Pt[];
  outcome: SolveOutcome | null;
  solveBlocked: string | null;
  dispatch: (action: Action) => void;
}

export function TaskPanel({ state, points, outcome, solveBlocked, dispatch }: TaskPanelProps): ReactNode {
  const spec = getTaskSpec(state.taskKind);
  const nameOf = (id: string) => points.find((p) => p.id === id)?.name ?? '?';
  const ready = spec.slots.every((slot) => (state.slots[slot.key]?.length ?? 0) === slot.count);
  const solution = outcome?.ok ? outcome.solution : null;

  return (
    <div className="panel">
      {state.statement ? (
        <Section title="Условие">
          <p className="statement">{state.statement}</p>
        </Section>
      ) : null}

      <Section title="Что найти" hint={spec.method}>
        <select
          className="select select--wide"
          value={state.taskKind}
          onChange={(event) => dispatch({ type: 'set-task-kind', kind: event.target.value as typeof state.taskKind })}
          aria-label="Тип задачи"
        >
          {TASK_GROUPS.map((group) => (
            <optgroup key={group.id} label={group.title}>
              {TASK_SPECS.filter((s) => s.group === group.id).map((s) => (
                <option key={s.kind} value={s.kind}>
                  {s.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <div className="task-formula">
          <Formula tex={spec.formulaTex} block />
        </div>
      </Section>

      <Section
        title="Объекты задачи"
        hint="Щёлкните по строке, а затем по вершинам в сцене. По ребру можно задать сразу прямую, по грани — плоскость."
        actions={
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'clear-slots' })}>
            очистить
          </Button>
        }
      >
        <div className="slots">
          {spec.slots.map((slot) => {
            const chosen = state.slots[slot.key] ?? [];
            const isActive = state.activeSlot === slot.key;
            const isFull = chosen.length === slot.count;
            return (
              <div
                key={slot.key}
                className={`slot${isActive ? ' is-active' : ''}${isFull ? ' is-full' : ''}`}
                onClick={() => dispatch({ type: 'set-active-slot', key: slot.key })}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    dispatch({ type: 'set-active-slot', key: slot.key });
                  }
                }}
              >
                <div className="slot__head">
                  <span className="slot__label">{slot.label}</span>
                  <span className="slot__count">
                    {chosen.length}/{slot.count}
                  </span>
                </div>
                <div className="slot__chips">
                  {chosen.map((id, index) => (
                    <Chip
                      key={`${id}-${index}`}
                      onRemove={() => dispatch({ type: 'slot-remove-point', key: slot.key, index })}
                    >
                      {nameOf(id)}
                    </Chip>
                  ))}
                  {chosen.length < slot.count ? (
                    <select
                      className="slot__picker"
                      value=""
                      aria-label={`Добавить точку: ${slot.label}`}
                      onChange={(event) => {
                        if (event.target.value === '') return;
                        dispatch({ type: 'slot-add-point', key: slot.key, id: event.target.value });
                      }}
                    >
                      <option value="">+ точка</option>
                      {points.map((point) => (
                        <option key={point.id} value={point.id}>
                          {point.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
                {isActive && !isFull ? <p className="slot__hint">выбирайте точки в сцене</p> : null}
              </div>
            );
          })}
        </div>

        <div className="solve-row">
          <Button variant="primary" onClick={() => dispatch({ type: 'solve' })} disabled={!ready || solveBlocked !== null}>
            Решить
          </Button>
          {!ready ? <span className="hint hint--tight">заполните все объекты условия</span> : null}
          {ready && solveBlocked ? <span className="hint hint--tight">{solveBlocked}</span> : null}
        </div>
      </Section>

      {outcome && !outcome.ok ? <Callout kind="error">{outcome.error}</Callout> : null}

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

  return (
    <Section title="Решение">
      <p className="solution__question">{solution.question}</p>

      <div className="answer">
        <span className="answer__label">Ответ</span>
        {state.hideAnswer ? (
          <span className="answer__hidden">скрыт</span>
        ) : (
          <span className="answer__value">
            <Formula tex={solution.answerTex} />
          </span>
        )}
        <button type="button" className="answer__toggle" onClick={() => dispatch({ type: 'toggle-hide-answer' })}>
          {state.hideAnswer ? 'показать' : 'скрыть'}
        </button>
      </div>

      {solution.warnings.length > 0 ? (
        <Callout kind="info">
          {solution.warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </Callout>
      ) : null}

      <div className="steps-controls">
        {revealed < total ? (
          <Button size="sm" onClick={() => dispatch({ type: 'reveal-next', total })}>
            Следующий шаг
          </Button>
        ) : null}
        {revealed < total ? (
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'reveal-all', total })}>
            Показать всё решение
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'collapse-steps' })}>
            Свернуть выкладки
          </Button>
        )}
        <span className="steps-controls__counter">
          шаг {revealed} из {total}
        </span>
      </div>

      <ol className="steps">
        {solution.steps.slice(0, revealed).map((step, index) => (
          <li
            key={step.title + String(index)}
            className={`step${state.activeStep === index ? ' is-active' : ''}`}
            onClick={() => dispatch({ type: 'set-active-step', index })}
          >
            <div className="step__head">
              <span className="step__number">{index + 1}</span>
              <span className="step__title">{step.title}</span>
            </div>
            <div className="step__lines">
              {step.lines.map((line, lineIndex) => (
                <Formula key={lineIndex} tex={line} block />
              ))}
            </div>
            {step.note ? <p className="step__note">{step.note}</p> : null}
          </li>
        ))}
      </ol>

      {revealed > 0 ? (
        <div className="steps-footer">
          <Button
            size="sm"
            variant={state.activeStep === null ? 'default' : 'ghost'}
            onClick={() => dispatch({ type: 'set-active-step', index: null })}
          >
            Итоговый чертёж
          </Button>
          <span className="legend">
            <span className="legend__item" style={{ color: cssColor(PALETTE.cue.a) }}>
              первый объект
            </span>
            <span className="legend__item" style={{ color: cssColor(PALETTE.cue.b) }}>
              второй объект
            </span>
            <span className="legend__item" style={{ color: cssColor(PALETTE.cue.result) }}>
              ответ
            </span>
          </span>
        </div>
      ) : null}
    </Section>
  );
}
