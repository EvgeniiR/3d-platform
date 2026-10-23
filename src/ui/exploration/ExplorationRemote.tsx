import type { ReactNode, RefObject } from 'react';
import { tr } from '../../i18n/messages';
import type { ApqExplorationLanguage, ExplorationLanguage, ExplorationView } from '../../solve/exploration/types';
import { Button } from '../atoms';
import { explorationQuantityText } from './presentation';

/** Folding changes the drawing's room, never the mathematical state or selected action. */
export function ExplorationRemote<L extends ExplorationLanguage = ApqExplorationLanguage>({
  view,
  onExpand,
  onClose,
  expandRef,
}: {
  view: ExplorationView<L> | null;
  onExpand: () => void;
  onClose: () => void;
  expandRef: RefObject<HTMLButtonElement | null>;
}): ReactNode {
  const goal = view?.openGoals.find((candidate) => candidate.ref.id === view.activeGoal?.id);
  return (
    <span className="exploration-remote" role="group" aria-label={tr('Исследовать решение')}>
      {goal && view ? (
        <span className="exploration-remote__goal">{explorationQuantityText(goal.quantity, view, goal.presentation)}</span>
      ) : null}
      <Button buttonRef={expandRef} onClick={onExpand}>
        {tr('Развернуть исследование')}
      </Button>
      <Button variant="ghost" onClick={onClose}>
        {tr('Вернуться к задаче')}
      </Button>
    </span>
  );
}
