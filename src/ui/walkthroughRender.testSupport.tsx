/**
 * Renders the walkthrough card the way `App` feeds it, with the explanation computed from the
 * state alone through the shared builder. Test support only.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { LessonChanges } from '../app/lessonChanges';
import { buildSolveInput } from '../app/solveInput';
import type { Action, AppState } from '../app/store';
import { taskIsReady } from '../app/taskReadiness';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { getMethodOptions } from '../solve/methods';
import { solve } from '../solve/solvers';
import type { Solution, SolutionStep, SolveOutcome } from '../solve/types';
import { WalkthroughCard } from './Walkthrough';

export interface Rendered {
  host: HTMLElement;
  dispatched: Action[];
}

export interface RenderOptions {
  /** Replaces the outcome the state would give. */
  outcome?: (outcome: SolveOutcome | null) => SolveOutcome | null;
  changes?: LessonChanges | null;
  onLookAlong?: (step: SolutionStep) => void;
  onFlatten?: (step: SolutionStep) => void;
  fullscreenAvailable?: boolean;
  calls?: string[];
}

let root: Root | null = null;
let container: HTMLElement | null = null;

export function cleanup(): void {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.replaceChildren();
}

const INPUT_FIELDS = ['scene', 'walkthrough', 'lessonCheckpoint', 'taskKind', 'slots', 'statement', 'scale'] as const;
let lastInput: { state: AppState; input: ReturnType<typeof buildSolveInput> } | null = null;

/**
 * The solve input of this state. Like the workspace, which builds it once per scene and slots, it is
 * built again only when one of the fields it is made of changes: the solver keeps its answers per input,
 * so a state that differs only in the step in focus finds them instead of solving the task again.
 */
function inputOf(state: AppState): ReturnType<typeof buildSolveInput> {
  if (lastInput && INPUT_FIELDS.every((field) => lastInput!.state[field] === state[field])) return lastInput.input;
  const input = buildSolveInput(state);
  lastInput = { state, input };
  return input;
}

/** The explanation of this state under its own method, as the workspace computes it. */
function outcomeOf(state: AppState): SolveOutcome | null {
  return state.solved
    ? solve(state.taskKind, { ...inputOf(state), method: state.solutionMethod, route: state.solutionRoute, scale: state.scale })
    : null;
}

export function solutionOf(state: AppState): Solution {
  const outcome = solve(state.taskKind, {
    ...inputOf(state),
    method: state.solutionMethod,
    route: state.solutionRoute,
    scale: state.scale,
  });
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution;
}

export async function renderCard(state: AppState, options: RenderOptions = {}): Promise<Rendered> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  cleanup();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const dispatched: Action[] = [];
  const figure = computeFigure(state.scene, resolveScene(state.scene));
  const input = inputOf(state);
  const outcome = options.outcome ? options.outcome(outcomeOf(state)) : outcomeOf(state);
  const calls = options.calls ?? [];
  await act(async () => {
    root!.render(
      <WalkthroughCard
        state={{ ...state, walkthrough: state.walkthrough ?? 'card' }}
        outcome={outcome}
        solution={outcome?.ok ? outcome.solution : null}
        methodOptions={getMethodOptions(state.taskKind, input)}
        ready={taskIsReady(state)}
        faces={figure.faces}
        sceneHoverPointId={null}
        changes={options.changes ?? null}
        fullscreen={{ available: options.fullscreenAvailable ?? true, active: false, toggle: () => calls.push('fullscreen') }}
        onStatementReferenceFocus={() => undefined}
        onLookAlong={options.onLookAlong}
        onFlatten={options.onFlatten}
        onMethod={(method) => dispatched.push({ type: 'set-solution-method', method })}
        onRoute={(route) => dispatched.push({ type: 'set-solution-route', route })}
        onCollapse={() => calls.push('collapse')}
        onExit={() => calls.push('exit')}
        onReturnToStart={() => calls.push('return')}
        dispatch={(action) => dispatched.push(action)}
      />,
    );
  });
  return { host: container, dispatched };
}
