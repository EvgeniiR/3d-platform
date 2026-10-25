import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExplorationView } from '../solve/exploration/types';
import type { ResourceOptimizationView } from '../solve/runtime/resourceOptimizationTypes';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import { v3int } from '../math/vec3';
import { templateScene } from '../test/scenes';
import { nativeIntent, nativeMatchingView, nativeProgressState } from './solutionProgress.native.testSupport';
import type { ExplorationClientRequest, ExplorationCommand, ExplorationResponse } from './explorationProtocol';
import { createExplorationService, type ExplorationWorker } from './explorationService';
import { areaGoal as quantity, heronAction as action, type SchoolView } from './explorationSchoolProof.testSupport';

type Payload = ExplorationResponse extends infer Response
  ? Response extends ExplorationResponse
    ? Omit<Response, 'key' | 'epoch' | 'sequence'>
    : never
  : never;

class ControlledWorker implements ExplorationWorker {
  onmessage: ExplorationWorker['onmessage'] = null;
  onerror: ExplorationWorker['onerror'] = null;
  onmessageerror: ExplorationWorker['onmessageerror'] = null;
  commands: ExplorationCommand[] = [];
  terminate = vi.fn();
  postMessage(command: ExplorationCommand) {
    this.commands.push(structuredClone(command));
  }
  respond(payload: Payload) {
    const command = this.commands.at(-1)!;
    this.onmessage?.({
      data: { key: command.key, epoch: command.epoch, sequence: command.sequence, ...payload },
    } as MessageEvent<ExplorationResponse>);
  }
}

function view(session = 'one', state = 'root', status: SchoolView['status'] = 'ready'): SchoolView {
  return {
    binding: {
      version: 'guided-solution-exploration-v1',
      session,
      epoch: 1,
      locale: 'ru',
      profile: 'checked-school-proof-v1',
      method: 'synthetic',
    },
    state: { kind: 'state', id: state },
    revision: 0,
    status,
    world: { kind: 'world', id: 'world' },
    points: [],
    givens: [],
    proven: [],
    openGoals: [{ ref: { kind: 'goal', id: 'goal' }, quantity, status: 'choose-method' }],
    activeGoal: { kind: 'goal', id: 'goal' },
    history: [],
    choices: [
      {
        ref: { kind: 'choice', id: 'choice' },
        targetGoal: { kind: 'goal', id: 'goal' },
        kind: 'choose-method',
        action,
        requires: [],
        produces: [quantity],
      },
    ],
    capabilities: {},
    continuation: { status: 'verified', witnesses: 1, stops: [] },
    accounting: {},
  } as unknown as SchoolView;
}
function request(key = 'A'): ExplorationClientRequest {
  return {
    key,
    kind: 'triangle-area',
    input: { scene: templateScene('tetrahedron', { a: '6' }), slots: {}, faces: [], method: 'synthetic' },
    constraints: { method: 'synthetic' },
    locale: 'ru',
  };
}
function harness() {
  const workers: ControlledWorker[] = [];
  const service = createExplorationService(() => {
    const worker = new ControlledWorker();
    workers.push(worker);
    return worker;
  });
  return { service, workers };
}

