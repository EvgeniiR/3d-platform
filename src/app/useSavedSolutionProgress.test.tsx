// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { v3int } from '../math/vec3';
import { argumentProgressTask } from './solutionProgress.argument.testSupport';
import { argumentSelectionKey } from '../solve/argumentSelection/codec';
import { executeSolverCommand } from './solverExecution';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import type { SolverArgumentResult, SolverResponse } from './solverProtocol';
import type { Solution, SolveProofDiagnostics } from '../solve/types';
import { parseDocument } from './persist';
import { idleExploration } from './explorationService';
import type { SupportedExplorationLanguage } from './explorationProtocol';
import { progressTask } from './solutionProgress.testSupport';
import { nativeIntent, nativeMatchingView, nativeProgress, nativeProgressState } from './solutionProgress.native.testSupport';
import type { SchoolProofExplorationView } from './explorationProtocol';
import { areaGoal, handle, schoolIntent, schoolView } from './explorationSchoolProof.testSupport';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  solutionSourceFingerprint,
  solutionSourceScene,
  SOLUTION_PROGRESS_LIMITS,
} from './solutionProgress';
import { reducer, toDocumentState, type Action, type AppState } from './store';
import { hasNativeExplorationIntent, useSavedSolutionProgress, type SelectedSolution } from './useSavedSolutionProgress';
import { useSolutionExploration } from './useSolutionExploration';

vi.mock('./useSolutionExploration', () => ({
  useSolutionExploration: vi.fn(() => ({
    ...idleExploration<SupportedExplorationLanguage>(),
    checking: false,
    focus: vi.fn(),
    choose: vi.fn(),
    backtrack: vi.fn(),
    complete: vi.fn(),
    forced: vi.fn(),
    stepBack: vi.fn(),
    stopSearch: vi.fn(),
    resumeSearch: vi.fn(),
    resumePrefix: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  })),
}));

let root: Root;
let host: HTMLDivElement;
let state: AppState;
let published: Solution | null;
let selected: SelectedSolution | null;
let opened: boolean;
let ordinaryError: string | null;
let diagnostics: SolveProofDiagnostics | undefined;
let argumentResult: SolverArgumentResult | undefined;
let requestKey: string;
let requestAvailable: boolean;
const recheckArgument = vi.fn();
let controller: ReturnType<typeof useSavedSolutionProgress>;
const resetExploration = vi.fn();
const enterSurface = vi.fn();
const retryOrdinary = vi.fn();
const commands: Action[] = [];
const exploration = {
  ...idleExploration<SupportedExplorationLanguage>(),
  checking: false,
  focus: vi.fn(),
  choose: vi.fn(),
  backtrack: vi.fn(),
  complete: vi.fn(),
  forced: vi.fn(),
  stepBack: vi.fn(),
  stopSearch: vi.fn(),
  resumeSearch: vi.fn(),
  resumePrefix: vi.fn(),
  cancel: vi.fn(),
  retry: vi.fn(),
  reset: resetExploration,
};
function proof(id = 'first'): Solution {
  const cues = [{ kind: 'point' as const, at: v3int(0, 0, 0), color: 'result' as const }];
  return {
    question: 'A teacher-authored problem',
    answerTex: '1',
    steps: [{ id, title: 'A stage', lines: ['1=1'], note: 'An explanation', cues }],
    cues,
    warnings: [],
  };
}
function Harness() {
  const [, update] = useState(0);
  controller = useSavedSolutionProgress({
    state,
    epoch: 0,
    hydrated: true,
    source: solutionSourceScene(state, state.solutionProgress?.source),
    request: requestAvailable
      ? { key: requestKey, kind: state.taskKind, locale: 'ru', input: { slots: {}, faces: [], method: 'synthetic' } }
      : null,
    solution: published,
    diagnostics,
    argumentResult,
    onRecheckArgument: recheckArgument,
    ordinaryError,
    onRetryOrdinary: retryOrdinary,
    exploration: { ...exploration },
    explorationOpen: opened,
    selected,
    onSelected: (next) => {
      selected = next;
      update((count) => count + 1);
    },
    onOpenExploration: () => {
      opened = true;
      update((count) => count + 1);
    },
    onEnterSurface: enterSurface,
    dispatch: (command) => {
      commands.push(command);
      const next = reducer(state, command);
      if (next !== state) {
        state = next;
        update((count) => count + 1);
      }
    },
  });
  return null;
}
const render = () => act(async () => root.render(<Harness />));
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  commands.length = 0;
  resetExploration.mockClear();
  enterSurface.mockClear();
  retryOrdinary.mockClear();
  Object.assign(exploration, idleExploration<SupportedExplorationLanguage>(), { checking: false });
  vi.mocked(useSolutionExploration).mockClear();
  state = progressTask();
  const saved = { ...state, solved: true, revealed: 1, hideAnswer: false, activeStepId: 'first', walkthrough: 'card' as const };
  state.solutionProgress = {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'walkthrough',
    walkthrough: captureWalkthroughProgress(saved, proof()),
  };
  published = null;
  selected = null;
  opened = false;
  ordinaryError = null;
  diagnostics = undefined;
  argumentResult = undefined;
  requestKey = 'current';
  requestAvailable = true;
  recheckArgument.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('keeps saved disclosure untouched until the fresh matching publication and then restores it once', async () => {
  const saved = structuredClone(state.solutionProgress);
  await render();
  expect(controller.restoring).toBe(true);
  expect(state.solutionProgress).toEqual(saved);
  expect(state).toMatchObject({ solved: false, hideAnswer: true, revealed: 0, walkthrough: null });
  expect(enterSurface).not.toHaveBeenCalled();
  published = proof();
  await render();
  expect(controller.restoring).toBe(false);
  expect(state).toMatchObject({ solved: true, hideAnswer: false, revealed: 1, activeStepId: 'first', walkthrough: 'card' });
  expect(enterSurface).toHaveBeenCalledOnce();
  expect(commands.filter((command) => command.type === 'restore-walkthrough-progress')).toHaveLength(1);
  await render();
  expect(commands.filter((command) => command.type === 'restore-walkthrough-progress')).toHaveLength(1);
});

