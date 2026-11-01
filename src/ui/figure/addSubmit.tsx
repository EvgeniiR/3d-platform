/** The submit follows its own operands and any exact refusal, including in a long form. */
import type { ReactNode } from 'react';
export function AddSubmit({ children }: { children: ReactNode }): ReactNode {
  return <div className="construction-form__submit">{children}</div>;
}
