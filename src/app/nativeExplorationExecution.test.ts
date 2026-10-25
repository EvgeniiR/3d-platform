import { expect, it, vi } from 'vitest';
import type {
  ExplorationCompletion,
  ExplorationHandle,
  ExplorationHistoryEvent,
  ExplorationNextChoice,
  ExplorationState,
  ExplorationView,
  SolutionExploration,
} from '../solve/exploration/types';
import type {
  NativeSectionExplorationJob,
  NativeSectionExplorationOperation,
  NativeSectionExplorationOperationOptions,
} from '../solve/exploration/nativeSectionFacade';
import type {
  NativeSectionAction,
  NativeSectionExplorationLanguage,
  NativeSectionGoal,
} from '../solve/sections/nativeSectionExplorationVocabulary';
import { createNativeExplorationExecutor } from './nativeExplorationExecution';
import type { NativeExplorationCommand, NativeExplorationRestoreIntent } from './explorationProtocol';
import { nativeAreaAction, nativeIntent, nativeMatchingView, nativeRoot } from './solutionProgress.native.testSupport';

type Language = NativeSectionExplorationLanguage;
type View = ExplorationView<Language>;
type Event = ExplorationHistoryEvent<Language>;
const ref = <K extends ExplorationHandle<'state' | 'goal' | 'choice'>['kind']>(kind: K, id: string) =>
  ({ kind, id }) as ExplorationHandle<K>;
const length: NativeSectionGoal = { kind: 'segment-length', segment: ['A', 'C'] };
const pythagoras: NativeSectionAction = {
  kind: 'school-theorem',
  theorem: 'pythagoras',
  target: length,
  requires: [],
  witnesses: [{ kind: 'triangle', triangle: ['A', 'B', 'C'] }],
};

