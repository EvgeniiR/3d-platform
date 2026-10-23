import { captureArgument, createArgumentOperation } from '../solve/argumentSelection';
import type { ArgumentPublication } from '../solve/argumentSelection';
import { solve } from '../solve/solvers';
import { findLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { captureSolutionSource, captureWalkthroughProgress, solutionSourceFingerprint } from './solutionProgress';
import { createInitialState, reducer, type AppState } from './store';

const retained = new Map<string, { state: AppState; publication: ArgumentPublication }>();
/** Real published family arguments; no stored or fabricated proof authority. */
export function argumentProgressTask(id = 'cube-distance-point-plane', method: 'synthetic' | 'volume' = 'synthetic') {
  const key = `${id}:${method}`;
  let fixture = retained.get(key);
  if (!fixture) {
    const state = { ...reducer(createInitialState(), { type: 'load-library-task', task: findLibraryTask(id)! }), solutionMethod: method };
    if (state.taskKind !== 'distance-point-plane' && state.taskKind !== 'solid-volume') throw Error('Unsupported argument fixture');
    const input = { ...assembleSolveInput(state), method, scale: state.scale };
    const captured = captureArgument(state.taskKind, input, solve(state.taskKind, input), createArgumentOperation());
    if (captured.status !== 'ready') throw Error(captured.reason);
    fixture = { state, publication: captured.publication };
    retained.set(key, fixture);
  }
  const state = structuredClone(fixture.state),
    publication = fixture.publication;
  const shown = {
    ...state,
    solved: true,
    walkthrough: 'card' as const,
    revealed: 1,
    activeStepId: publication.solution.steps[0].id,
    hideAnswer: false,
  };
  state.solutionProgress = {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'walkthrough',
    walkthrough: captureWalkthroughProgress(
      shown,
      publication.solution,
      { kind: 'argument', argument: publication.intent },
      publication.diagnostics,
    ),
  };
  return { state, publication };
}
