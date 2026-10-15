import { type RefObject, useEffect } from 'react';
import { guidanceCopy, type GuidanceNames } from './practiceGuidance';

/** One stable reading surface; the actual workspace control remains the action. */
export function ContextualGuidance({
  root,
  step,
  target,
  first,
  names,
  feedback,
  active,
}: {
  root: RefObject<HTMLDivElement | null>;
  step: number;
  target: string;
  first: string | null;
  names: GuidanceNames;
  feedback: string | null;
  active: boolean;
}) {
  const copy = guidanceCopy(step, target, first, names);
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

  return (
    <div className="practice-callout" data-subaction={`${step}:${target}:${first ?? ''}`} data-placement="coach">
      <h2>{copy.title}</h2>
      <div id="practice-explanation" aria-live="polite" aria-atomic="true">
        <p className="practice-callout__instruction">{feedback ?? copy.instruction}</p>
        <p className="practice-callout__purpose">{copy.purpose}</p>
      </div>
      {copy.tip ? <p className="practice-callout__tip">{copy.tip}</p> : null}
    </div>
  );
}

/**
 * The taskbook window covers the coach card, so the current instruction travels into it.
 *
 * The same copy source as the card: a teacher who opens the collection keeps reading the
 * sentence they were reading a moment ago, where the action now happens.
 */
export function PracticeWindowNote({ step, target }: { step: number; target: string }) {
  const copy = guidanceCopy(step, target, null);
  return (
    <div className="practice-window-note" role="note" aria-live="polite" aria-atomic="true" data-subaction={`${step}:${target}`}>
      <strong>{copy.title}</strong>
      <p className="practice-callout__instruction">{copy.instruction}</p>
      <p className="practice-callout__purpose">{copy.purpose}</p>
      {copy.tip ? <p className="practice-window-note__tip">{copy.tip}</p> : null}
    </div>
  );
}
