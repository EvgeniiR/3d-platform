/** Chained moves: pure selectors shared by both executors and the service. A chain adds only ordinary history events. */
import type {
  ExplorationGoal,
  ExplorationHistoryEvent,
  ExplorationLanguage,
  ExplorationNextChoice,
  ExplorationView,
} from '../solve/exploration/types';

/** The most events one «on to the next choice» command adds. */
export const FORCED_EVENT_LIMIT = 24;

/** Failures after which a chain stops where it is instead of failing the press that began it. */
export const CHAIN_STOPS: readonly string[] = ['capacity', 'no-continuation', 'missing-premises', 'stale-choice'];

/** What a chained press needs to remember about a choice it issued: where it points and what it does. */
export interface IssuedChoice {
  readonly goal: ExplorationGoal;
  readonly kind: ExplorationNextChoice['kind'];
}

/** The step a chosen method leaves ready at its own goal: every requirement is known, so only the step itself is left. */
export function readyPerform<L extends ExplorationLanguage>(focused: ExplorationView<L>, goal: ExplorationGoal) {
  return focused.choices.find((choice) => choice.kind === 'perform' && choice.targetGoal.id === goal.id);
}

/**
 * The next move that needs no decision: a ready conclusion, or the only way at the active goal. Nothing at a goal with
 * several ways, once the root is proved, or while no choice is offered.
 */
export function forcedChoice<L extends ExplorationLanguage>(view: ExplorationView<L>) {
  if (view.status !== 'ready') return undefined;
  const perform = view.choices.find((choice) => choice.kind === 'perform');
  if (perform) return perform;
  return view.choices.length === 1 ? view.choices[0] : undefined;
}

/**
 * Where «step back» goes: before the last event, or before the pair a single press made, a method chosen and performed at
 * the same goal. The root state id stands for the empty path.
 */
export function stepBackTarget<L extends ExplorationLanguage>(
  history: readonly ExplorationHistoryEvent<L>[],
  root: string | null,
): string | null {
  const last = history.at(-1);
  if (!last) return null;
  const before = history.at(-2);
  const pair = last.kind === 'perform' && before?.kind === 'choose-method' && JSON.stringify(before.target) === JSON.stringify(last.target);
  const kept = history.length - (pair ? 2 : 1);
  return kept === 0 ? root : history[kept - 1].state.id;
}
