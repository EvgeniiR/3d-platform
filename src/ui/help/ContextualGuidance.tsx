import { type RefObject, useEffect } from 'react';
import { guidanceCopy } from './practiceGuidance';

/** One stable reading surface; the actual workspace control remains the action. */
export function ContextualGuidance({ root, step, target, first, feedback, active }: {
  root: RefObject<HTMLDivElement | null>;
  step: number; target: string; first: string | null; feedback: string | null; active: boolean;
}) {
  const copy = guidanceCopy(step, target, first);
  useEffect(() => {
    if (!active) return;
    const control = root.current?.querySelector<HTMLElement>('.practice-target');
    const previous = control?.getAttribute('aria-describedby');
    control?.setAttribute('aria-describedby', [previous, 'practice-explanation'].filter(Boolean).join(' '));
    return () => {
      if (previous) control?.setAttribute('aria-describedby', previous);
      else control?.removeAttribute('aria-describedby');
    };
  }, [root, step, target, first, active]);

  return <div className="practice-callout" data-subaction={`${step}:${target}:${first ?? ''}`} data-placement="coach">
    <h2>{copy.title}</h2>
    <div id="practice-explanation" aria-live="polite" aria-atomic="true">
      <p className="practice-callout__instruction">{feedback ?? copy.instruction}</p>
      <p className="practice-callout__purpose">{copy.purpose}</p>
    </div>
    {copy.tip ? <p className="practice-callout__tip">{copy.tip}</p> : null}
  </div>;
}
