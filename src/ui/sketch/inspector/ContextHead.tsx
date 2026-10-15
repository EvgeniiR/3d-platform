import { type ReactNode, useEffect, useRef } from 'react';
import { tr } from '../../../i18n/messages';
import { Button } from '../../atoms';

export function ContextHead({
  title,
  onBack,
  focusOnMount = true,
}: {
  title: string;
  onBack: () => void;
  /**
   * The label route passes `false`: it puts the caret straight into the text field
   * instead (see `LabelInspector`), and this heading's
   * mount-time focus would otherwise compete with it for the caret.
   */
  focusOnMount?: boolean;
}): ReactNode {
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focusOnMount) heading.current?.focus();
  }, [focusOnMount]);
  return (
    <header className="context-panel__head">
      <Button size="sm" variant="ghost" onClick={onBack}>
        <span className="context-panel__back-icon" aria-hidden="true">
          ←
        </span>
        <span>{tr('К обзору')}</span>
      </Button>
      <strong ref={heading} tabIndex={-1}>
        {title}
      </strong>
    </header>
  );
}
