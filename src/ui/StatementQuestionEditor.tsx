import { useState, type ReactNode } from 'react';
import {
  MAX_STATEMENT_PROMPT_LENGTH,
  MAX_STATEMENT_QUESTION_PARTS,
  proofQuestionPart,
  type StatementProofClaim,
  type StatementQuestionPart,
  type StatementQuestionParts,
} from '../app/statementQuestionParts';
import type { Action, AppState } from '../app/store';
import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import type { ScenePoint } from '../model/types';
import { statementQuestionLabel } from '../tasks/statementQuestions';
import { Button } from './atoms';
import './statementQuestionEditor.css';

function proofLabel(claim: StatementProofClaim): string {
  return claim === 'perpendicular-lines' ? tr('Перпендикулярность прямых') : tr('Перпендикулярность плоскостей');
}

function ProofOperands({
  operands,
  points,
  onChange,
}: {
  operands: readonly (readonly string[])[];
  points: readonly ScenePoint[];
  onChange: (operands: readonly (readonly string[])[]) => void;
}): ReactNode {
  return operands.map((operand, index) => (
    <fieldset key={index} className="statement-parts__operand">
      <legend>{index === 0 ? tr('Первый объект') : tr('Второй объект')}</legend>
      {operand.map((id, position) => (
        <select
          key={position}
          className="select"
          value={id}
          aria-label={tr('Точка {{0}} объекта {{1}}', [position + 1, index + 1])}
          onChange={(event) =>
            onChange(
              operands.map((row, rowIndex) =>
                index === rowIndex ? row.map((point, col) => (col === position ? event.target.value : point)) : row,
              ),
            )
          }
        >
          <option value="" disabled>
            {tr('Выберите точку')}
          </option>
          {id && !points.some((point) => point.id === id) ? (
            <option value={id}>{tr('Точка «{{0}}» больше не существует.', [id])}</option>
          ) : null}
          {points.map((point) => (
            <option key={point.id} value={point.id} disabled={id !== point.id && operand.includes(point.id)}>
              {displayName(point.name)}
            </option>
          ))}
        </select>
      ))}
    </fieldset>
  ));
}

function DraftProof({ points, add }: { points: readonly ScenePoint[]; add: (part: StatementQuestionPart) => void }): ReactNode {
  const [claim, setClaim] = useState<StatementProofClaim>('perpendicular-lines');
  const [operands, setOperands] = useState<readonly (readonly string[])[]>([
    ['', ''],
    ['', ''],
  ]);
  const part = proofQuestionPart(claim, operands);
  return (
    <div className="statement-parts__draft">
      <label className="field">
        <span className="field__label">{tr('Что доказать')}</span>
        <select
          className="select"
          value={claim}
          onChange={(event) => {
            const next = event.target.value as StatementProofClaim;
            const empty = next === 'perpendicular-lines' ? ['', ''] : ['', '', ''];
            setClaim(next);
            setOperands([empty, empty]);
          }}
        >
          <option value="perpendicular-lines">{proofLabel('perpendicular-lines')}</option>
          <option value="perpendicular-planes">{proofLabel('perpendicular-planes')}</option>
        </select>
      </label>
      <ProofOperands operands={operands} points={points} onChange={setOperands} />
      <Button
        disabled={!part}
        onClick={() => {
          if (part) add(part);
        }}
      >
        {tr('Добавить доказательство')}
      </Button>
    </div>
  );
}