describe('exploration client lifetime', () => {
  it('does only cheap admission until requested and blocks duplicate actions while a command runs', () => {
    const { service, workers } = harness();
    service.bind(request());
    service.prepare();
    expect(workers[0].commands.map((command) => command.type)).toEqual(['create']);
    service.pause();
    expect(workers[0].terminate).not.toHaveBeenCalled();
    workers[0].respond({ type: 'view', view: view('one', 'root', 'pending'), restoring: false });
    expect(service.getSnapshot()).toMatchObject({ status: 'supported', root: 'root', busy: false });
    expect(service.advance()).toBe(true);
    expect(service.advance()).toBe(false);
    workers[0].respond({ type: 'view', view: view(), restoring: false });
    expect(service.choose('choice')).toBe(true);
    expect(service.choose('choice')).toBe(false);
    expect(workers[0].commands).toHaveLength(3);
    service.dispose();
  });

  it('terminates source replacement and refuses late replies even after A to B to A', () => {
    const { service, workers } = harness();
    service.bind(request());
    service.prepare();
    const late = workers[0].onmessage!;
    const command = workers[0].commands[0];
    service.bind(request('B'));
    service.prepare();
    service.bind(request());
    service.prepare();
    const current = service.getSnapshot();
    late({
      data: { key: command.key, epoch: command.epoch, sequence: command.sequence, type: 'view', view: view('old'), restoring: false },
    } as MessageEvent<ExplorationResponse>);
    expect(service.getSnapshot()).toBe(current);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    workers[2].respond({ type: 'view', view: view('new'), restoring: false });
    expect(service.getSnapshot().view?.binding.session).toBe('new');
    service.dispose();
  });

  it('restores checked intent behind a barrier and never sends old handles to the new session', () => {
    const { service, workers } = harness();
    service.bind(request());
    service.prepare();
    const original = {
      ...view(),
      history: [{ state: { kind: 'state', id: 'chosen' }, kind: 'choose-method', target: quantity, action, automatic: false }],
    } as unknown as SchoolView;
    workers[0].respond({ type: 'view', view: original, restoring: false });
    workers[0].onerror?.({ message: 'Stopped transport' } as ErrorEvent);
    service.retry();
    const fresh = workers[1];
    expect(fresh.commands[0]).toMatchObject({ type: 'create', resume: [{ kind: 'choose-method', target: quantity, action }] });
    expect(JSON.stringify(fresh.commands[0])).not.toContain('chosen');
    fresh.respond({ type: 'view', view: view('new', 'fresh-root', 'pending'), restoring: true });
    expect(service.getSnapshot()).toMatchObject({ restoring: true, busy: false, view: original });
    expect(service.choose('choice')).toBe(false);
    expect(service.backtrack('root')).toBe(false);
    expect(service.complete()).toBe(false);
    expect(service.advance()).toBe(true);
    fresh.respond({ type: 'view', view: view('new', 'fresh-prefix'), restoring: false });
    expect(service.getSnapshot()).toMatchObject({ restoring: false, view: { state: { id: 'fresh-prefix' } } });
    expect(service.choose('choice')).toBe(true);
    expect(fresh.commands.at(-1)).toMatchObject({ type: 'choose', session: 'new', state: 'fresh-prefix' });
    service.dispose();
  });

  it('cancels actual busy work and cannot publish or reopen a cancelled surface', () => {
    const { service, workers } = harness();
    service.bind(request());
    service.prepare();
    workers[0].respond({ type: 'view', view: view('one', 'root', 'pending'), restoring: false });
    service.advance();
    const late = workers[0].onmessage!;
    const command = workers[0].commands.at(-1)!;
    service.pause();
    const current = service.getSnapshot();
    expect(current.status).toBe('cancelled');
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    late({
      data: { key: command.key, epoch: command.epoch, sequence: command.sequence, type: 'view', view: view(), restoring: false },
    } as MessageEvent<ExplorationResponse>);
    expect(service.getSnapshot()).toBe(current);
    service.dispose();
  });

  it('keeps the original cold restore intent through a transport fault and clears it on explicit reset', () => {
    const { service, workers } = harness();
    const saved = { history: [{ kind: 'choose-method' as const, target: quantity, action }] };
    service.bind(request(), saved);
    workers[0].respond({ type: 'view', view: view('one', 'root', 'pending'), restoring: true });
    service.advance();
    workers[0].onerror?.({ message: 'Interrupted restore' } as ErrorEvent);
    service.retry();
    expect(workers[1].commands[0]).toMatchObject({ type: 'create', resume: saved.history });
    const late = workers[1].onmessage!;
    const command = workers[1].commands[0];
    service.reset();
    service.prepare();
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    expect(workers[2].commands[0]).toMatchObject({ type: 'create', resume: undefined });
    const reset = service.getSnapshot();
    late({
      data: {
        key: command.key,
        epoch: command.epoch,
        sequence: command.sequence,
        type: 'view',
        view: view('one', 'old-branch'),
        restoring: false,
      },
    } as MessageEvent<ExplorationResponse>);
    expect(service.getSnapshot()).toBe(reset);
    workers[2].respond({ type: 'view', view: view('new'), restoring: false });
    expect(service.getSnapshot().view?.history).toEqual([]);
    service.dispose();
  });

  it('resumes the exact interactive step after reviewing a separate completion without removing a fact', () => {
    const { service, workers } = harness();
    service.bind(request());
    service.prepare();
    const prefix = {
      ...view('one', 'prefix'),
      proven: [{ ref: { kind: 'fact', id: 'area-ABC' }, origin: 'performed', tex: 'S_{ABC}=9\\sqrt3' }],
    } as unknown as SchoolView;
    workers[0].respond({ type: 'view', view: prefix, restoring: false });
    service.complete();
    workers[0].respond({
      type: 'completed',
      view: prefix,
      completion: { binding: prefix.binding, state: prefix.state, solution: {} as never, evidence: {} as never, automatic: [] },
    });
    expect(service.getSnapshot().completion).not.toBeNull();
    const commandCount = workers[0].commands.length;
    service.resumePrefix();
    expect(service.getSnapshot().completion).toBeNull();
    expect(service.getSnapshot().view).toBe(prefix);
    expect(service.getSnapshot().view?.proven).toHaveLength(1);
    expect(workers[0].commands).toHaveLength(commandCount);
    expect(service.choose('choice')).toBe(true);
    expect(workers[0].commands.at(-1)).toMatchObject({ type: 'choose', state: 'prefix' });
    service.dispose();
  });
});

