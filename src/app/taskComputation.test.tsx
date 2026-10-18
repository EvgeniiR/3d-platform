// @vitest-environment happy-dom
import { StrictMode, act, useMemo } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { v3int } from '../math/vec3';
import { appLocale, setAppLocale } from '../i18n/locale';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { suggestAuxName } from '../model/sceneObjects';
import { questionView } from './lessonAdditions';
import type { Action } from './store';
import type { Cue, Solution, SolveOutcome } from '../solve/types';
import { getSolutionMethodSpec } from '../solve/solutionMethodSpecs';
import { LIBRARY } from '../tasks/library';
import { run } from '../test/storeHarness';
import { createInitialState, type AppState } from './store';
import type { SolverRequest, SolverSnapshot } from './solverService';
import { useSolution } from './workspaceView/useSolution';

const services = vi.hoisted(
  () =>
    [] as Array<{
      publish: (snapshot: SolverSnapshot) => void;
      request: ReturnType<typeof vi.fn<(request: SolverRequest, policy?: 'replace' | 'latest') => void>>;
      retry: ReturnType<typeof vi.fn>;
      cancel: ReturnType<typeof vi.fn>;
      dispose: ReturnType<typeof vi.fn>;
    }>,
);
vi.mock('./solverService', () => ({
  createSolverService: () => {
    let snapshot: SolverSnapshot = { status: 'idle', key: null, outcome: null, methods: null, error: null };
    const listeners = new Set<() => void>();
    const service = {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      publish: (next: SolverSnapshot) => {
        snapshot = next;
        listeners.forEach((listener) => listener());
      },
      request: vi.fn<(request: SolverRequest, policy?: 'replace' | 'latest') => void>(),
      retry: vi.fn(),
      cancel: vi.fn(),
      dispose: vi.fn(),
    };
    services.push(service);
    return service;
  },
}));

let root: Root;
let host: HTMLElement;
let state: AppState;
let view: ReturnType<typeof useSolution>;
const dispatch = vi.fn<(action: Action) => void>();
const initialLocale = appLocale();
function Harness() {
  const model = useMemo(() => {
    const resolved = resolveScene(state.scene);
    const geometry = computeFigure(state.scene, resolved);
    return { resolved, geometry, points: toSolvePoints(geometry), bodies: [], polyhedra: [] };
  }, [state.scene]);
  view = useSolution(state, dispatch, model);
  return null;
}
const worker = () => services.at(-1)!;
const request = () => worker().request.mock.calls.at(-1)![0];
async function render(next = state) {
  state = next;
  await act(async () => root.render(<Harness />));
}
function solution(ids = ['start', 'answer'], name = 'H'): Solution {
  const cues: Cue[] = [{ kind: 'point', at: v3int(0, 0, 0), label: name, color: 'result' }];
  return {
    question: 'Fixture question',
    answerTex: '1',
    steps: ids.map((id) => ({ id, title: id, lines: [id], cues })),
    cues,
    warnings: [],
  };
}
async function complete(
  outcome: SolveOutcome = { ok: true, solution: solution() },
  key = request().key,
  methods: SolverSnapshot['methods'] = null,
) {
  await act(async () => worker().publish({ status: 'ready', key, outcome, methods, error: null }));
}
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  services.length = 0;
  dispatch.mockReset();
  state = run(createInitialState(), {
    type: 'load-library-task',
    task: LIBRARY.find((task) => task.title === 'Куб: угол между AB₁ и BC₁')!,
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setAppLocale(initialLocale);
  vi.restoreAllMocks();
});

it('prepares an exact opening intent without waiting for other methods and cancels it across A → B → A', async () => {
  await render();
  const first = request();
  expect(view.computationPending).toBe(true);
  expect(view.selectedMethodUnavailable).toBe(false);
  await act(async () => view.prepareExplanation());
  expect(view.opening).toBe(true);
  await complete();
  expect(view.walkthroughPrepared).toBe(true);
  expect(view.methodsPending).toBe(true);
  expect(view.solution).toBeNull(); // The accepted answer is still hidden before entry.
  const original = state;
  await render({ ...state, solutionMethod: 'coordinate' });
  expect(view.opening).toBe(false);
  await render(original);
  await complete({ ok: true, solution: solution() }, first.key);
  expect(view.walkthroughPrepared).toBe(false);
  await act(async () => view.prepareExplanation());
  expect(view.walkthroughPrepared).toBe(true);
});