it('removes an ordinary-only stale argument rather than serializing rejected progress again', async () => {
  await render();
  published = proof('different-stage');
  await render();
  expect(controller.notice).not.toBeNull();
  expect(controller.restoring).toBe(false);
  expect(state.solutionProgress).toBeNull();
  expect(state).toMatchObject({ solved: false, hideAnswer: true, revealed: 0, walkthrough: null });
  const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
  expect(parsed.ok).toBe(true);
  if (parsed.ok) expect(parsed.document.solutionProgress).toBeUndefined();
});

it('keeps native selected intent behind recovery instead of replaying it as a school proof or adopting an ordinary answer', async () => {
  state = nativeProgressState();
  const saved = { ...state, solved: true, revealed: 1, hideAnswer: false, activeStepId: 'first', walkthrough: 'card' as const };
  state.solutionProgress = {
    ...nativeProgress(state),
    exploration: undefined,
    surface: 'walkthrough',
    walkthrough: captureWalkthroughProgress(saved, proof(), { kind: 'exploration', exploration: nativeIntent() }),
  };
  const intent = structuredClone(state.solutionProgress);
  published = proof(); // Even a structurally matching ordinary result cannot reproduce a native selection.
  await render();
  expect(controller.restoring).toBe(true);
  expect(controller.notice).toBeNull();
  expect(state.solutionProgress).toEqual(intent);
  expect(state).toMatchObject({ solved: false, revealed: 0, hideAnswer: true, walkthrough: null });
  expect(selected).toBeNull();
  expect(vi.mocked(useSolutionExploration).mock.calls.every(([request]) => request === null)).toBe(true);
  expect(commands.some((command) => command.type === 'restore-walkthrough-progress')).toBe(false);
});

it.each(['prefix-only', 'ordinary-walkthrough'] as const)(
  'keeps a native %s behind recovery without consuming either saved history',
  async (surface) => {
    state = nativeProgressState();
    const saved = { ...state, solved: true, revealed: 1, hideAnswer: false, activeStepId: 'first', walkthrough: 'card' as const };
    state.solutionProgress = {
      ...nativeProgress(state),
      ...(surface === 'ordinary-walkthrough' ? { surface: 'walkthrough', walkthrough: captureWalkthroughProgress(saved, proof()) } : {}),
    };
    const intent = structuredClone(state.solutionProgress);
    published = proof();
    await render();
    await render();
    expect(hasNativeExplorationIntent(state.solutionProgress)).toBe(true);
    expect(controller.restoring).toBe(true);
    expect(controller.notice).toBeNull();
    expect(state.solutionProgress).toEqual(intent);
    expect(state).toMatchObject({ solved: false, revealed: 0, hideAnswer: true, walkthrough: null });
    expect(selected).toBeNull();
    expect(vi.mocked(useSolutionExploration).mock.calls.every(([request]) => request === null)).toBe(true);
    expect(commands.some((command) => command.type === 'restore-walkthrough-progress' || command.type === 'set-solution-progress')).toBe(
      false,
    );
  },
);