/** Transport fixtures contain no live source, native publication or solver authority. */
function observation(worker: ControlledWorker, overrides: Partial<ResourceOptimizationView> = {}): ResourceOptimizationView {
  const command = worker.commands.at(-1)!;
  if (command.type !== 'optimize-section') throw new Error('Expected a finite optimization command');
  return {
    binding: command.request.binding,
    status: 'searching',
    sourceObservation: 'historical',
    acquisition: {
      provider: 'legacy-section-prefix',
      coverage: 'prefix',
      generation: [],
      availablePlans: 1,
      attemptedPlans: 1,
      skippedPlans: 0,
      unattemptedPlans: 0,
    },
    delivery: { attempts: [], alternatives: 'not-exhausted' },
    accounting: { decisions: [] },
    ...overrides,
  };
}
function publishedObservation(worker: ControlledWorker) {
  return observation(worker, {
    publication: {
      metric: 'captured-ground-rule-count-v1',
      cost: 4,
      locale: 'ru',
      language: 'acyclic-program-v1',
      solution: { question: 'A problem', answerTex: '60', steps: [], cues: [], warnings: [] },
      evidence: {} as never,
      authority: 'checked-request-snapshot',
      optimality: 'not-certified',
    },
  });
}
const sectionRequest = (key = 'A', locale: ExplorationClientRequest['locale'] = 'ru'): ExplorationClientRequest => ({
  ...request(key),
  kind: 'section',
  locale,
});
function finiteHarness(create?: (worker: ControlledWorker) => void) {
  let clock = 10_000;
  const workers: ControlledWorker[] = [];
  const service = createExplorationService(
    () => {
      const worker = new ControlledWorker();
      workers.push(worker);
      create?.(worker);
      return worker;
    },
    { now: () => clock },
  );
  return { service, workers, time: (value: number) => (clock = value) };
}

