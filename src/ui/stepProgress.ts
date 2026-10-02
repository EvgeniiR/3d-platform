import { tr } from '../i18n/messages';
import type { AppState } from '../app/store';

/**
 * Where the class stands in a solution's steps, read once for every control that drives them.
 *
 * The panel's own row and the presentation strip both press `reveal-next`, and both must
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
}

export function stepProgress(state: Pick<AppState, 'revealed' | 'revealedStage'>, total: number): StepProgress {
  const revealed = Math.min(state.revealed, total);
  const waiting = revealed > 0 && state.revealedStage === 'question';
  return {
    total,
    revealed,
    waiting,
    allOpen: revealed === total && !waiting,
    nextLabel: waiting ? tr("Показать вычисление") : revealed === 0 ? tr("Показать первый шаг") : tr("Следующий шаг"),
  };
}