export function StatementQuestionEditor({ state, dispatch }: { state: AppState; dispatch: (action: Action) => void }): ReactNode {
  const parts = state.statement.parts ?? [];
  const points = state.scene.points.filter(({ id }) => !state.pendingSegmentPointIds.includes(id));
  const [draftProof, setDraftProof] = useState(false);
  const save = (next: StatementQuestionParts, typingPart?: number) =>
    dispatch({ type: 'set-statement-parts', parts: next.length > 1 ? next : null, typingPart });
  const add = (part: StatementQuestionPart) => {
    const at = parts.findIndex(({ kind }) => kind === 'solve');
    save(at < 0 ? [part, { kind: 'solve' }] : [...parts.slice(0, at), part, ...parts.slice(at)]);
    setDraftProof(false);
  };
  const change = (index: number, part: StatementQuestionPart, typing = false) =>
    save(
      parts.map((item, at) => (at === index ? part : item)),
      typing ? index : undefined,
    );
  const move = (index: number, direction: -1 | 1) => {
    const destination = index + direction;
    const next = [...parts];
    [next[index], next[destination]] = [next[destination], next[index]];
    save(next);
  };
  const canAdd = parts.length < MAX_STATEMENT_QUESTION_PARTS;

  return (
    <details className="statement-parts" open={parts.length ? true : undefined}>
      <summary>{tr('Подпункты')}</summary>
      {parts.length ? (
        <ol className="statement-parts__list">
          {parts.map((part, index) => {
            const label = statementQuestionLabel(index);
            return (
              <li key={index}>
                <h4>{tr('Пункт {{0}}', [label])}</h4>
                {part.kind === 'prompt' ? (
                  <textarea
                    className="statement statement--editor"
                    aria-label={tr('Текст пункта {{0}}', [label])}
                    maxLength={MAX_STATEMENT_PROMPT_LENGTH}
                    value={part.text}
                    onChange={(event) => change(index, { kind: 'prompt', text: event.target.value }, true)}
                  />
                ) : null}
                {part.kind === 'solve' ? (
                  <label className="field">
                    <span className="field__label">{tr('Данные только для пункта {{0}}', [label])}</span>
                    <textarea
                      className="statement statement--editor"
                      maxLength={MAX_STATEMENT_PROMPT_LENGTH}
                      value={part.given ?? ''}
                      onChange={(event) => change(index, { kind: 'solve', given: event.target.value }, true)}
                    />
                    <small>{tr('Этот пункт решает площадка.')}</small>
                  </label>
                ) : null}
                {part.kind === 'section-construction' ? <p>{tr('Построение сечения по данным задачи')}</p> : null}
                {part.kind === 'proof' ? (
                  <>
                    <p>{proofLabel(part.claim)}</p>
                    <ProofOperands
                      operands={part.operands}
                      points={points}
                      onChange={(operands) => {
                        const replacement = proofQuestionPart(part.claim, operands);
                        if (replacement) change(index, replacement);
                      }}
                    />
                  </>
                ) : null}
                <div className="statement-parts__actions">
                  <Button disabled={index === 0} ariaLabel={tr('Переместить пункт {{0}} выше', [label])} onClick={() => move(index, -1)}>
                    {tr('Выше')}
                  </Button>
                  <Button
                    disabled={index === parts.length - 1}
                    ariaLabel={tr('Переместить пункт {{0}} ниже', [label])}
                    onClick={() => move(index, 1)}
                  >
                    {tr('Ниже')}
                  </Button>
                  {part.kind !== 'solve' ? (
                    <Button ariaLabel={tr('Удалить пункт {{0}}', [label])} onClick={() => save(parts.filter((_, at) => at !== index))}>
                      {tr('Удалить')}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      {canAdd ? (
        <div className="statement-parts__actions">
          <Button onClick={() => add({ kind: 'prompt', text: '' })}>{tr('Добавить текстовый пункт')}</Button>
          {state.taskKind === 'section' && !parts.some((part) => part.kind === 'section-construction') ? (
            <Button onClick={() => add({ kind: 'section-construction' })}>{tr('Добавить построение сечения')}</Button>
          ) : null}
          <Button active={draftProof} onClick={() => setDraftProof(!draftProof)}>
            {tr('Указать доказательство')}
          </Button>
        </div>
      ) : null}
      {canAdd && draftProof ? <DraftProof points={points} add={add} /> : null}
    </details>
  );
}