it('keys every explanation input while ignoring styling and hides late answers immediately', async () => {
  await render({ ...state, solved: true, walkthrough: 'card', revealed: 1, activeStepId: 'start' });
  await complete();
  expect(view.readSolution?.answerTex).toBe('1');
  expect(view.cues).toHaveLength(1);
  const initial = state;
  const before = request().key;
  await render({
    ...state,
    scene: { ...state.scene, title: 'A teacher title', points: state.scene.points.map((point) => ({ ...point, hidden: true })) },
  });
  expect(worker().request).toHaveBeenCalledTimes(1);
  const variants: AppState[] = [
    { ...initial, solutionMethod: 'coordinate' },
    { ...initial, scale: { kind: 'symbol', symbol: 'a' } },
    {
      ...initial,
      scene: { ...initial.scene, points: initial.scene.points.map((point, index) => (index ? point : { ...point, name: 'X' })) },
    },
    { ...initial, taskKind: 'distance-point-line' },
    { ...initial, solutionRoute: { kind: 'plane', points: ['A', 'B', 'C'] } },
  ];
  for (const variant of variants) {
    await render(variant);
    expect(request().key).not.toBe(before);
    expect(view.solution).toBeNull();
    expect(view.readSolution).toBeNull();
    expect(view.cues).toEqual([]);
    await complete({ ok: true, solution: solution() }, before);
    expect(view.solution).toBeNull();
  }
  setAppLocale(initialLocale === 'ru' ? 'en' : 'ru');
  await render(initial);
  expect(request().key).not.toBe(before);
});

it('defers ordinary drags, queues only the latest exploration frame, and promotes it immediately on release', async () => {
  await render();
  const original = state;
  for (let frame = 1; frame <= 12; frame++) {
    await render({
      ...original,
      dragging: true,
      scene: {
        ...original.scene,
        points: original.scene.points.map((point, index) =>
          index ? point : { ...point, def: { kind: 'coords', x: String(frame), y: '0', z: '0' } },
        ),
      },
    });
    expect(view.solution).toBeNull();
  }
  expect(worker().request).toHaveBeenCalledTimes(1);
  await render({ ...state, dragging: false });
  expect(worker().request).toHaveBeenCalledTimes(2);
  const callbacks = new Map<number, FrameRequestCallback>();
  let index = 0;
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
    callbacks.set(++index, callback);
    return index;
  });
  vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => {
    callbacks.delete(id);
  });
  for (let frame = 1; frame <= 12; frame++)
    await render({ ...original, exploring: true, dragging: true, scale: frame % 2 ? { kind: 'plain' } : { kind: 'symbol', symbol: 'a' } });
  expect(callbacks.size).toBe(1);
  expect(worker().request).toHaveBeenCalledTimes(2);
  await act(async () => [...callbacks.values()][0](0));
  expect(worker().request).toHaveBeenCalledTimes(3);
  expect(request().input.scale).toEqual(state.scale);
  expect(worker().request.mock.calls.at(-1)?.[1]).toBe('latest');
  await render({ ...state, dragging: false });
  expect(worker().request).toHaveBeenCalledTimes(4);
  expect(worker().request.mock.calls.at(-1)?.[1]).toBeUndefined();
  expect(request().input.scale).toEqual(state.scale);
});