describe('finite optimization in the existing exploration worker', () => {
  afterEach(() => vi.useRealTimers());

  it('posts a copied unqualified request with one binding and a deadline armed before worker startup', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness(() => expect(vi.getTimerCount()).toBe(1));
    const input = sectionRequest();
    const limits = { decisions: 2 };
    expect(service.optimizeSection(input, { wallMilliseconds: 100, limits })).toBe(true);
    input.input.slots.plane = [];
    limits.decisions = 4;
    const command = workers[0].commands[0];
    expect(command).toMatchObject({
      type: 'optimize-section',
      key: 'A',
      request: {
        profile: 'native-box-diagonal-ground-v1',
        kind: 'section',
        goalContract: 'unqualified-section-area',
        wallMilliseconds: 100,
        deadlineAt: 10_100,
        limits: { decisions: 2 },
        input: { slots: {} },
      },
    });
    if (command.type !== 'optimize-section') throw new Error('Expected a finite command');
    expect(command.request.input.slots).toEqual({});
    expect(command.request.binding).toEqual({
      requestKey: command.key,
      workerEpoch: command.epoch,
      sequence: command.sequence,
      locale: 'ru',
    });
    expect(service.getSnapshot()).toMatchObject({ busy: true, optimizationPending: true, view: null, completion: null });
    service.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('charges startup against the captured deadline and terminates before posting an expired command', () => {
    vi.useFakeTimers();
    const fixture = finiteHarness(() => fixture.time(10_100));
    expect(fixture.service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 })).toBe(true);
    expect(fixture.workers[0].commands).toEqual([]);
    expect(fixture.workers[0].terminate).toHaveBeenCalledOnce();
    expect(fixture.service.getSnapshot()).toMatchObject({ optimizationPending: false, optimizationStop: 'deadline', status: 'error' });
    fixture.service.dispose();
  });

  it('keeps the whole deadline through progress and preserves the exact last published observation on timeout', () => {
    vi.useFakeTimers();
    const { service, workers, time } = finiteHarness();
    service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 });
    const published = publishedObservation(workers[0]);
    time(10_060);
    vi.advanceTimersByTime(60);
    workers[0].respond({ type: 'optimization-progress', view: published });
    time(10_099);
    vi.advanceTimersByTime(39);
    workers[0].respond({ type: 'optimization-progress', view: observation(workers[0]) });
    time(10_100);
    vi.advanceTimersByTime(1);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(service.getSnapshot()).toMatchObject({ optimizationPending: false, optimizationStop: 'deadline', view: null, completion: null });
    expect(service.getSnapshot().optimizationPublished).toBe(published);
    expect(service.getSnapshot().optimization?.publication).toBeUndefined();
    service.dispose();
  });

  it('rejects a terminal frame beyond the absolute deadline before a delayed timer callback runs', () => {
    vi.useFakeTimers();
    const { service, workers, time } = finiteHarness();
    service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 });
    time(10_101);
    workers[0].respond({ type: 'optimization-completed', view: publishedObservation(workers[0]) });
    expect(service.getSnapshot()).toMatchObject({ optimizationStop: 'deadline', optimization: null, optimizationPublished: null });
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    service.retry();
    expect(workers[1].commands[0]).toMatchObject({ type: 'optimize-section', request: { wallMilliseconds: 100, deadlineAt: 10_201 } });
    service.dispose();
  });

  it('retains a published request snapshot separately from an inconclusive mathematical result and ignores post-terminal frames', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness();
    service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 });
    const published = publishedObservation(workers[0]);
    workers[0].respond({ type: 'optimization-progress', view: published });
    const terminal = observation(workers[0], { status: 'inconclusive', stop: { code: 'runtime-inconclusive' } });
    workers[0].respond({ type: 'optimization-completed', view: terminal });
    expect(service.getSnapshot()).toMatchObject({ busy: false, optimizationPending: false, view: null, completion: null });
    expect(service.getSnapshot().optimization).toBe(terminal);
    expect(service.getSnapshot().optimizationPublished).toBe(published);
    expect(vi.getTimerCount()).toBe(0);
    const settled = service.getSnapshot();
    workers[0].respond({ type: 'optimization-progress', view: published });
    expect(service.getSnapshot()).toBe(settled);
    service.dispose();
  });

  it('retains only original-binding display data through a worker trap and cancels actual checking work on pause', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness();
    service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 });
    const published = publishedObservation(workers[0]);
    workers[0].respond({ type: 'optimization-progress', view: published });
    workers[0].onerror?.({ message: 'A native trap' } as ErrorEvent);
    expect(service.getSnapshot()).toMatchObject({ optimizationStop: 'worker-error', optimizationPending: false });
    expect(service.getSnapshot().optimizationPublished).toBe(published);
    service.retry();
    const fresh = workers[1];
    const late = fresh.onmessage!;
    const command = fresh.commands[0];
    const frame = publishedObservation(fresh);
    service.pause();
    const cancelled = service.getSnapshot();
    expect(cancelled).toMatchObject({ status: 'cancelled', optimizationStop: 'cancelled', optimizationPending: false });
    expect(cancelled.optimizationPublished).toBe(published);
    expect(fresh.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    late({
      data: { key: command.key, epoch: command.epoch, sequence: command.sequence, type: 'optimization-completed', view: frame },
    } as MessageEvent<ExplorationResponse>);
    expect(service.getSnapshot()).toBe(cancelled);
    service.dispose();
  });

  it('clears observations on source or locale replacement and rejects old epochs after A to B to A', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness();
    service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 });
    const late = workers[0].onmessage!;
    const command = workers[0].commands[0];
    const frame = publishedObservation(workers[0]);
    workers[0].respond({ type: 'optimization-progress', view: frame });
    service.optimizeSection(sectionRequest('B'), { wallMilliseconds: 100 });
    service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 });
    const current = service.getSnapshot();
    late({
      data: { key: command.key, epoch: command.epoch, sequence: command.sequence, type: 'optimization-completed', view: frame },
    } as MessageEvent<ExplorationResponse>);
    expect(service.getSnapshot()).toBe(current);
    expect(current.optimizationPublished).toBeNull();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    workers[2].respond({ type: 'optimization-progress', view: publishedObservation(workers[2]) });
    service.optimizeSection(sectionRequest('A', 'en'), { wallMilliseconds: 100 });
    expect(workers[2].terminate).toHaveBeenCalledOnce();
    expect(service.getSnapshot().optimizationPublished).toBeNull();
    expect(workers[3].commands[0]).toMatchObject({ request: { binding: { locale: 'en' } } });
    service.dispose();
  });

  it('checks the inner binding and clears retained publication when source authentication is invalidated', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness();
    service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 });
    const published = publishedObservation(workers[0]);
    workers[0].respond({ type: 'optimization-progress', view: published });
    workers[0].respond({
      type: 'optimization-completed',
      view: observation(workers[0], { sourceObservation: 'invalidated', status: 'binding-changed' }),
    });
    expect(service.getSnapshot().optimizationPublished).toBeNull();
    service.optimizeSection(sectionRequest(), { wallMilliseconds: 100 });
    const foreign = observation(workers[1]);
    workers[1].respond({ type: 'optimization-completed', view: { ...foreign, binding: { ...foreign.binding, locale: 'en' } } });
    expect(service.getSnapshot()).toMatchObject({ status: 'error', optimization: null, optimizationPublished: null });
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    service.dispose();
  });

  it('refuses invalid budgets, extra constraints, named routes and a committed interactive prefix', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness();
    for (const wallMilliseconds of [0, -1, NaN, Infinity, 30_001])
      expect(service.optimizeSection(sectionRequest(), { wallMilliseconds })).toBe(false);
    expect(service.optimizeSection(request())).toBe(false);
    expect(service.optimizeSection({ ...sectionRequest(), constraints: { method: 'coordinate' } })).toBe(false);
    expect(service.optimizeSection({ ...sectionRequest(), constraints: { method: 'synthetic', theorem: 'rectangle' } } as never)).toBe(
      false,
    );
    expect(
      service.optimizeSection({
        ...sectionRequest(),
        input: { ...sectionRequest().input, route: { kind: 'plane', points: ['A', 'B', 'C'] } },
      }),
    ).toBe(false);
    expect(workers).toHaveLength(0);
    service.bind(request());
    service.prepare();
    const prefix = {
      ...view(),
      history: [{ state: { kind: 'state', id: 'chosen' }, kind: 'choose-method', target: quantity, action, automatic: false }],
    } as unknown as SchoolView;
    workers[0].respond({ type: 'view', view: prefix, restoring: false });
    expect(service.optimizeSection(sectionRequest())).toBe(false);
    expect(service.getSnapshot().view).toBe(prefix);
    expect(workers).toHaveLength(1);
    service.bind(request('cold'), { history: [{ kind: 'choose-method', target: quantity, action }] });
    workers[1].respond({ type: 'view', view: view('cold', 'root', 'pending'), restoring: true });
    workers[1].onerror?.({ message: 'Interrupted recovery' } as ErrorEvent);
    expect(service.optimizeSection(sectionRequest('cold'))).toBe(false);
    expect(workers).toHaveLength(2);
    service.dispose();
  });
});