it('adopts a freshly selected native argument only after the independent active prefix is restored atomically', async () => {
  state = nativeProgressState();
  const disclosure = { ...state, solved: true, revealed: 1, hideAnswer: false, activeStepId: 'first', walkthrough: 'card' as const };
  const active = nativeIntent('fan'),
    chosen = nativeIntent('rectangle');
  state.solutionProgress = {
    ...nativeProgress(state),
    exploration: active,
    surface: 'walkthrough',
    walkthrough: captureWalkthroughProgress(disclosure, proof(), { kind: 'exploration', exploration: chosen }),
  };
  const initial = nativeMatchingView();
  const view = { ...initial, history: initial.history.map((event) => ({ ...event, action: active.history[0].action })) };
  Object.assign(exploration, { key: 'current', status: 'supported', restoring: true, view });
  published = proof();
  await render();
  expect(state).toMatchObject({ solved: false, revealed: 0, hideAnswer: true });
  expect(selected).toBeNull();
  Object.assign(exploration, {
    restoring: false,
    restoredSelection: { binding: view.binding, state: view.state, solution: proof(), evidence: {}, automatic: [] },
  });
  await render();
  expect(controller.restoring).toBe(false);
  expect(state).toMatchObject({ solved: true, revealed: 1, hideAnswer: false });
  expect(selected?.intent).toEqual(chosen);
  expect(state.solutionProgress?.exploration).toEqual(active);
  expect(state.solutionProgress?.walkthrough?.selection).toEqual({ kind: 'exploration', exploration: chosen });
  expect(vi.mocked(useSolutionExploration).mock.calls.every(([request]) => request === null)).toBe(true);
});

it.each(['identical', 'different'] as const)('uses one fresh school recovery for %s selected and active histories', async (mode) => {
  const chosen = schoolIntent();
  delete chosen.activeGoal;
  const active = mode === 'identical' ? structuredClone(chosen) : schoolIntent(1);
  const original = schoolView({ status: mode === 'identical' ? 'complete' : 'ready', choices: [] });
  const view = {
    ...original,
    activeGoal: active.activeGoal ? original.activeGoal : undefined,
    history: active.history.map((event, index) => ({ ...event, state: handle('state', `restored-${index}`) })),
  } as SchoolProofExplorationView;
  const disclosure = { ...state, solved: true, revealed: 1, hideAnswer: true, activeStepId: 'first', walkthrough: 'card' as const };
  state.solutionProgress = {
    ...state.solutionProgress!,
    exploration: active,
    surface: 'walkthrough',
    walkthrough: captureWalkthroughProgress(disclosure, proof(), { kind: 'exploration', exploration: chosen }),
  };
  const saved = structuredClone(state.solutionProgress);
  Object.assign(exploration, { key: 'current', status: 'supported', restoring: true, view });
  published = proof();
  await render();
  expect(controller.restoring).toBe(true);
  expect(selected).toBeNull();
  expect(state.solved).toBe(false);
  Object.assign(exploration, { restoring: false });
  await render();
  expect(controller.restoring).toBe(true); // An active prefix alone cannot authorize the selected lesson.
  expect(selected).toBeNull();
  const receipt = { binding: view.binding, state: handle('state', 'independent-selected'), solution: proof(), evidence: {}, automatic: [] };
  Object.assign(exploration, { restoredSelection: receipt, key: 'earlier-source' });
  await render();
  expect(controller.restoring).toBe(true);
  expect(selected).toBeNull();
  Object.assign(exploration, { key: 'current' });
  await render();
  expect(controller.restoring).toBe(false);
  expect(selected?.solution).toBe(receipt.solution);
  expect(selected?.intent).toEqual(chosen);
  expect(state).toMatchObject({ solved: true, revealed: 1, hideAnswer: true });
  expect(state.solutionProgress?.exploration).toEqual(saved.exploration);
  expect(exploration.view).toBe(view);
  expect(vi.mocked(useSolutionExploration)).not.toHaveBeenCalled();
});

