import { expect, it, vi } from 'vitest';
import type { ExplorationHandle, SolutionExploration } from '../solve/exploration/types';
import type { SchoolProofExplorationLanguage } from '../solve/exploration/schoolProofLanguage';
import { createExplorationExecutor } from './explorationExecution';
import type { ExplorationClientRequest, SchoolProofExplorationView } from './explorationProtocol';
import { areaGoal as quantity, heronAction as action } from './explorationSchoolProof.testSupport';

const ref = <K extends ExplorationHandle<'state' | 'goal' | 'choice' | 'world'>['kind']>(kind: K, id: string) =>
  ({ kind, id }) as ExplorationHandle<K>;
const root = ref('state', 'root'),
  child = ref('state', 'child'),
  completed = ref('state', 'completed');
const goal = ref('goal', 'goal'),
  choice = ref('choice', 'choice');
const binding = {
  version: 'guided-solution-exploration-v1',
  session: 'test',
  epoch: 1,
  locale: 'ru',
  profile: 'checked-school-proof-v1',
  method: 'synthetic',
} as const;
function view(state = root): SchoolProofExplorationView {
  return {
    binding,
    state,
    revision: 0,
    status: 'ready',
    world: ref('world', 'world'),
    points: [],
    givens: [],
    proven: [],
    openGoals: [{ ref: goal, quantity, status: 'choose-method' }],
    activeGoal: goal,
    history: state === root ? [] : [{ state: child, kind: 'choose-method', target: quantity, action, automatic: false }],
    choices: [{ ref: choice, targetGoal: goal, kind: 'choose-method', action, requires: [], produces: [quantity] }],
    capabilities: {},
    continuation: {},
    accounting: {},
  } as unknown as SchoolProofExplorationView;
}

it('resolves cloned addresses to original issued handles and restores the interactive prefix after completion', () => {
  const session: SolutionExploration<SchoolProofExplorationLanguage> = {
    binding,
    root,
    view: vi.fn(() => ({ ok: true as const, value: view() })),
    advance: vi.fn(() => ({ ok: true as const, value: view() })),
    choose: vi.fn((state, selected) => {
      expect(state).toBe(root);
      expect(selected).toBe(choice);
      return { ok: true as const, value: view(child) };
    }),
    backtrack: vi.fn((state, ancestor) => {
      expect(state).toBe(completed);
      expect(ancestor).toBe(child);
      return { ok: true as const, value: view(child) };
    }),
    complete: vi.fn((state) => {
      expect(state).toBe(child);
      return { ok: true as const, value: { binding, state: completed, solution: {}, evidence: {}, automatic: [] } as never };
    }),
    cancel: vi.fn(),
  };
  const execute = createExplorationExecutor(() => ({ status: 'ready', session }));
  const request = {
    key: 'problem',
    locale: 'ru',
    kind: 'triangle-area',
    input: {},
    constraints: { method: 'synthetic' },
  } as ExplorationClientRequest;
  const envelope = { key: request.key, epoch: 1 };
  expect(execute({ ...envelope, sequence: 1, type: 'create', request }).type).toBe('view');
  expect(execute({ ...envelope, sequence: 2, type: 'choose', session: binding.session, state: root.id, choice: choice.id }).type).toBe(
    'view',
  );
  const result = execute({ ...envelope, sequence: 3, type: 'complete', session: binding.session, state: child.id });
  expect(result.type).toBe('completed');
  if (result.type === 'completed') {
    expect(result.completion.state).toBe(completed);
    expect(result.view.state).toBe(child);
  }
  expect(session.backtrack).toHaveBeenCalledOnce();
  expect(execute({ ...envelope, sequence: 3, type: 'choose', session: binding.session, state: child.id, choice: choice.id })).toMatchObject(
    { type: 'rejected', reason: 'stale-choice' },
  );
  expect(session.choose).toHaveBeenCalledOnce();
});