it('preserves reveal progress through pending and refusal while infrastructure failure stays retryable', async () => {
  await render({ ...state, solved: true, walkthrough: 'card', exploring: true, revealed: 1, activeStepId: 'start' });
  await complete();
  dispatch.mockClear();
  await render({ ...state, scale: { kind: 'symbol', symbol: 'a' } });
  expect(view.readSolution).toBeNull();
  expect(dispatch.mock.calls.some(([action]) => action.type === 'sync-step-progress')).toBe(false);
  await complete({ ok: false, error: 'Unsupported fixture' }, request().key, []);
  expect(view.outcome).toEqual({ ok: false, error: 'Unsupported fixture' });
  await render({ ...state, scale: { kind: 'plain' } });
  await complete({ ok: true, solution: solution(['scale', 'start', 'answer']) });
  expect(dispatch).toHaveBeenCalledWith({ type: 'sync-step-progress', revealed: 2, activeStepId: 'start', stage: 'full' });
  await act(async () => worker().publish({ status: 'error', key: request().key, outcome: null, methods: null, error: 'Worker failed' }));
  expect(view.outcome).toBeNull();
  expect(view.computationError).toBe('Worker failed');
  expect(view.selectedMethodUnavailable).toBe(false);
  await act(async () => view.retryComputation());
  expect(worker().retry).toHaveBeenCalledOnce();
});

it('waits for verified alternatives before showing a refusal and retries a failed opening', async () => {
  await render();
  await act(async () => view.prepareExplanation());
  await complete({ ok: false, error: 'Unrefined alternative' });
  expect(view.outcome).toBeNull();
  expect(view.computationPending).toBe(true);
  expect(view.opening).toBe(true);
  await act(async () => worker().publish({ status: 'error', key: request().key, outcome: null, methods: null, error: 'Worker failed' }));
  expect(view.walkthroughPrepared).toBe(false);
  await act(async () => view.retryComputation());
  expect(worker().retry).toHaveBeenCalledOnce();
  await complete({ ok: false, error: 'Verified refusal' }, request().key, [
    {
      method: state.solutionMethod,
      label: 'Selected method',
      description: 'Fixture method',
      available: false,
      reason: 'Verified refusal',
    },
  ]);
  expect(view.selectedMethodUnavailable).toBe(true);
  expect(view.opening).toBe(false);
  expect(dispatch).toHaveBeenCalledWith({ type: 'solve' });
});

it('keeps solution names reserved through a scale recompute and an added lesson point', async () => {
  dispatch.mockImplementation((action) => {
    state = run(state, action);
  });
  const label = suggestAuxName(state.scene);
  state = run(state, { type: 'enter-walkthrough', solve: true });
  await render();
  const proof = solution(['start', 'answer'], label);
  await complete({ ok: true, solution: proof });
  expect(state.reservedLabels).toContain(label);
  await render(run(state, { type: 'set-scale', scale: { kind: 'symbol', symbol: 'a' } }));
  expect(view.solution).toBeNull();
  expect(state.reservedLabels).toContain(label);
  const checkpointIds = new Set(state.scene.points.map((point) => point.id));
  await render(run(state, { type: 'add-derived-point', def: { kind: 'coords', x: '1/7', y: '2/7', z: '3/7' } }));
  const added = state.scene.points.find((point) => !checkpointIds.has(point.id))!;
  expect(added.name).not.toBe(label);
  expect(questionView(state).points.some((point) => point.id === added.id)).toBe(false);
  expect(worker().request).toHaveBeenCalledTimes(2);
  await complete({ ok: true, solution: proof });
  expect(view.solutionNameConflict).toBeNull();
  expect(view.solution).toBe(proof);
  expect(state.scene.points.find((point) => point.id === added.id)?.name).toBe(added.name);
});