it('keeps an ordinary proof and native prefix pending through a proof failure, then restores both after fresh checks', async () => {
  state = nativeProgressState();
  const disclosure = { ...state, solved: true, revealed: 1, hideAnswer: false, activeStepId: 'first', walkthrough: 'card' as const };
  state.solutionProgress = { ...nativeProgress(state), walkthrough: captureWalkthroughProgress(disclosure, proof()) };
  const saved = structuredClone(state.solutionProgress);
  ordinaryError = 'A stopped ordinary worker';
  await render();
  expect(opened).toBe(true);
  expect(controller.restoring).toBe(true);
  expect(controller.notice).toContain('восстановить ход решения');
  expect(state.solutionProgress).toEqual(saved);
  await act(async () => controller.retry());
  expect(retryOrdinary).toHaveBeenCalledOnce();
  ordinaryError = null;
  published = proof();
  await render();
  expect(state.solved).toBe(false);
  expect(controller.restoring).toBe(true);
  Object.assign(exploration, { key: 'current', status: 'supported', view: nativeMatchingView() });
  await render();
  expect(controller.restoring).toBe(false);
  expect(state).toMatchObject({ solved: true, revealed: 1, hideAnswer: false, walkthrough: null });
  expect(state.solutionProgress?.exploration).toEqual(saved?.exploration);
  expect(state.solutionProgress?.walkthrough?.selection.kind).toBe('ordinary');
});

it('waits for a fresh school-proof prefix before adopting a matching ordinary walkthrough while Explorer stays open', async () => {
  const quantity = areaGoal;
  const initial = nativeMatchingView(),
    goal = initial.openGoals[0].ref;
  const view = {
    ...initial,
    binding: { ...initial.binding, profile: 'checked-school-proof-v1' },
    capabilities: { ...initial.capabilities, actions: 'school-proof-steps-v1' },
    openGoals: [{ ref: goal, quantity, status: 'choose-method' }],
    activeGoal: goal,
    history: [],
    choices: [],
  } as unknown as SchoolProofExplorationView;
  state.solutionProgress = {
    ...state.solutionProgress!,
    surface: 'exploration',
    exploration: {
      version: 'guided-solution-exploration-v1',
      profile: 'checked-school-proof-v1',
      actions: 'school-proof-steps-v1',
      method: 'synthetic',
      history: [],
      activeGoal: quantity,
    },
  };
  published = proof();
  await render();
  expect(opened).toBe(true);
  expect(state).toMatchObject({ solved: false, revealed: 0, hideAnswer: true });
  expect(controller.restoring).toBe(true);
  Object.assign(exploration, { key: 'current', status: 'supported', view });
  await render();
  expect(controller.restoring).toBe(false);
  expect(state).toMatchObject({ solved: true, revealed: 1, hideAnswer: false, walkthrough: null });
});

it('explicitly discards the live exploration recovery as well as the stored intent', async () => {
  await render();
  await act(async () => controller.discard());
  expect(resetExploration).toHaveBeenCalledOnce();
  expect(state.solutionProgress).toBeNull();
  expect(controller.restoring).toBe(false);
  published = proof();
  await render();
  expect(commands.filter((command) => command.type === 'restore-walkthrough-progress')).toHaveLength(0);
  expect(state.hideAnswer).toBe(true);
});

it.each(['drag', 'construction'] as const)('waits for a live %s before adopting a background publication', async (interaction) => {
  await render();
  state =
    interaction === 'drag'
      ? reducer(state, { type: 'drag-start', id: 'P' })
      : reducer(reducer(state, { type: 'set-mode', mode: 'draw' }), { type: 'pick-point', id: 'A' });
  const pending = state.pendingSegmentStart;
  published = proof();
  await render();
  expect(controller.restoring).toBe(true);
  expect(state.solved).toBe(false);
  expect(state.pendingSegmentStart).toBe(pending);
  expect(commands.filter((command) => command.type === 'restore-walkthrough-progress')).toHaveLength(0);
  state = reducer(state, interaction === 'drag' ? { type: 'drag-cancel' } : { type: 'cancel-segment' });
  await render();
  expect(controller.restoring).toBe(false);
  expect(state).toMatchObject({ solved: true, revealed: 1, hideAnswer: false });
  expect(commands.filter((command) => command.type === 'restore-walkthrough-progress')).toHaveLength(1);
});

