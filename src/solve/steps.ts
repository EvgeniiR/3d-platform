/**
 * Reconciling the revealed steps after a solution is recomputed.
 *
 * A teacher reveals the steps one at a time in front of the class. A recomputation — for
 * example, switching on the length unit `a` — must not collapse what is already shown: the
 * set of steps changes only by the scale normalisation at the start and the scale return at
 * the end. So steps are matched by their stable ids, not by their ordinal numbers.
 */

/**
 * How far the last revealed step is open: `'question'` shows its title and its cues on the
 * drawing and keeps its formulas closed, `'full'` shows everything. Every earlier step is
 * always open in full; see “Reveal steps in two taps” in `AppState.stepReveal`.
 */
export type RevealStage = 'question' | 'full';

export interface StepProgress {
  /** How many steps are revealed — a counter from the start of the list. */
  revealed: number;
  activeStepId: string | null;
  /** The stage of the last revealed step; meaningless while nothing is revealed. */
  stage: RevealStage;
}

export interface Reconciled extends StepProgress {
  /**
   * The teacher has lost their place in the solution: the highlighted step is gone or none of
   * the shown ones remain. This has to be said out loud.
   *
   * The disappearance of a single step is not accompanied by a message on its own: switching
   * off the length unit is exactly what the teacher is after, and the list of steps is in
   * front of them. A message for every such case would be noise, not help.
   */
  dropped: boolean;
}

export function reconcileProgress(previousIds: readonly string[], nextIds: readonly string[], progress: StepProgress): Reconciled {
  // A reveal brought back for the new list itself (the take-back of a drawing, over a list the question had since changed)
  // names a step of that list and none of the old one: it is already expressed in the new list.
  if (
    progress.revealed > 0 &&
    progress.revealed <= nextIds.length &&
    progress.activeStepId !== null &&
    nextIds.indexOf(progress.activeStepId) < progress.revealed &&
    nextIds.includes(progress.activeStepId) &&
    !previousIds.includes(progress.activeStepId)
  )
    return { ...progress, dropped: false };
  const shown = previousIds.slice(0, Math.max(0, progress.revealed));
  const positions = shown.map((id) => nextIds.indexOf(id)).filter((index) => index >= 0);

  // A revealed step is not closed again: the counter stretches to the farthest of those already
  // seen. A normalisation step inserted at the start merely shifts the count.
  const revealed = positions.length > 0 ? Math.max(...positions) + 1 : 0;

  const activeStepId = progress.activeStepId !== null && nextIds.includes(progress.activeStepId) ? progress.activeStepId : null;

  const dropped = (progress.activeStepId !== null && activeStepId === null) || (shown.length > 0 && positions.length === 0);

  // Only the step that was waiting at its question keeps waiting. When the new list ends
  // the revealed range on another step, that step had been opened in full before.
  const waiting = progress.stage === 'question' && progress.revealed > 0 ? previousIds[progress.revealed - 1] : undefined;
  const stage: RevealStage = revealed > 0 && waiting !== undefined && nextIds[revealed - 1] === waiting ? 'question' : 'full';

  return { revealed, activeStepId, stage, dropped };
}
