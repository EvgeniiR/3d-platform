/** The footer slot of the add panel, into which each form portals its submit button. */

import { createPortal } from 'react-dom';
import { createContext, useContext, type ReactNode } from 'react';

export const AddSubmitTarget = createContext<HTMLElement | null>(null);

export function AddSubmit({ children }: { children: ReactNode }): ReactNode {
  const target = useContext(AddSubmitTarget);
  return target ? createPortal(children, target) : null;
}
