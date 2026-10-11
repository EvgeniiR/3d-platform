/**
 * Shared steps of the walkthrough tests: a library task on the board, solved, walked into
 * and revealed through the ordinary reducer, and the explanation the workspace would draw for
 * any state through the same builder (`buildSolveInput`). Test support only.
 */
import { solve } from '../solve/solvers';
import type { SolutionMethod, SolveOutcome } from '../solve/types';
import type { LibraryTask } from '../tasks/library';
import { buildSolveInput } from './solveInput';
import { createInitialState, reducer, type Action, type AppState } from './store';

export function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

export function onBoard(task: LibraryTask): AppState {
  return run(createInitialState(), { type: 'load-library-task', task });
}

/** The explanation of this state under its own method and route, from the shared input builder. */
export function explain(state: AppState): SolveOutcome {
  return solve(state.taskKind, {
    ...buildSolveInput(state),
    method: state.solutionMethod,
    route: state.solutionRoute,
    scale: state.scale,
  });
}

export function stepIds(state: AppState): string[] {
  const outcome = explain(state);
  return outcome.ok ? outcome.solution.steps.map((step) => step.id) : [];
}

/** The solution methods a task may be explained by; each is walked through on its own. */
export const METHODS: readonly SolutionMethod[] = ['coordinate', 'synthetic', 'volume', 'traces'];

/**
 * The task solved under `method` (its own when omitted), the walkthrough entered, `open`
 * steps revealed and the answer shown; `null` when the task does not solve under that method
 * or has fewer steps than asked.
 */
export function walking(task: LibraryTask, method?: SolutionMethod, open = 2, withAnswer = true): AppState | null {
  let board = onBoard(task);
  if (board.scene.points.length === 0) return null;
  if (method !== undefined) board = run(board, { type: 'set-solution-method', method });
  const outcome = explain(board);
  if (!outcome.ok || outcome.solution.steps.length < open) return null;
  const ids = outcome.solution.steps.map((step) => step.id);
  let state = run(board, { type: 'enter-walkthrough', solve: true });
  for (let step = 0; step < open; step += 1) state = run(state, { type: 'reveal-next', stepIds: ids });
  if (withAnswer) state = run(state, { type: 'toggle-hide-answer' });
  return state;
}