it('refuses a real oversized capture visibly without failed setter loops, then clears the notice after a valid capture', async () => {
  state = { ...state, solutionProgress: null, solved: true, walkthrough: 'card' };
  published = proof('x'.repeat(SOLUTION_PROGRESS_LIMITS.bytes));
  await render();
  expect(controller.captureNotice).toContain('слишком велик');
  expect(state.solutionProgress).toBeNull();
  expect(commands.filter((command) => command.type === 'set-solution-progress')).toHaveLength(0);
  await render();
  expect(commands.filter((command) => command.type === 'set-solution-progress')).toHaveLength(0);
  published = proof('small');
  await render();
  expect(controller.captureNotice).toBeNull();
  expect(state.solutionProgress?.walkthrough?.stepIds).toEqual(['small']);
});

it('resets disclosure when discarding a currently shown selected argument before ordinary authority resumes', async () => {
  state = { ...state, solutionProgress: null, solved: true, walkthrough: 'card', revealed: 1, activeStepId: 'first', hideAnswer: false };
  published = proof();
  selected = {
    kind: 'exploration',
    key: 'current',
    solution: published,
    evidence: {} as never,
    intent: {
      version: 'guided-solution-exploration-v1',
      profile: 'checked-school-proof-v1',
      actions: 'school-proof-steps-v1',
      method: 'synthetic',
      history: [],
    },
  };
  await render();
  await act(async () => controller.discard());
  expect(selected).toBeNull();
  expect(state).toMatchObject({ revealed: 0, activeStepId: null, hideAnswer: true });
  expect(state.solutionProgress?.walkthrough?.selection.kind).not.toBe('exploration');
});

function publishArgument(check: 'restore' | 'recheck' = 'restore') {
  const saved = state.solutionProgress!.walkthrough!.selection;
  if (saved.kind !== 'argument') throw Error('Missing selected argument');
  const responses: SolverResponse[] = [];
  executeSolverCommand(
    {
      id: 1,
      request: {
        key: requestKey,
        kind: state.taskKind,
        locale: 'ru',
        input: { ...assembleSolveInput(state), method: state.solutionMethod, scale: state.scale },
        selection: { ...saved, check },
      },
    },
    (response) => responses.push(response),
  );
  const first = responses[0];
  if (first.type === 'argument-refused') {
    published = null;
    diagnostics = undefined;
    argumentResult = first.argument;
  } else if (first.type === 'selected' && first.outcome.ok) {
    published = first.outcome.solution;
    diagnostics = first.outcome.diagnostics;
    argumentResult = first.argument;
  } else throw Error('Unexpected argument response');
}

it('restores a real selected argument after fresh ordinary publication and retains it when printed stages change', async () => {
  state = argumentProgressTask().state;
  const saved = structuredClone(state.solutionProgress);
  await render();
  expect(controller.restoring).toBe(true);
  expect(state.solved).toBe(false);
  publishArgument();
  await render();
  expect(controller.restoring).toBe(false);
  expect(selected?.kind).toBe('argument');
  expect(state).toMatchObject({ solved: true, revealed: 1, hideAnswer: false });
  expect(state.solutionProgress?.walkthrough?.selection).toEqual(saved?.walkthrough?.selection);
  // A locale/name/source key change needs a fresh publication, even in the same document epoch.
  requestKey = 'current:renamed';
  state = reducer(state, { type: 'rename-point', id: 'A', name: 'X' });
  published = null;
  diagnostics = undefined;
  argumentResult = undefined;
  await render();
  expect(controller.restoring).toBe(true);
  expect(state.solutionProgress?.walkthrough?.selection).toEqual(saved?.walkthrough?.selection);
  publishArgument();
  await render();
  expect(controller.restoring).toBe(false);
  expect(selected).toMatchObject({ kind: 'argument', key: requestKey });
  expect(selected?.solution.question).toContain('X');
  expect(state.solutionProgress?.basis).toBe(solutionSourceFingerprint(state, solutionSourceScene(state, state.solutionProgress?.source)));
  // A changed final stage fingerprint retains the same intent and restarts hidden disclosure.
  requestKey = 'current:new-stages';
  state = {
    ...state,
    solutionProgress: {
      ...state.solutionProgress!,
      walkthrough: { ...state.solutionProgress!.walkthrough!, proof: 'sp1:00000000000000000000000000000000' },
    },
  };
  published = null;
  argumentResult = undefined;
  await render();
  publishArgument();
  await render();
  expect(state).toMatchObject({ solved: true, revealed: 0, hideAnswer: true, stepPlaneId: null });
  expect(state.solutionProgress?.walkthrough?.selection).toEqual(saved?.walkthrough?.selection);
  expect(controller.notice).toContain('изменился');
});

