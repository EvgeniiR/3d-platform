import { useEffect, useRef, type ReactNode } from 'react';
import { tr } from '../../i18n/messages';
import type { ExplorationCompletion, ExplorationLanguage, ExplorationView } from '../../solve/exploration/types';
import { Button, Formula } from '../atoms';
import { explorationNotebookSteps, explorationTitle } from './presentation';

function StepExplanation({
  explanation,
}: {
  explanation: { readonly note: string; readonly premises: readonly string[]; readonly lines: readonly string[] };
}): ReactNode {
  return (
    <div className="exploration__proof">
      <p>{explanation.note}</p>
      <div className="exploration__proof-lines">
        {explanation.lines.map((line, index) => (
          <Formula key={index} tex={line} block fit />
        ))}
      </div>
      <details className="exploration__details">
        <summary>{tr('Использованные факты')}</summary>
        <ul>
          {explanation.premises.map((premise, index) => (
            <li key={index}>
              <Formula tex={premise} block fit />
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/**
 * The current checked proof follows its dependency order. Independent checked work and earlier justifications
 * remain in separate records; the latest action is open even when replacement moves its proof before a dependent step.
 */
export function ExplorationNotebook<L extends ExplorationLanguage = ExplorationLanguage>({
  view,
  statement,
}: {
  view: ExplorationView<L>;
  statement?: ReactNode;
}): ReactNode {
  const steps = explorationNotebookSteps(view);
  const newestIndex = Math.max(-1, ...steps.proof.map(({ index }) => index), ...steps.worksheet.map(({ index }) => index));
  const newest = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // happy-dom and old engines may lack it; the notebook still reads without scrolling.
    newest.current?.scrollIntoView?.({ block: 'nearest' });
  }, [view.state.id]);
  const renderStep = (
    event: (typeof steps.proof)[number]['event'],
    index: number,
    number?: number,
    category?: 'worksheet' | 'previous',
  ) => {
    const latest = index === newestIndex,
      last = event.explanation.lines.at(-1);
    return (
      <li
        key={event.state.id}
        ref={latest ? newest : undefined}
        data-step={number}
        data-history={index}
        data-worksheet={category === 'worksheet' || undefined}
        data-superseded={category === 'previous' || undefined}
      >
        <details key={`${event.state.id}:${latest}`} className={`exploration__step${latest ? ' is-latest' : ''}`} open={latest}>
          <summary>
            <span className="exploration__step-title">{explorationTitle(event.targetPresentation)}</span>
            {!latest && last ? <Formula tex={last} /> : null}
          </summary>
          {event.kind === 'replace' ? <p>{tr('Доказательство заменено')}</p> : null}
          <p className="exploration__step-method">{explorationTitle(event.presentation)}</p>
          <StepExplanation explanation={event.explanation} />
        </details>
      </li>
    );
  };
  return (
    <div className="exploration__notebook">
      {statement ? (
        <section className="exploration__statement" aria-label={tr('Условие')}>
          {statement}
        </section>
      ) : null}
      <details className="exploration__details">
        <summary>{tr('Дано')}</summary>
        <ul>
          {view.givens.map((fact) => (
            <li key={fact.ref.id}>
              <Formula tex={fact.tex} block fit />
            </li>
          ))}
        </ul>
      </details>
      {steps.proof.length ? (
        <ol className="exploration__steps">{steps.proof.map(({ event, index }, order) => renderStep(event, index, order + 1))}</ol>
      ) : null}
      {steps.worksheet.length ? (
        <details className="exploration__details">
          <summary>
            {tr('Другие проверенные шаги')} · {steps.worksheet.length}
          </summary>
          <p>{tr('Эти шаги остаются верными, но не используются в текущем доказательстве.')}</p>
          <ol className="exploration__steps">
            {steps.worksheet.map(({ event, index }) => renderStep(event, index, undefined, 'worksheet'))}
          </ol>
        </details>
      ) : null}
      {steps.previous.length ? (
        <details className="exploration__details">
          <summary>
            {tr('Предыдущие доказательства')} · {steps.previous.length}
          </summary>
          <p>{tr('Эти доказательства заменены и не входят в текущую запись решения.')}</p>
          <ol className="exploration__steps">
            {steps.previous.map(({ event, index }) => renderStep(event, index, undefined, 'previous'))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}

/**
 * The end of the exploration: the root is proved, so the answer is shown here and nothing more is to be filled in.
 * Presenting the solution to the class stays a separate choice, and the walkthrough keeps its answer hidden until shown.
 */
export function ExplorationEnd<L extends ExplorationLanguage = ExplorationLanguage>({
  view,
  completion,
  actionable,
  onPresent,
  onResume,
  onShowForks,
}: {
  view: ExplorationView<L>;
  completion: ExplorationCompletion<L> | null;
  actionable: boolean;
  onPresent: () => void;
  onResume: () => void;
  /** Shows the map, where the choices already passed offer another way. */
  onShowForks?: () => void;
}): ReactNode {
  const forks = (view.outline?.nodes ?? []).filter((node) => (node.offered ?? 0) >= 2).length;
  return (
    <section className="exploration__move exploration__end" aria-label={tr('Сейчас')}>
      <p className="exploration__eyebrow">{tr('Решение найдено')}</p>
      {completion ? (
        <>
          <h3>{tr('Ответ')}</h3>
          <Formula tex={completion.solution.answerTex} block fit />
        </>
      ) : (
        <p role="status">{tr('Записываем ответ…')}</p>
      )}
      {forks ? <p>{tr('Развилок пройдено: {{0}}', [forks])}</p> : null}
      <Button variant="primary" disabled={!actionable || !completion} onClick={onPresent}>
        {tr('Сделать решением урока')}
      </Button>
      <p>{tr('В «Разборе решения» шаги и ответ будут скрыты до показа')}</p>
      {forks && onShowForks ? <Button onClick={onShowForks}>{tr('Другой способ на развилке…')}</Button> : null}
      {completion && view.status !== 'complete' ? (
        <Button disabled={!actionable} onClick={onResume}>
          {tr('Продолжить исследование с этого шага')}
        </Button>
      ) : null}
    </section>
  );
}
