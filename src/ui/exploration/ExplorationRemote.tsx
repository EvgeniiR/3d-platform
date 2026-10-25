import type { ReactNode, RefObject } from 'react';
import { tr } from '../../i18n/messages';
import type { ExplorationLanguage, ExplorationView } from '../../solve/exploration/types';
import { Button } from '../atoms';
import { explorationNowText } from './presentation';

/** Folding changes the drawing's room, never the mathematical state or selected action. */
export function ExplorationRemote<L extends ExplorationLanguage = ExplorationLanguage>({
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
  const now = view ? explorationNowText(view) : undefined;
  return (
    <span className="exploration-remote" role="group" aria-label={tr('Исследовать решение')}>
      {now ? <span className="exploration-remote__goal">{tr('Сейчас: {{0}}', [now])}</span> : null}
      <Button buttonRef={expandRef} onClick={onExpand}>
        {tr('Развернуть исследование')}
      </Button>
      <Button variant="ghost" onClick={onClose}>
        {tr('Вернуться к задаче')}
      </Button>
    </span>
  );
}