it('withholds a new method with conflicting lesson names and recovers locally after an explicit rename', async () => {
  dispatch.mockImplementation((action) => {
    state = run(state, action);
  });
  state = run(state, { type: 'enter-walkthrough', solve: true });
  await render();
  await complete();
  const checkpointIds = new Set(state.scene.points.map((point) => point.id));
  await render(run(state, { type: 'add-derived-point', name: 'P1', def: { kind: 'coords', x: '1/7', y: '2/7', z: '3/7' } }));
  const added = state.scene.points.find((point) => !checkpointIds.has(point.id))!;
  await render(run(state, { type: 'set-solution-method', method: state.solutionMethod === 'coordinate' ? 'synthetic' : 'coordinate' }));
  const proof = solution(['start', 'answer'], 'P₁');
  await complete({ ok: true, solution: proof });
  expect(view.solutionNameConflict).toEqual({ id: added.id, name: 'P1' });
  expect(view.solution).toBeNull();
  expect(view.readSolution).toBeNull();
  expect(view.cues).toEqual([]);
  expect(view.outcome?.ok).toBe(true);
  expect(view.computationError).toBeNull();
  expect(state.reservedLabels).toEqual(expect.arrayContaining(['H', 'P1']));
  expect(state.scene.points.find((point) => point.id === added.id)?.name).toBe('P1');
  const calls = worker().request.mock.calls.length;
  await render(run(state, { type: 'rename-point', id: added.id, name: 'Q1' }));
  expect(view.solutionNameConflict).toBeNull();
  expect(view.solution).toBe(proof);
  expect(worker().request).toHaveBeenCalledTimes(calls);
  expect(state.scene.points.find((point) => point.id === added.id)?.name).toBe('Q1');
  await render(run(state, { type: 'reveal-next', stepIds: ['start', 'answer'] }));
  await render(run(state, { type: 'rename-point', id: added.id, name: 'P1' }));
  expect(view.solution).toBeNull();
  expect(view.cues).toEqual([]);
  expect(state.revealed).toBe(1);
  await render(run(state, { type: 'rename-point', id: added.id, name: 'Q1' }));
  expect(state.revealed).toBe(1);
  expect(view.cues).toHaveLength(1);
  expect(worker().request).toHaveBeenCalledTimes(calls);
});

it('recreates the service after a Strict Mode cleanup and disposes both owners', async () => {
  await act(async () =>
    root.render(
      <StrictMode>
        <Harness />
      </StrictMode>,
    ),
  );
  expect(services).toHaveLength(2);
  expect(services[0].dispose).toHaveBeenCalledOnce();
  expect(worker().request).toHaveBeenCalledOnce();
});

it.each(['school', 'traces-coordinate'] as const)(
  'keeps the trace continuation from the chosen route through selected and discovery messages: %s',
  async (argument) => {
    await render({
      ...state,
      taskKind: 'section',
      slots: { plane: ['A', 'B', 'C1'] },
      solutionMethod: 'traces',
      solutionRoute: { kind: 'traces', sections: [] },
    });
    const selected = () => view.methodOptions.find((option) => option.method === 'traces')!;
    const label = selected().label;
    expect(selected().argument).toBeUndefined();
    expect(view.methodsPending).toBe(true);
    const outcome: SolveOutcome = { ok: true, solution: { ...solution(), argument } };
    await complete(outcome);
    expect(selected().label).toBe(label);
    expect(selected().argument).toBe(argument);
    expect(view.methodsPending).toBe(true);
    await complete(outcome, request().key, [
      { ...getSolutionMethodSpec('traces', 'section'), available: true, argument: argument === 'school' ? 'traces-coordinate' : 'school' },
    ]);
    expect(view.methodsPending).toBe(false);
    expect(selected().label).toBe(label);
    expect(selected().argument).toBe(argument);
    expect(worker().request).toHaveBeenCalledOnce();
    const previousKey = request().key;
    await render({ ...state, solutionRoute: undefined });
    expect(selected().label).toBe(label);
    expect(selected().argument).toBeUndefined();
    await complete(outcome, previousKey);
    expect(selected().argument).toBeUndefined();
    await complete({ ok: false, error: 'Unsupported trace route' }, request().key, [
      { ...getSolutionMethodSpec('traces', 'section'), available: false, reason: 'Unsupported trace route' },
    ]);
    expect(selected().label).toBe(label);
    expect(selected().argument).toBeUndefined();
    expect(worker().request).toHaveBeenCalledTimes(2);
  },
);
