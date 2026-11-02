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
import { progressTask } from './solutionProgress.testSupport';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  solutionSourceFingerprint,
  solutionSourceScene,
  SOLUTION_PROGRESS_LIMITS,
} from './solutionProgress';
import { reducer, toDocumentState, type Action, type AppState } from './store';
import { useSavedSolutionProgress, type SelectedSolution } from './useSavedSolutionProgress';

let root: Root;
let host: HTMLDivElement;
let state: AppState;
let published: Solution | null;
let selected: SelectedSolution | null;
let ordinaryError: string | null;
let diagnostics: SolveProofDiagnostics | undefined;
let argumentResult: SolverArgumentResult | undefined;
let requestKey: string;
let requestAvailable: boolean;
const recheckArgument = vi.fn();
let controller: ReturnType<typeof useSavedSolutionProgress>;
const enterSurface = vi.fn();
const retryOrdinary = vi.fn();
const commands: Action[] = [];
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
    selected,
    onSelected: (next) => {
      selected = next;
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
  enterSurface.mockClear();
  retryOrdinary.mockClear();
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
