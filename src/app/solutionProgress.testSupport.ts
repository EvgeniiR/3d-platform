import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { createSolutionExploration } from '../solve/exploration';
import type { ExplorationResult, ExplorationView, SchoolProofExplorationLanguage, SolutionExploration } from '../solve/exploration';
import { createInitialState, type AppState } from './store';
import {
  captureExplorationProgress,
  isStoredSchoolProofExplorationProgress,
  captureSolutionSource,
  captureWalkthroughProgress,
  resolveExplorationChoice,
  solutionSourceFingerprint,
} from './solutionProgress';
import type { StoredAnyExplorationProgress, StoredSolutionProgress } from './solutionProgress';
import { stableKey } from '../solve/claim/identity';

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

export function value<T>(result: ExplorationResult<T>): T {
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

export function readyExploration(state = progressTask()): {
  session: SolutionExploration<SchoolProofExplorationLanguage>;
  view: ExplorationView<SchoolProofExplorationLanguage>;
} {
  const admitted = createSolutionExploration({
    kind: state.taskKind,
    input: { ...assembleSolveInput(state), method: 'synthetic', scale: state.scale },
    constraints: { method: 'synthetic' },
  });
  if (admitted.status !== 'ready') throw new Error(admitted.reason);
  return { session: admitted.session, view: value(admitted.session.advance(4)) };
}

export function replayIntent(state: AppState, intent: StoredAnyExplorationProgress) {
  if (!isStoredSchoolProofExplorationProgress(intent))
    throw new Error('The school-proof fixture cannot replay another exploration language');
  let { session, view } = readyExploration(state);
  for (const event of intent.history) {
    const goals = view.openGoals.filter((goal) => stableKey(goal.quantity) === stableKey(event.target));
    if (goals.length !== 1) throw new Error('The saved goal no longer has exactly one current occurrence');
    view = value(session.view(view.state, goals[0].ref));
    const resolved = resolveExplorationChoice(view, event);
    if (resolved.status !== 'ready') throw new Error(resolved.status);
    view = value(session.choose(view.state, resolved.choice.ref));
  }
  return { session, view };
}

export function initialProgress(state = progressTask()): StoredSolutionProgress {
  return {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'exploration',
    exploration: {
      version: 'guided-solution-exploration-v1',
      profile: 'checked-school-proof-v1',
      actions: 'school-proof-steps-v1',
      method: 'synthetic',
      history: [],
    },
  };
}

export function completedProgress(state = progressTask()) {
  const { session, view } = readyExploration(state);
  const choice = view.choices[0];
  const prefix = value(session.choose(view.state, choice.ref));
  const completed = value(session.complete(prefix.state));
  const completionView = value(session.view(completed.state));
  const selected = captureExplorationProgress(completionView);
  const shown: AppState = {
    ...state,
    solved: true,
    walkthrough: 'card',
    revealed: Math.min(2, completed.solution.steps.length),
    activeStepId: completed.solution.steps[0]?.id ?? null,
    revealedStage: 'full',
    hideAnswer: false,
  };
  const progress: StoredSolutionProgress = {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'walkthrough',
    exploration: captureExplorationProgress(prefix),
    walkthrough: captureWalkthroughProgress(shown, completed.solution, { kind: 'exploration', exploration: selected }, completed.evidence),
  };
  session.cancel();
  return { state: shown, progress, solution: completed.solution, diagnostics: completed.evidence };
}
