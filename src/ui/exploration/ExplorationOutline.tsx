import { useEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../../i18n/messages';
import type { ExplorationGoal, ExplorationLanguage, ExplorationOutlineNode, ExplorationView } from '../../solve/exploration/types';
import { Button } from '../atoms';
import { outlineNode, outlineProgress } from './outline';
import { explorationStepNumber, explorationTitle } from './presentation';

type Node<L extends ExplorationLanguage> = ExplorationOutlineNode<L>;

const isOpen = (node: { readonly status: string }): boolean => node.status !== 'proved' && node.status !== 'given';

/** The status as words, with a symbol that does not rely on colour. */
function statusChip<L extends ExplorationLanguage>(view: ExplorationView<L>, node: Node<L>): { symbol: string; text: string } {
  switch (node.status) {
    case 'choose-method':
      return { symbol: '○', text: tr('нужен способ') };
    case 'waiting-premises':
      return {
        symbol: '◐',
        text: tr('ждёт {{0}}', [node.children.filter((child) => outlineNode(view, child) && isOpen(outlineNode(view, child)!)).length]),
      };
    case 'ready':
      return { symbol: '●', text: tr('можно вывести') };
    case 'proved': {
      const number = node.step === undefined ? undefined : explorationStepNumber(view, node.step);
      return { symbol: '✓', text: number === undefined ? tr('доказано') : tr('шаг {{0}}', [number]) };
    }
    case 'given':
      return { symbol: '·', text: tr('дано') };
  }
}

/**
 * The goal tree of the path, from the question down to the data: each goal says in words where it stands, how it was
 * reached and how many ways it has or had. A goal that serves several others stands once and is cited afterwards.
 */
export function ExplorationOutline<L extends ExplorationLanguage = ExplorationLanguage>({
  view,
  actionable,
  target,
  forks,
  onFocus,
  onBacktrack,
  onShowStep,
}: {
  view: ExplorationView<L>;
  actionable: boolean;
  /** A goal to bring into view, such as one tapped in the breadcrumb. */
  target?: string | null;
  /** Marks the choices that offered more than one way. */
  forks?: boolean;
  onFocus: (goal: ExplorationGoal) => void;
  /** Goes back to the state before a committed choice, so that another way can be chosen there. */
  onBacktrack: (ancestor: string) => void;
  onShowStep: (step: number) => void;
}): ReactNode {
  const outline = view.outline;
  const [expanded, setExpanded] = useState<string | null>(null);
  const targetRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    targetRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [target, outline]);
  if (!outline) return null;
  const progress = outlineProgress(view);
  const shown = new Set<string>();

  const row = (goal: ExplorationGoal): ReactNode => {
    const node = outlineNode(view, goal);
    if (!node) return null;
    const title = explorationTitle(node.presentation);
    if (shown.has(node.goal.id)) {
      return (
        <li key={`${node.goal.id}:again`} className="exploration__node exploration__node--again">
          <span className="exploration__node-row">
            {title} <span className="exploration__chip">{tr('см. выше')}</span>
          </span>
        </li>
      );
    }
    shown.add(node.goal.id);
    const chip = statusChip(view, node);
    const children = node.children.map((child) => outlineNode(view, child)).filter((child): child is Node<L> => child !== undefined);
    const givens = children.filter((child) => child.status === 'given' && !shown.has(child.goal.id));
    const committed = node.status !== 'choose-method' && node.status !== 'given';
    const open = expanded === node.goal.id;
    const step = node.step === undefined ? undefined : explorationStepNumber(view, node.step);
    const alternatives = node.offered !== undefined && node.offered >= 2 ? node.offered - 1 : 0;
    const press = (): void => {
      if (node.status === 'given') return;
      if (committed) setExpanded(open ? null : node.goal.id);
      else onFocus(node.goal);
    };
    return (
      <li
        key={node.goal.id}
        ref={target === node.goal.id ? targetRow : undefined}
        className={`exploration__node exploration__node--${node.status}${target === node.goal.id ? ' is-target' : ''}${forks && alternatives ? ' is-fork' : ''}`}
      >
        <button
          type="button"
          className="exploration__node-row"
          aria-expanded={committed ? open : undefined}
          disabled={node.status === 'given' || !actionable}
          onClick={press}
        >
          <span className="exploration__chip">
            <span aria-hidden="true">{chip.symbol}</span> {chip.text}
          </span>
          <span className="exploration__node-title">{title}</span>
          {node.method ? <span className="exploration__node-method">{explorationTitle(node.method)}</span> : null}
          {node.status === 'choose-method' && (node.ways ?? 0) >= 2 ? (
            <span className="exploration__chip">{tr('способов: {{0}}', [node.ways])}</span>
          ) : null}
          {alternatives ? <span className="exploration__chip">{tr('другой способ ({{0}})', [alternatives])}</span> : null}
        </button>
        {node.status === 'proved' && node.replaceable ? (
          <div className="exploration__node-actions">
            <Button disabled={!actionable} onClick={() => onFocus(node.goal)}>
              {tr('Заменить доказательство')}
            </Button>
          </div>
        ) : null}
        {open ? (
          <div className="exploration__node-actions">
            {isOpen(node) ? <Button onClick={() => onFocus(node.goal)}>{tr('К этой цели')}</Button> : null}
            {step !== undefined ? <Button onClick={() => onShowStep(step)}>{tr('К записи')}</Button> : null}
            {node.chosenFrom && !(node.status === 'proved' && node.replaceable) ? (
              <Button onClick={() => onBacktrack(node.chosenFrom!.id)}>{tr('Другой способ здесь')}</Button>
            ) : null}
          </div>
        ) : null}
        {children.length ? (
          <ul>
            {children.filter((child) => child.status !== 'given' || shown.has(child.goal.id)).map((child) => row(child.goal))}
            {givens.length ? (
              <li className="exploration__node exploration__node--given">
                <details className="exploration__details">
                  <summary>
                    {tr('дано')} · {givens.length}
                  </summary>
                  <ul>
                    {givens.map((given) => {
                      shown.add(given.goal.id);
                      return (
                        <li key={given.goal.id} className="exploration__node-row">
                          {explorationTitle(given.presentation)}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              </li>
            ) : null}
          </ul>
        ) : null}
      </li>
    );
  };

  return (
    <div className="exploration__outline">
      <p className="exploration__progress">
        {tr('Доказано {{0}} из {{1}} · развилок впереди: {{2}}', [progress.proved, progress.total, progress.forks])}
      </p>
      <ul className="exploration__tree">{row(outline.root)}</ul>
    </div>
  );
}
