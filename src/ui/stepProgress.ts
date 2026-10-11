import { tr } from '../i18n/messages';
import type { AppState } from '../app/store';

/**
 * Where the class stands in a solution's steps, read once for every control that drives them.
 *
 * The card's own row and the folded walkthrough's strip both press `reveal-next`, and both must
 * say the same thing about what that press opens; one function keeps the two from drifting.
 */
export interface StepProgress {
  total: number;
  revealed: number;
  /**
   * “Reveal steps in two taps”: the last revealed step may stand at its question, with its formulas
   * and note still closed. Every step before it is open in full. `revealedStage` is kept
   * `'full'` by the reducer whenever the option is off.
   */
  waiting: boolean;
  allOpen: boolean;
  /** What the next press of `reveal-next` opens; meaningless once `allOpen`. */
  nextLabel: string;
  /**
   * The step in focus, as an index into the steps (−1 when none is open): `activeStepId` when it
   * names an open step, and with the final drawing chosen the last open one — the step the class
   * has just read. The card, the strip, the step remote and the caption all say this one number.
   */
  focus: number;
}

export function stepProgress(
  state: Pick<AppState, 'revealed' | 'revealedStage' | 'activeStepId'>,
  stepIds: readonly string[],
): StepProgress {
  const total = stepIds.length;
  const revealed = Math.min(state.revealed, total);
  const waiting = revealed > 0 && state.revealedStage === 'question';
  const chosen = stepIds.indexOf(state.activeStepId ?? '');
  return {
    focus: chosen >= 0 && chosen < revealed ? chosen : revealed - 1,
    total,
    revealed,
    waiting,
    allOpen: revealed === total && !waiting,
    nextLabel: waiting ? tr("Показать вычисление") : revealed === 0 ? tr("Показать первый шаг") : tr("Следующий шаг"),
  };
}

/** What the strip under the drawing says while the card is open: the step in focus, as the card does. */
export function stepStatusText(
  state: Pick<AppState, 'revealed' | 'revealedStage' | 'activeStepId'>,
  stepIds: readonly string[],
): string {
  return tr("Разбор решения: шаг {{0}} из {{1}}", [stepProgress(state, stepIds).focus + 1, stepIds.length]);
}
