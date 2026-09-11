import { type ReactNode, useState } from 'react';
import { Button } from './atoms';
import './helpWelcome.css';

const DISMISSED_KEY = 'stereometry.help-welcome.dismissed';

function wasDismissed(): boolean {
  try { return localStorage.getItem(DISMISSED_KEY) === '1'; }
  catch { return false; }
}

/** Browser guidance is deliberately independent of lesson persistence and history. */
export function useHelpWelcome(): [boolean, () => void] {
  const [dismissed, setDismissed] = useState(wasDismissed);
  return [dismissed, () => {
    try { localStorage.setItem(DISMISSED_KEY, '1'); }
    catch { /* The current app session still remembers dismissal if storage is blocked. */ }
    setDismissed(true);
  }];
}

export function HelpWelcome({ onOpen, onDismiss, compact = false }: { onOpen: () => void; onDismiss: () => void; compact?: boolean }): ReactNode {
  return (
    <section className={`overview-card help-welcome${compact ? ' help-welcome--compact' : ''}`} aria-label="Знакомство с площадкой">
      <div className="help-welcome__copy"><h2>Первый урок за пять шагов</h2>
      <p>От фигуры до показа классу — на одном примере.</p></div>
      <Button onClick={onOpen}>Короткое знакомство</Button>
      <Button variant="ghost" onClick={onDismiss}>Не показывать снова</Button>
    </section>
  );
}
