import { templateScene } from '../test/scenes';
import { EXPLORATION_LIMITS } from '../solve/exploration/types';
import type { ExplorationChoice, ExplorationGoal, ExplorationState, ExplorationView, ExplorationWorld } from '../solve/exploration/types';
import type {
  NativeSectionAction,
  NativeSectionExplorationLanguage,
  NativeSectionGoal,
} from '../solve/sections/nativeSectionExplorationVocabulary';
import { captureSolutionSource, solutionSourceFingerprint } from './solutionProgress';
import type { StoredNativeExplorationProgress, StoredSolutionProgress } from './solutionProgressTypes';
import { createInitialState, type AppState } from './store';
import { emptySlots } from './store/slots';

export const nativeRoot: Extract<NativeSectionGoal, { kind: 'section-area' }> = {
  kind: 'section-area',
  plane: ['A', 'A1', 'C'],
  cycle: ['A', 'A1', 'C1', 'C'],
};
export function nativeAreaAction(method: 'rectangle' | 'fan' | 'partition' = 'rectangle'): NativeSectionAction {
  return {
    kind: 'section-area-method',
    method,
    target: nativeRoot,
    requires: [
      { kind: 'segment-length', segment: ['A', 'C'] },
      { kind: 'segment-length', segment: ['A', 'A1'] },
    ],
    witnesses: [
      { kind: 'plane', plane: ['A', 'C', 'A1'] },
      { kind: 'polygon', cycle: ['A', 'C', 'C1', 'A1'] },
      {
        kind: 'fan',
        cycle: ['A', 'C', 'C1', 'A1'],
        triangles: [
          ['A', 'C', 'C1'],
          ['A', 'C1', 'A1'],
        ],
      },
    ],
  };
}
export function nativeIntent(method: 'rectangle' | 'fan' | 'partition' = 'rectangle'): StoredNativeExplorationProgress {
  return {
    version: 'guided-solution-exploration-v1',
    profile: 'native-section-area-exploration-v1',
    actions: 'native-section-school-actions-v1',
    method: 'synthetic',
    history: [{ kind: 'choose-method', target: nativeRoot, action: nativeAreaAction(method), automatic: false }],
    activeGoal: nativeRoot,
  };
}
export function nativeProgressState(): AppState {
  return {
    ...createInitialState(),
    scene: { ...templateScene('box', { a: '3', b: '4', c: '5' }), title: 'Prepared native problem' },
    templateId: 'box',
    templateParams: { a: '3', b: '4', c: '5' },
    taskKind: 'section',
    slots: { ...emptySlots('section'), plane: ['A', 'C', 'A1'] },
    solutionMethod: 'synthetic',
    statement: { mode: 'plain', text: 'A teacher-authored native problem', edited: true },
  };
}
export function nativeProgress(state = nativeProgressState()): StoredSolutionProgress {
  return {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'exploration',
    exploration: nativeIntent(),
  };
}

/** Shape-only matching fixture: these handles do not admit a native source or authorize a proof. */
export function nativeMatchingView(): ExplorationView<NativeSectionExplorationLanguage> {
  const goal = { kind: 'goal', id: 'unit-goal' } as ExplorationGoal;
  const state = { kind: 'state', id: 'unit-state' } as ExplorationState;
  return {
    binding: {
      version: 'guided-solution-exploration-v1',
      session: 'transient-unit-session',
      epoch: 1,
      profile: 'native-section-area-exploration-v1',
      method: 'synthetic',
      locale: 'ru',
    },
    revision: 0,
    state,
    status: 'ready',
    world: { kind: 'world', id: 'unit-world' } as ExplorationWorld,
    capabilities: {
      coverage: 'retained-verified-continuations',
      optimality: 'not-claimed',
      actions: 'native-section-school-actions-v1',
      supportedMethods: ['synthetic'],
      construction: 'unsupported',
      arbitraryTheorem: 'unsupported',
      generativeContinuation: 'unsupported',
      persistence: 'unsupported',
    },
    points: [],
    givens: [],
    proven: [],
    openGoals: [{ ref: goal, quantity: nativeRoot, status: 'choose-method', presentation: { title: 'Transient root title' } }],
    activeGoal: goal,
    history: [
      {
        kind: 'choose-method',
        state,
        target: nativeRoot,
        action: nativeAreaAction(),
        automatic: false,
        presentation: { title: 'Transient theorem' },
        targetPresentation: { title: 'Transient target' },
      },
    ],
    choices: [
      {
        ref: { kind: 'choice', id: 'unit-choice' } as ExplorationChoice,
        targetGoal: goal,
        kind: 'choose-method',
        action: nativeAreaAction(),
        produces: [nativeRoot],
        requires: [],
        way: 'unit-way',
        requiresKnown: [],
        presentation: { title: 'Transient title', operation: 'establish' },
      },
    ],
    continuation: { status: 'verified', witnesses: 1, stops: [] },
    accounting: {
      jobs: 1,
      states: 1,
      operations: 1,
      limits: EXPLORATION_LIMITS,
    },
  };
}
