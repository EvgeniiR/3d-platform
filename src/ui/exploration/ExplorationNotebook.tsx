import { useEffect, useRef, type ReactNode } from 'react';
import { tr } from '../../i18n/messages';
import type { ExplorationCompletion, ExplorationLanguage, ExplorationView } from '../../solve/exploration/types';
import { Button, Formula } from '../atoms';
import { explorationTitle } from './presentation';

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
 * The solution as it is being written: the statement, what is given, and every performed step in order. The newest step
 * is open and the earlier ones fold to a line, so the page reads like the class's notebook.
 */
export function ExplorationNotebook<L extends ExplorationLanguage = ExplorationLanguage>({
  view,
  statement,
}: {
  view: ExplorationView<L>;
  statement?: ReactNode;
}): ReactNode {
  const steps = view.history.flatMap((event, index) => (event.kind === 'perform' ? [{ event, index }] : []));
  const newest = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // happy-dom and old engines may lack it; the notebook still reads without scrolling.
    newest.current?.scrollIntoView?.({ block: 'nearest' });
  }, [steps.length]);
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
      {steps.length ? (
        <ol className="exploration__steps">
          {steps.map(({ event, index }, order) => {
            const latest = order === steps.length - 1;
            const last = event.kind === 'perform' ? event.explanation.lines.at(-1) : undefined;
            return (
              <li key={event.state.id} ref={latest ? newest : undefined} data-step={order + 1} data-history={index}>
                <details key={`${event.state.id}:${latest}`} className={`exploration__step${latest ? ' is-latest' : ''}`} open={latest}>
                  <summary>
                    <span className="exploration__step-title">{explorationTitle(event.targetPresentation)}</span>
                    {!latest && last ? <Formula tex={last} /> : null}
                  </summary>
                  <p className="exploration__step-method">{explorationTitle(event.presentation)}</p>
                  {event.kind === 'perform' ? <StepExplanation explanation={event.explanation} /> : null}
                </details>
              </li>
            );
          })}
        </ol>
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
