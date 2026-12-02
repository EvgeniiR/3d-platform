import { solve } from '../solve/solvers';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { createInitialState, type AppState } from './store';
import { captureSolutionSource, captureWalkthroughProgress, solutionSourceFingerprint } from './solutionProgress';
import type { StoredSolutionProgress } from './solutionProgress';

export function progressTask(edge = '6'): AppState {
  const scene = templateScene('tetrahedron', { a: edge });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C', t: '2/3' } },
  );
  return {
    ...createInitialState(),
    scene,
    taskKind: 'triangle-area',
    solutionMethod: 'synthetic',
    templateId: 'tetrahedron',
    templateParams: { a: edge },
    slots: { tri: ['A', 'P', 'Q'] },
    statement: { mode: 'plain', text: 'A teacher-authored problem', edited: true },
  };
}

export function initialProgress(state = progressTask()): StoredSolutionProgress {
  return {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'walkthrough',
    walkthrough: {
      selection: { kind: 'ordinary' },
      proof: 'sp1:00000000000000000000000000000000',
      stepIds: [],
      revealed: 0,
      stage: 'full',
      activeStepId: null,
      stepPlaneId: null,
      hideAnswer: true,
      view: 'card',
    },
  };
}

export function completedProgress(state = progressTask()) {
  const outcome = solve(state.taskKind, { ...assembleSolveInput(state), method: 'synthetic', scale: state.scale });
  if (!outcome.ok) throw Error(outcome.error);
  const shown: AppState = {
    ...state,
    solved: true,
    walkthrough: 'card',
    revealed: Math.min(2, outcome.solution.steps.length),
    activeStepId: outcome.solution.steps[0]?.id ?? null,
    revealedStage: 'full',
    hideAnswer: false,
  };
  const progress: StoredSolutionProgress = {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'walkthrough',
    walkthrough: captureWalkthroughProgress(shown, outcome.solution, { kind: 'ordinary' }, outcome.diagnostics),
  };
  return { state: shown, progress, solution: outcome.solution, diagnostics: outcome.diagnostics };
}
