// @vitest-environment happy-dom
import { argumentProgressTask } from './solutionProgress.argument.testSupport';
import { argumentSelectionKey } from '../solve/argumentSelection/codec';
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
let externalSelection: { key: string; solution: Solution } | null = null;
let sourceEpoch = 0;
const dispatch = vi.fn<(action: Action) => void>();
const initialLocale = appLocale();
function Harness() {
  const model = useMemo(() => {
    const resolved = resolveScene(state.scene);
    const geometry = computeFigure(state.scene, resolved);
    return { resolved, geometry, points: toSolvePoints(geometry), bodies: [], polyhedra: [] };
  }, [state.scene]);
  view = useSolution(state, dispatch, model, externalSelection, undefined, sourceEpoch);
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
  externalSelection = null;
  sourceEpoch = 0;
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

it('uses one checked selected argument for the answer, card, cues, projection framing and reserved names', async () => {
  await render({ ...state, solved: true, walkthrough: 'card', revealed: 1, activeStepId: 'chosen' });
  await complete({ ok: true, solution: solution(['default'], 'Default') });
  const selected = { ...solution(['chosen'], 'Chosen'), answerTex: 'chosen-answer' };
  externalSelection = { key: request().key, solution: selected };
  await render();
  expect(view.outcome).toMatchObject({ ok: true, solution: selected });
  expect(view.readSolution).toBe(selected);
  expect(view.cues).toEqual(selected.steps[0].cues);
  expect(view.framingCues).toEqual(selected.cues);
  expect(view.framingSteps).toEqual([selected.steps[0].cues]);
  expect(dispatch).toHaveBeenCalledWith({ type: 'sync-solution-labels', labels: ['Chosen'] });
  expect(view.computationPending).toBe(false);
  const sameKey = view.solverRequest!.key;
  await render({ ...state, scene: { ...state.scene, title: 'Teacher title', edgeStyles: [{ key: 'A|B', color: 'red' }] } });
  expect(view.solverRequest!.key).toBe(sameKey);
  expect(view.readSolution).toBe(selected);
  const other = state.solutionMethod === 'coordinate' ? 'synthetic' : 'coordinate';
  await complete({ ok: true, solution: solution(['ordinary'], 'Ordinary') }, sameKey, [
    { ...getSolutionMethodSpec(state.solutionMethod, state.taskKind), available: true },
    { ...getSolutionMethodSpec(other, state.taskKind), available: true },
  ]);
  expect(view.methodOptions.find((option) => option.method === other)?.available).toBe(true);
  expect(view.readSolution).toBe(selected);
  sourceEpoch += 1;
  await render();
  expect(view.solverRequest!.key).not.toBe(sameKey);
  expect(view.readSolution).toBeNull();
  expect(view.cues).toEqual([]);
});

it('keeps a mismatched selected argument hidden while a different unit prepares the ordinary default', async () => {
  await render({ ...state, solved: true, walkthrough: 'card', revealed: 1, activeStepId: 'chosen', hideAnswer: false });
  externalSelection = { key: request().key, solution: solution(['chosen'], 'Chosen') };
  await render();
  const changed = run(state, { type: 'set-scale', scale: { kind: 'unit', unit: 'cm' } });
  await render(changed);
  await complete({ ok: true, solution: solution(['ordinary'], 'Ordinary') });
  expect(view.readSolution).toBeNull();
  expect(view.cues).toEqual([]);
  expect(view.outcome).toBeNull();
  externalSelection = null;
  await render(run(state, { type: 'solve' }));
  expect(view.readSolution?.steps[0].id).toBe('ordinary');
  expect(state).toMatchObject({ revealed: 0, activeStepId: null, hideAnswer: true });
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

it('defers ordinary drags, queues only the latest answer-following frame, and promotes it immediately on release', async () => {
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
    await render({
      ...original,
      followAnswer: true,
      dragging: true,
      scale: frame % 2 ? { kind: 'plain' } : { kind: 'symbol', symbol: 'a' },
    });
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
  await render({ ...state, solved: true, walkthrough: 'card', followAnswer: true, revealed: 1, activeStepId: 'start' });
  await complete();
  dispatch.mockClear();
  await render({ ...state, scale: { kind: 'symbol', symbol: 'a' } });
  expect(view.readSolution).toBeNull();
  expect(dispatch.mock.calls.some(([action]) => action.type === 'sync-step-progress')).toBe(false);
  await complete({ ok: false, error: 'Unsupported fixture' }, request().key, []);
  expect(view.outcome).toEqual({ ok: false, error: 'Unsupported fixture' });
  await render({ ...state, scale: { kind: 'plain' } });
  await complete({ ok: true, solution: solution(['scale', 'start', 'answer']) });
  expect(dispatch).toHaveBeenCalledWith({
    type: 'sync-step-progress',
    revealed: 2,
    activeStepId: 'start',
    stage: 'full',
    stepPlaneId: null,
  });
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

it('keeps a stored argument private until atomic selection adoption and keys its exact intent', async () => {
  const fixture = argumentProgressTask();
  await render({ ...fixture.state, solved: true, walkthrough: 'card', revealed: 1, hideAnswer: false });
  const first = request();
  expect(first.selection?.kind).toBe('argument');
  expect(JSON.parse(first.key)[1]).toBe(argumentSelectionKey(fixture.publication.intent));
  const sourceKey = JSON.parse(first.key)[0];
  await complete({ ok: true, solution: fixture.publication.solution, diagnostics: fixture.publication.diagnostics });
  expect(view.computedSolution).toBe(fixture.publication.solution);
  expect(view.readSolution).toBeNull();
  expect(view.cues).toEqual([]);
  externalSelection = { key: first.key, solution: fixture.publication.solution };
  await render();
  expect(view.readSolution).toBe(fixture.publication.solution);
  const intent = structuredClone(fixture.publication.intent);
  (intent as { sourceFingerprint: string }).sourceFingerprint += ':different-source';
  await render({
    ...state,
    solutionProgress: {
      ...state.solutionProgress!,
      walkthrough: {
        ...state.solutionProgress!.walkthrough!,
        selection: { kind: 'argument', argument: intent },
      },
    },
  });
  expect(request().key).not.toBe(first.key);
  expect(view.readSolution).toBeNull();
  expect(view.cues).toEqual([]);
  externalSelection = null;
  await render({ ...state, solutionProgress: null });
  expect(request().selection).toBeUndefined();
  expect(request().key).toBe(sourceKey);
});

const refusedThenCoordinate = (): NonNullable<SolverSnapshot['methods']> => [
  { ...getSolutionMethodSpec('synthetic', 'angle-lines'), available: false, reason: 'Fixture refusal' },
  { ...getSolutionMethodSpec('coordinate', 'angle-lines'), available: true },
];

it('replaces a defaulted method that cannot answer by the coordinate method and says so', async () => {
  await render({ ...state, solutionMethod: 'synthetic', methodDefaulted: true });
  dispatch.mockClear();
  await complete({ ok: false, error: 'Fixture refusal' }, request().key, refusedThenCoordinate());
  expect(view.selectedMethodUnavailable).toBe(true);
  expect(dispatch).toHaveBeenCalledWith({ type: 'set-solution-method', method: 'coordinate', fallback: true });
  expect(dispatch.mock.calls.filter(([action]) => action.type === 'set-message')).toHaveLength(1);
  expect(dispatch.mock.calls.find(([action]) => action.type === 'set-message')![0]).toMatchObject({
    message: expect.stringContaining(getSolutionMethodSpec('coordinate').label),
  });
});

it('leaves a method the teacher chose, or a document stores, with its refusal', async () => {
  await render({ ...state, solutionMethod: 'synthetic', methodDefaulted: false });
  dispatch.mockClear();
  await complete({ ok: false, error: 'Fixture refusal' }, request().key, refusedThenCoordinate());
  expect(view.selectedMethodUnavailable).toBe(true);
  expect(dispatch.mock.calls.some(([action]) => action.type === 'set-solution-method')).toBe(false);
});

it('keeps a bounded ordinary continuation pending without exposing stale geometry', async () => {
  await render({ ...state, solved: true, walkthrough: 'card' });
  const key = request().key;
  await act(async () =>
    worker().publish({
      status: 'ready',
      key,
      outcome: { ok: false, error: 'First allowance' },
      methods: refusedThenCoordinate(),
      error: null,
      continuing: true,
    }),
  );
  expect(view.computationPending).toBe(true);
  expect(view.readSolution).toBeNull();
  expect(view.cues).toEqual([]);
  await complete({ ok: true, solution: solution() }, key, refusedThenCoordinate());
  expect(view.computationPending).toBe(false);
  expect(view.readSolution?.answerTex).toBe('1');
});

it('synchronizes the selected exact plane with disclosure after a followed proof changes identity', async () => {
  const old = solution(['old']);
  const viewPlane = {
    trueShape: true as const,
    direction: v3int(0, 0, 1),
    along: 'plane',
    plane: { through: v3int(0, 0, 0), name: 'triangle', short: 'ABC' },
  };
  old.steps[0].view = viewPlane;
  await render({ ...state, solved: true, walkthrough: 'card', followAnswer: true, revealed: 1, activeStepId: 'old', stepPlaneId: 'old' });
  await complete({ ok: true, solution: old });
  dispatch.mockClear();
  await render({ ...state, scale: { kind: 'symbol', symbol: 'a' } });
  expect(dispatch.mock.calls.some(([action]) => action.type === 'sync-step-progress')).toBe(false);
  const next = solution(['new', 'answer']);
  next.steps[0].view = { ...viewPlane, plane: { ...viewPlane.plane, through: v3int(3, 2, 0) } };
  await complete({ ok: true, solution: next });
  expect(dispatch).toHaveBeenCalledWith({
    type: 'sync-step-progress',
    revealed: 1,
    activeStepId: 'new',
    stage: 'full',
    stepPlaneId: 'new',
  });
});