function nativeRequest(key = 'native'): ExplorationClientRequest {
  const scene = nativeProgressState().scene;
  return {
    ...sectionRequest(key),
    input: {
      scene,
      method: 'synthetic',
      // Admission is deliberately shape-only; only the worker checks real geometry.
      slots: { plane: ['A', 'C', 'A1'].map((id) => ({ id, name: id, position: v3int(0, 0, 0) })) },
    },
  };
}
function nativeView(session = 'native-session', state = 'native-root'): ExplorationView<NativeSectionExplorationLanguage> {
  const initial = nativeMatchingView();
  return { ...initial, binding: { ...initial.binding, session }, state: { ...initial.state, id: state }, history: [] };
}

describe('native exploration lifetime in the same client', () => {
  afterEach(() => vi.useRealTimers());

  it('offers only a candidate before entry and gives each later teacher action a fresh bounded operation', () => {
    vi.useFakeTimers();
    const { service, workers, time } = finiteHarness();
    service.bind(nativeRequest());
    expect(workers).toHaveLength(0);
    expect(service.getSnapshot()).toMatchObject({ status: 'candidate', busy: false, view: null, completion: null });
    service.prepare();
    expect(workers[0].commands[0]).toMatchObject({ type: 'native-create', budget: { wallMilliseconds: 30_000, deadlineAt: 40_000 } });
    const initial = nativeView();
    workers[0].respond({ type: 'native-view', root: initial.state.id, view: initial });
    expect(vi.getTimerCount()).toBe(0);
    time(80_000); // Reading an idle solution does not expire the session.
    expect(service.choose(initial.choices[0].ref.id)).toBe(true);
    expect(workers[0].commands.at(-1)).toMatchObject({
      type: 'native-action',
      budget: { wallMilliseconds: 30_000, deadlineAt: 110_000 },
      operation: { type: 'choose', state: initial.state.id, choice: initial.choices[0].ref.id },
    });
    time(110_001);
    workers[0].respond({ type: 'native-view', root: initial.state.id, view: nativeView('native-session', 'late-prefix') });
    expect(service.getSnapshot()).toMatchObject({ status: 'error', busy: false, view: initial });
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    service.dispose();
  });

  it('answers a native section question the native entry refuses with the generic provider, unless a native path is being restored', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness();
    service.bind(nativeRequest());
    service.prepare();
    expect(workers[0].commands[0]).toMatchObject({ type: 'native-create' });
    workers[0].respond({ type: 'unsupported', reason: 'profile' });
    expect(service.getSnapshot().status).not.toBe('unsupported');
    expect(workers.at(-1)!.commands.at(-1)).toMatchObject({ type: 'create' });
    service.dispose();

    const restoring = finiteHarness();
    restoring.service.bind(nativeRequest('restoring'), { kind: 'native', active: nativeIntent('fan') });
    restoring.workers[0].respond({ type: 'unsupported', reason: 'profile' });
    expect(restoring.service.getSnapshot()).toMatchObject({ status: 'unsupported', unsupported: 'profile' });
    expect(restoring.workers[0].commands.map((command) => command.type)).toEqual(['native-create']);
    restoring.service.dispose();
  });

  it('keeps both original restore intents through a fault and publishes only a complete atomic recovery', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness();
    const restore = { kind: 'native' as const, active: nativeIntent('fan'), selected: nativeIntent('rectangle') };
    const original = structuredClone(restore);
    service.bind(nativeRequest(), restore);
    restore.active.history[0].action = nativeIntent('rectangle').history[0].action;
    expect(service.getSnapshot()).toMatchObject({ restoring: true, busy: true, view: null, restoredSelection: null });
    expect(workers[0].commands[0]).toMatchObject({ type: 'native-create', restore: original });
    workers[0].onerror?.({ message: 'Interrupted during second history' } as ErrorEvent);
    service.retry();
    expect(workers[1].commands[0]).toMatchObject({ type: 'native-create', restore: original });
    const fresh = nativeView('fresh-native', 'fresh-prefix');
    workers[1].respond({
      type: 'native-restored',
      root: 'fresh-root',
      view: fresh,
      selected: { binding: fresh.binding, state: fresh.state, solution: {} as never, evidence: {} as never, automatic: [] },
    });
    expect(service.getSnapshot()).toMatchObject({ status: 'supported', restoring: false, busy: false, view: fresh });
    expect(service.getSnapshot().restoredSelection?.binding.session).toBe('fresh-native');
    expect(workers).toHaveLength(2);
    expect(workers.flatMap((worker) => worker.commands).every((command) => command.type === 'native-create')).toBe(true);
    service.dispose();
  });

  it('rejects missing selected recovery, preserves the original retry and destroys it on explicit discard', () => {
    vi.useFakeTimers();
    const { service, workers } = finiteHarness();
    const restore = { kind: 'native' as const, active: nativeIntent('fan'), selected: nativeIntent('rectangle') };
    service.bind(nativeRequest(), restore);
    workers[0].respond({ type: 'native-restored', root: 'native-root', view: nativeView(), selected: null });
    expect(service.getSnapshot()).toMatchObject({ status: 'error', view: null, restoredSelection: null });
    service.retry();
    expect(workers[1].commands[0]).toMatchObject({ type: 'native-create', restore });
    const late = workers[1].onmessage!;
    const command = workers[1].commands[0];
    service.reset();
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    expect(service.getSnapshot()).toMatchObject({ status: 'candidate', view: null, restoredSelection: null });
    const clean = service.getSnapshot();
    late({
      data: {
        key: command.key,
        epoch: command.epoch,
        sequence: command.sequence,
        type: 'native-restored',
        root: 'native-root',
        view: nativeView(),
        selected: null,
      },
    } as MessageEvent<ExplorationResponse>);
    expect(service.getSnapshot()).toBe(clean);
    service.prepare();
    expect(workers[2].commands[0]).toMatchObject({ type: 'native-create', restore: undefined });
    service.dispose();
  });
});