/** Shape-only facade receipts exercise transport; they admit no native source or mathematical proof. */
function fixture(failActive = false) {
  const root = ref('state', 'original-root'),
    rootGoal = ref('goal', 'original-area-goal'),
    lengthGoal = ref('goal', 'original-length-goal');
  let serial = 0;
  let current: View;
  const issued = new Map<ExplorationState, View>();
  const operations: NativeSectionExplorationOperation[] = [];
  const paid: NativeSectionExplorationOperation[] = [];
  const binding = { ...nativeMatchingView().binding, session: 'fresh-native-session' };
  const view = (state: ExplorationState, history: readonly Event[]): View => {
    const method = history[0]?.action ?? nativeAreaAction();
    const count = history.length;
    const target = count === 1 || count === 2 ? lengthGoal : rootGoal;
    const quantity = target === lengthGoal ? length : nativeRoot;
    const choices: ExplorationNextChoice<Language>[] =
      count === 0
        ? ['rectangle', 'fan'].map((method) => ({
            ref: ref('choice', `issued-${method}-${++serial}`),
            targetGoal: rootGoal,
            kind: 'choose-method',
            action: nativeAreaAction(method as 'rectangle' | 'fan'),
            produces: [nativeRoot],
            requires: [length],
            way: `way-${method}`,
            requiresKnown: [false],
          }))
        : count < 4
          ? [
              {
                ref: ref('choice', `issued-step-${++serial}`),
                targetGoal: target,
                kind: count === 1 ? 'choose-method' : 'perform',
                action: count < 3 ? pythagoras : method,
                produces: [quantity],
                requires: [],
                way: `way-step-${count}`,
                requiresKnown: [],
              },
            ]
          : [];
    return {
      ...nativeMatchingView(),
      binding,
      state,
      revision: serial,
      status: count === 4 ? 'complete' : 'ready',
      history,
      openGoals:
        count === 4
          ? []
          : [
              { ref: rootGoal, quantity: nativeRoot, status: count === 0 ? 'choose-method' : 'waiting-premises' },
              ...(target === lengthGoal
                ? [{ ref: lengthGoal, quantity: length, status: count === 1 ? ('choose-method' as const) : ('ready' as const) }]
                : []),
            ],
      activeGoal: count === 4 ? undefined : target,
      choices,
    };
  };
  current = view(root, []);
  issued.set(root, current);
  const touch = (operation: NativeSectionExplorationOperation) => {
    expect(operations).toContain(operation);
    paid.push(operation);
  };
  const transition = (choice: ExplorationNextChoice<Language>, automatic: boolean): View => {
    const state = ref('state', `original-state-${++serial}`);
    const base = { state, target: choice.action.target, action: choice.action, automatic };
    const event: Event =
      choice.kind === 'choose-method'
        ? { ...base, kind: 'choose-method' }
        : { ...base, kind: 'perform', explanation: { note: 'A checked fixture action', premises: [], lines: ['x=x'] } };
    current = view(state, [...current.history, event]);
    issued.set(state, current);
    return current;
  };
  const forbidden = vi.fn(() => {
    throw new Error('A mutation or paid read bypassed the facade');
  });
  const session = {
    binding,
    root,
    view: forbidden,
    advance: forbidden,
    choose: forbidden,
    complete: forbidden,
    backtrack: forbidden,
    cancel: forbidden,
  } satisfies SolutionExploration<Language>;
  const job: NativeSectionExplorationJob = {
    session,
    view: vi.fn(async (operation, state = current.state, goal) => {
      touch(operation);
      expect(state).toBe(current.state);
      if (goal) expect(current.openGoals.some((candidate) => candidate.ref === goal)).toBe(true);
      return { ok: true as const, value: current };
    }),
    advance: vi.fn(async (operation) => {
      touch(operation);
      return { ok: true as const, value: current };
    }),
    acquire: vi.fn(async () => ({ ok: false as const, reason: 'unsupported-operation' as const })),
    choose: vi.fn(async (operation, state, choiceRef) => {
      touch(operation);
      expect(state).toBe(current.state);
      const choice = current.choices.find((candidate) => candidate.ref === choiceRef);
      expect(choice).toBeDefined();
      if (!choice) throw new Error('A cloned handle acquired authority');
      if (failActive && choice.action.kind === 'section-area-method' && choice.action.method === 'fan')
        return { ok: false as const, reason: 'capacity' as const };
      return { ok: true as const, value: transition(choice, false) };
    }),
    complete: vi.fn(async (operation, state) => {
      touch(operation);
      expect(state).toBe(current.state);
      const before = current.history.length;
      while (current.choices.length) transition(current.choices[0], true);
      const method = current.history[0]?.action;
      const completion: ExplorationCompletion<Language> = {
        binding,
        state: current.state,
        solution: {
          question: method?.kind === 'section-area-method' ? method.method : 'fixture',
          answerTex: 'x',
          steps: [],
          cues: [],
          warnings: [],
        },
        evidence: {} as never,
        automatic: current.history.slice(before),
      };
      return { ok: true as const, value: completion };
    }),
    backtrack: vi.fn(async (operation, state, ancestor) => {
      touch(operation);
      expect(state).toBe(current.state);
      const restored = issued.get(ancestor);
      expect(restored).toBeDefined();
      if (!restored) throw new Error('A foreign ancestor acquired authority');
      current = restored;
      return { ok: true as const, value: current };
    }),
    cancel: vi.fn(),
  };
  const facade = {
    createNativeSectionExplorationOperation: vi.fn((options: NativeSectionExplorationOperationOptions) => {
      const operation = Object.freeze({
        serial: operations.length,
        sequence: options.binding.sequence,
      }) as unknown as NativeSectionExplorationOperation;
      operations.push(operation);
      return { status: 'ready' as const, operation };
    }),
    createNativeSectionExplorationJob: vi.fn(async () => ({ status: 'ready' as const, job })),
  };
  const create: NativeExplorationCommand = {
    type: 'native-create',
    key: 'source',
    epoch: 3,
    sequence: 1,
    request: {
      key: 'source',
      locale: 'ru',
      kind: 'section',
      input: { method: 'synthetic', slots: {} },
      constraints: { method: 'synthetic' },
    },
    budget: { wallMilliseconds: 1000, deadlineAt: 2000 },
  };
  return { execute: createNativeExplorationExecutor(facade), facade, job, forbidden, operations, paid, create };
}

function restoreIntent(): NativeExplorationRestoreIntent {
  const selected = nativeIntent('rectangle');
  selected.history.push(
    { kind: 'choose-method', target: length, action: pythagoras, automatic: true },
    { kind: 'perform', target: length, action: pythagoras, automatic: true },
    { kind: 'perform', target: nativeRoot, action: nativeAreaAction('rectangle'), automatic: true },
  );
  delete selected.activeGoal;
  const active = nativeIntent('fan');
  active.activeGoal = length;
  return { kind: 'native', selected, active };
}

it('replays chosen and active histories atomically with one operation, fresh automatic provenance and original issued refs', async () => {
  const { execute, create, facade, job, operations, paid, forbidden } = fixture();
  const restore = restoreIntent();
  const original = structuredClone(restore);
  const response = await execute({ ...create, restore });
  expect(response.type).toBe('native-restored');
  if (response.type !== 'native-restored') throw new Error('Expected atomic restoration');
  expect(response.selected?.solution.question).toBe('rectangle');
  expect(response.selected?.automatic.map((event) => event.automatic)).toEqual([true, true, true]);
  expect(response.view.history).toHaveLength(1);
  expect(response.view.history[0].action).toMatchObject({ kind: 'section-area-method', method: 'fan' });
  expect(restore).toEqual(original);
  expect(operations).toHaveLength(1);
  expect(paid.every((operation) => operation === operations[0])).toBe(true);
  expect(job.complete).toHaveBeenCalledTimes(1);
  expect(job.backtrack).toHaveBeenCalledTimes(1);
  expect(forbidden).not.toHaveBeenCalled();
  const next = await execute({
    type: 'native-action',
    key: create.key,
    epoch: create.epoch,
    sequence: 2,
    session: response.view.binding.session,
    budget: { wallMilliseconds: 1000, deadlineAt: 5000 },
    operation: { type: 'choose', state: response.view.state.id, choice: response.view.choices[0].ref.id },
  });
  expect(next.type === 'native-view' && next.view.history.length).toBe(2);
  expect(operations).toHaveLength(2);
  expect(facade.createNativeSectionExplorationOperation.mock.calls[1][0]).toMatchObject({
    binding: { requestKey: 'source', workerEpoch: 3, sequence: 2, locale: 'ru' },
    deadlineAt: 5000,
  });
  expect(response.selected?.solution.question).toBe('rectangle');
});

