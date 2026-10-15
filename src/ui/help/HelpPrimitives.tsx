import { createContext, type ReactNode, useContext } from 'react';
import type { HelpSession } from './useHelpSession';

export const HelpSessionContext = createContext<HelpSession | null>(null);
export function Recipe({ title, children }: { title: string; children: ReactNode }): ReactNode {
  return (
    <section className="help-recipe">
      <h4>{title}</h4>
      {children}
    </section>
  );
}
export function More({ title, children }: { title: string; children: ReactNode }): ReactNode {
  const session = useContext(HelpSessionContext);
  const key = `${session?.topic}:${title}`;
  return (
    <details
      className="help-more"
      open={session?.disclosures[key] ?? false}
      onToggle={(event) => {
        const open = event.currentTarget.open;
        if (session && open !== (session.disclosures[key] ?? false)) {
          session.setDisclosures((previous) => ({ ...previous, [key]: open }));
        }
      }}
    >
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
export function Steps({ children }: { children: ReactNode }): ReactNode {
  return <ol className="help-actions">{children}</ol>;
}
export function Note({ children }: { children: ReactNode }): ReactNode {
  return <p className="help-callout">{children}</p>;
}