it('keeps a real selected argument locked after a source edit and offers explicit recheck without losing intent', async () => {
  state = argumentProgressTask().state;
  const original = structuredClone(state.solutionProgress);
  state = reducer(state, { type: 'set-template-param', key: 'a', value: '8' });
  await render();
  publishArgument();
  await render();
  expect(controller.restoring).toBe(true);
  expect(controller.notice).toContain('Условие изменилось');
  expect(state.solutionProgress).toEqual(original);
  expect(selected).toBeNull();
  await act(async () => controller.retry());
  expect(recheckArgument).toHaveBeenCalledOnce();
  requestKey = 'explicit-recheck';
  await render();
  publishArgument('recheck');
  await render();
  expect(controller.restoring).toBe(false);
  expect(state).toMatchObject({ solved: true, hideAnswer: true, revealed: 0 });
  const chosen = state.solutionProgress!.walkthrough!.selection;
  if (chosen.kind !== 'argument') throw Error('Selected intent lost');
  const old = original!.walkthrough!.selection;
  if (old.kind !== 'argument') throw Error('Missing original argument');
  expect(argumentSelectionKey(chosen.argument)).not.toBe(argumentSelectionKey(old.argument));
});

it('keeps selected argument and native prefix behind the existing atomic barrier, then Automatic leaves the prefix intact', async () => {
  state = argumentProgressTask().state;
  const active = { ...nativeIntent(), history: [] };
  state = { ...state, solutionProgress: { ...state.solutionProgress!, exploration: active } };
  const saved = structuredClone(state.solutionProgress);
  await render();
  publishArgument();
  await render();
  expect(state.solved).toBe(false);
  expect(selected).toBeNull();
  expect(state.solutionProgress).toEqual(saved);
  const view = { ...nativeMatchingView(), history: [] };
  Object.assign(exploration, { key: requestKey, status: 'supported', restoring: true, view });
  await render();
  expect(state.solved).toBe(false);
  Object.assign(exploration, { restoring: false });
  await render();
  expect(controller.restoring).toBe(false);
  expect(selected?.kind).toBe('argument');
  expect(state).toMatchObject({ solved: true, revealed: 1, hideAnswer: false });
  expect(state.solutionProgress?.exploration).toEqual(active);
  await act(async () => controller.automatic());
  expect(resetExploration).not.toHaveBeenCalled();
  expect(state.solutionProgress?.exploration).toEqual(active);
  expect(state.solutionProgress?.walkthrough).toBeUndefined();
  expect(state).toMatchObject({ solved: false, revealed: 0, hideAnswer: true });
});

it('retains a selected argument with an incomplete-data notice until its exact request can be restored', async () => {
  const fixture = argumentProgressTask();
  state = reducer(fixture.state, { type: 'restart-slot', key: 'plane' });
  const saved = structuredClone(state.solutionProgress);
  requestAvailable = false;
  await render();
  expect(controller.restoring).toBe(true);
  expect(controller.notice).toBe('Данные задачи заполнены не полностью.');
  expect(controller.retryable).toBe(false);
  expect(state.solutionProgress).toEqual(saved);
  expect(state.solved).toBe(false);
  expect(selected).toBeNull();
  await act(async () => controller.retry());
  expect(recheckArgument).not.toHaveBeenCalled();
  state = { ...state, slots: fixture.state.slots };
  requestAvailable = true;
  requestKey = 'refilled-current-input';
  await render();
  publishArgument();
  await render();
  expect(controller.restoring).toBe(false);
  expect(controller.notice).toBeNull();
  expect(state).toMatchObject({ solved: true, revealed: 1, hideAnswer: false });
  expect(state.solutionProgress?.walkthrough?.selection).toEqual(saved?.walkthrough?.selection);
});