it('returns no partial selected artifact when the independently saved active history cannot be restored', async () => {
  const { execute, create, job } = fixture(true);
  const restore = restoreIntent();
  const original = structuredClone(restore);
  const response = await execute({ ...create, restore });
  expect(response).toMatchObject({ type: 'rejected', reason: 'capacity' });
  expect(response).not.toHaveProperty('selected');
  expect(response).not.toHaveProperty('view');
  expect(job.complete).toHaveBeenCalledOnce();
  expect(job.cancel).toHaveBeenCalledOnce();
  expect(restore).toEqual(original);
});

it.each(['manual-after-automatic', 'different-completion'] as const)(
  'refuses a stored %s suffix rather than silently choosing another argument',
  async (change) => {
    const { execute, create, job } = fixture();
    const restore = restoreIntent();
    if (change === 'manual-after-automatic') restore.selected!.history[2].automatic = false;
    else restore.selected!.history[3].action = nativeAreaAction('fan');
    const response = await execute({ ...create, restore });
    expect(response).toMatchObject({ type: 'rejected', reason: 'binding-changed' });
    expect(response).not.toHaveProperty('selected');
    expect(job.cancel).toHaveBeenCalledOnce();
  },
);

it('rejects a foreign address and stale command before a raw session method can run', async () => {
  const { execute, create, facade, job, forbidden } = fixture();
  const response = await execute(create);
  if (response.type !== 'native-view') throw new Error('Expected a newly issued view');
  const command: NativeExplorationCommand = {
    type: 'native-action',
    key: create.key,
    epoch: create.epoch,
    sequence: 2,
    session: response.view.binding.session,
    budget: { wallMilliseconds: 1000, deadlineAt: 3000 },
    operation: { type: 'choose', state: 'not-issued', choice: response.view.choices[0].ref.id },
  };
  expect(await execute(command)).toMatchObject({ type: 'rejected', reason: 'foreign-handle' });
  const calls = facade.createNativeSectionExplorationOperation.mock.calls.length;
  expect(await execute(command)).toMatchObject({ type: 'rejected', reason: 'stale-choice' });
  expect(facade.createNativeSectionExplorationOperation).toHaveBeenCalledTimes(calls);
  expect(job.choose).not.toHaveBeenCalled();
  expect(forbidden).not.toHaveBeenCalled();
});

it('chains a chosen method with its step, and takes forced moves, inside the one operation of the command', async () => {
  const { execute, create, operations, paid, forbidden } = fixture();
  const created = await execute(create);
  if (created.type !== 'native-view') throw new Error('Expected a newly issued view');
  const action = (sequence: number, view: typeof created.view, operation: Record<string, unknown>) =>
    execute({
      type: 'native-action',
      key: create.key,
      epoch: create.epoch,
      sequence,
      session: view.binding.session,
      budget: { wallMilliseconds: 1000, deadlineAt: 5000 },
      operation: { state: view.state.id, ...operation },
    } as never);
  const first = await action(2, created.view, { type: 'choose', choice: created.view.choices[0].ref.id });
  if (first.type !== 'native-view') throw new Error('Expected the method chosen');
  expect(first.view.history.map((event) => event.kind)).toEqual(['choose-method']);

  const used = operations.length;
  const chained = await action(3, first.view, { type: 'choose', choice: first.view.choices[0].ref.id, through: 'perform' });
  if (chained.type !== 'native-view') throw new Error('Expected the chained press');
  expect(chained.view.history.map((event) => event.kind)).toEqual(['choose-method', 'choose-method', 'perform']);
  expect(operations).toHaveLength(used + 1);
  expect(paid.slice(-3).every((operation) => operation === operations.at(-1))).toBe(true);

  const rest = await action(4, chained.view, { type: 'forced' });
  if (rest.type !== 'native-view') throw new Error('Expected the forced moves');
  expect(rest.view.status).toBe('complete');
  expect(rest.view.history.at(-1)?.kind).toBe('perform');
  expect(operations).toHaveLength(used + 2);
  expect(forbidden).not.toHaveBeenCalled();
});
