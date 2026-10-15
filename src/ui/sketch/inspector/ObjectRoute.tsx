import type { ReactNode } from 'react';
import { Button } from '../../atoms';
import { tr } from '../../../i18n/messages';
import { ContextHead } from './ContextHead';

/**
 * The frame every object route shares: heading with the way back, then the body. The
 * dispatcher renders it once for all kinds, so moving between objects of different kinds
 * keeps the heading mounted and does not pull the caret away from the drawing.
 */
export function ObjectRoute({
  route,
  title,
  onBack,
  focusOnMount,
  children,
}: {
  route: string;
  title: string;
  onBack: () => void;
  focusOnMount?: boolean;
  children: ReactNode;
}): ReactNode {
  return (
    <div className="context-panel object-inspector" data-sketch-route={route}>
      <ContextHead title={title} onBack={onBack} focusOnMount={focusOnMount} />
      <div className="object-inspector__body">{children}</div>
    </div>
  );
}

/** Duplicates the object of the route; the copy becomes the selection. */
export function DuplicateButton({ onClick }: { onClick: () => void }): ReactNode {
  return <Button onClick={onClick}>{tr('Дублировать')}</Button>;
}
