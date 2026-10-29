import { describe, expect, it, vi } from 'vitest';
import type { ExplorationResult, ExplorationView, SolutionExploration } from '../solve/exploration/types';
import { createExplorationExecutor } from './explorationExecution';
import type { SchoolProofExplorationLanguage } from '../solve/exploration/schoolProofLanguage';
import {
  handle,
  heronAction,
  schoolChoice,
  schoolRequest,
  schoolView,
  areaGoal,
  type SchoolView,
} from './explorationSchoolProof.testSupport';

type Session = SolutionExploration<SchoolProofExplorationLanguage>;
const found = (view: SchoolView): ExplorationResult<ExplorationView<SchoolProofExplorationLanguage>> => ({ ok: true, value: view });

function fakeSession(initial: SchoolView) {
  let current = initial;
  const session: Session = {
    binding: initial.binding,
    root: initial.state,
    view: vi.fn(() => found(current)),
    advance: vi.fn(() => found(current)),
    choose: vi.fn((_state, choice) => {
      const chosen = current.choices.find((candidate) => candidate.ref === choice);
      if (!chosen) return { ok: false as const, reason: 'stale-choice' as const };
      current = {
        ...schoolView({ state: 'child', choices: [] }),
        history: [{ state: handle('state', 'child'), kind: 'choose-method', target: areaGoal, action: chosen.action, automatic: false }],
      };
      return found(current);
    }),
    backtrack: vi.fn(() => found(current)),
    complete: vi.fn(() => ({ ok: false as const, reason: 'missing-premises' as const })),
    cancel: vi.fn(),
  };
  return { session, show: (view: SchoolView) => (current = view) };
}

const JOB = {
  primary: 'competition',
  root: 'goal',
  performed: [],
  required: [],
  known: ['proof'],
  offered: [],
  retention: { witnesses: 1, macros: 1, bytes: 1 },
};
const PROOF = {
  competition: 'competition',
  plan: 'plan',
  candidate: { root: { app: 'a', output: 0, fact: 'f' }, applications: ['a'] },
  store: {},
  limits: {},
  signature: 'signature',
} as never;
type Adopt = NonNullable<Parameters<typeof createExplorationExecutor>[1]>['adopt'];
/** The search tools of a worker, by default offering a job for every view and adopting nothing. */
function searching(
  adopt: (...args: Parameters<Adopt>) => ReturnType<Adopt> = (_, __, proofs) => ({
    ok: true,
    value: { view: schoolView(), adoption: { adopted: proofs.length, refused: [], saturated: false } },
  }),
) {
  return { job: vi.fn(() => ({ ok: true as const, value: JOB })), adopt: vi.fn(adopt) };
}
const envelope = { key: 'task', epoch: 1 };
const create = (executor: ReturnType<typeof createExplorationExecutor>, extra: Record<string, unknown> = {}) =>
  executor({ ...envelope, sequence: 1, type: 'create', request: schoolRequest(), ...extra } as never);

describe('generic school-proof session in the exploration worker', () => {
  it('serves the issued presentation through the one synchronous command path', () => {
    const { session } = fakeSession(schoolView());
    const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searching());
    const created = create(execute);
    expect(created).toMatchObject({ type: 'view', restoring: false });
    if (created.type !== 'view') return;
    expect(created.view.openGoals[0].presentation?.title).toBe('Area of triangle ABC');
    expect(created.view.choices[0].presentation?.title).toBe('Heron formula for triangle ABC');
    const chosen = execute({ ...envelope, sequence: 2, type: 'choose', session: 'generic', state: 'root', choice: 'choice' });
    expect(chosen).toMatchObject({ type: 'view', view: { state: { id: 'child' } } });
    expect(session.choose).toHaveBeenCalledOnce();
  });

  it('attaches what a search needs to every view and root to the first', () => {
    const { session } = fakeSession(schoolView());
    const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searching());
    const created = create(execute);
    expect(created).toMatchObject({ type: 'view', root: 'root', search: JOB });
    const chosen = execute({ ...envelope, sequence: 2, type: 'choose', session: 'generic', state: 'root', choice: 'choice' });
    expect(chosen).toMatchObject({ type: 'view', search: JOB });
  });

  it('sends no search specification for a view that needs none', () => {
    const { session } = fakeSession(schoolView({ status: 'complete' }));
    const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searching());
    expect(create(execute)).toMatchObject({ type: 'view', search: null });
  });

  it('adopts what a search found and issues the choices that adoption adds for a later choose', () => {
    const { session, show } = fakeSession(schoolView({ choices: [] }));
    const searchTools = searching((_, __, proofs) => {
      const next = schoolView({ choices: [schoolChoice('late-choice')] });
      show(next);
      return { ok: true, value: { view: next, adoption: { adopted: proofs.length, refused: [], saturated: false } } };
    });
    const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searchTools);
    create(execute);
    const result = execute({ ...envelope, sequence: 2, type: 'adopt', session: 'generic', state: 'root', job: 7, proofs: [PROOF] });
    expect(searchTools.adopt).toHaveBeenCalledWith(session, expect.objectContaining({ id: 'root' }), [PROOF]);
    expect(result).toMatchObject({
      type: 'adopted',
      job: 7,
      stale: false,
      adopted: 1,
      saturated: false,
      restoring: false,
      view: { choices: [{ ref: { id: 'late-choice' } }] },
      search: JOB,
    });
    expect(execute({ ...envelope, sequence: 3, type: 'choose', session: 'generic', state: 'root', choice: 'late-choice' }).type).toBe(
      'view',
    );
  });

  it('answers a result for a state that is no longer active as stale, without disturbing the session', () => {
    const { session } = fakeSession(schoolView());
    const execute = createExplorationExecutor(
      () => ({ status: 'ready', session }),
      searching(() => ({ ok: false, reason: 'stale-choice' })),
    );
    create(execute);
    expect(execute({ ...envelope, sequence: 2, type: 'adopt', session: 'generic', state: 'root', job: 3, proofs: [] })).toMatchObject({
      type: 'adopted',
      job: 3,
      stale: true,
      adopted: 0,
    });
    expect(session.cancel).not.toHaveBeenCalled();
    expect(execute({ ...envelope, sequence: 3, type: 'focus', session: 'generic', state: 'root', goal: 'goal' }).type).toBe('view');
  });

  it('rejects a failed adoption that is not a stale result', () => {
    const { session } = fakeSession(schoolView());
    const execute = createExplorationExecutor(
      () => ({ status: 'ready', session }),
      searching(() => ({ ok: false, reason: 'binding-changed' })),
    );
    create(execute);
    expect(execute({ ...envelope, sequence: 2, type: 'adopt', session: 'generic', state: 'root', job: 3, proofs: [] })).toMatchObject({
      type: 'rejected',
      reason: 'binding-changed',
    });
  });

  it('guards adoption by session, epoch, sequence and issued handles like every other command', () => {
    const { session } = fakeSession(schoolView());
    const searchTools = searching();
    const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searchTools);
    create(execute);
    const base = { ...envelope, session: 'generic', state: 'root', job: 1, proofs: [], type: 'adopt' } as const;
    expect(execute({ ...base, sequence: 3, state: 'forged' })).toMatchObject({ type: 'rejected', reason: 'foreign-handle' });
    expect(execute({ ...base, sequence: 3, session: 'other' })).toMatchObject({ type: 'rejected', reason: 'binding-changed' });
    expect(execute({ ...base, sequence: 3, epoch: 2 })).toMatchObject({ type: 'rejected', reason: 'binding-changed' });
    expect(execute({ ...base, sequence: 1 })).toMatchObject({ type: 'rejected', reason: 'stale-choice' });
    expect(searchTools.adopt).not.toHaveBeenCalled();
    expect(execute({ ...base, sequence: 4 })).toMatchObject({ type: 'adopted', stale: false });
    expect(searchTools.adopt).toHaveBeenCalledOnce();
  });

  describe('restoring a saved path', () => {
    const saved = [{ kind: 'choose-method' as const, target: areaGoal, action: heronAction }];

    it('performs the steps the offered choices allow at creation, without any command', () => {
      const { session } = fakeSession(schoolView());
      const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searching());
      const created = create(execute, { resume: saved });
      expect(session.choose).toHaveBeenCalledWith(expect.objectContaining({ id: 'root' }), expect.objectContaining({ id: 'choice' }));
      expect(created).toMatchObject({ type: 'view', restoring: false, root: 'root', view: { history: [{ kind: 'choose-method' }] } });
    });

    it('waits with the steps performed when a saved choice is not offered yet, and takes it once an adoption offers it', () => {
      const { session, show } = fakeSession(schoolView({ choices: [] }));
      const searchTools = searching(() => {
        const next = schoolView({ choices: [schoolChoice('late-choice')] });
        show(next);
        return { ok: true, value: { view: next, adoption: { adopted: 1, refused: [], saturated: false } } };
      });
      const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searchTools);
      const created = create(execute, { resume: saved });
      // Nothing is offered yet: the path is still being restored, and a search is wanted.
      expect(created).toMatchObject({ type: 'view', restoring: true, search: JOB, view: { history: [] } });
      expect(session.choose).not.toHaveBeenCalled();
      const restored = execute({ ...envelope, sequence: 2, type: 'adopt', session: 'generic', state: 'root', job: 1, proofs: [PROOF] });
      expect(session.choose).toHaveBeenCalledWith(expect.objectContaining({ id: 'root' }), expect.objectContaining({ id: 'late-choice' }));
      expect(restored).toMatchObject({ type: 'adopted', restoring: false, view: { history: [{ kind: 'choose-method' }] } });
    });

    it('stays restoring while adoptions keep not offering the saved choice', () => {
      const { session } = fakeSession(schoolView({ choices: [] }));
      const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searching());
      create(execute, { resume: saved });
      const waited = execute({ ...envelope, sequence: 2, type: 'adopt', session: 'generic', state: 'root', job: 1, proofs: [] });
      expect(waited).toMatchObject({ type: 'adopted', restoring: true });
      expect(session.choose).not.toHaveBeenCalled();
    });

    it('rejects a saved target that is not an open goal of the fresh session', () => {
      const { session } = fakeSession(schoolView());
      const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searching());
      const other = { claim: { kind: 'length-sq', segment: ['B', 'C'] } } as never;
      expect(create(execute, { resume: [{ kind: 'choose-method', target: other, action: heronAction }] })).toMatchObject({
        type: 'rejected',
        reason: 'binding-changed',
      });
    });
  });
  it('bridges a v1 theorem only to its uniquely offered checked v2 action and refuses stale intent explicitly', () => {
    const move = { ...heronAction, kind: 'school-move' as const };
    const initial = {
      ...schoolView({ choices: [schoolChoice('move', 'goal', move)] }),
      capabilities: { ...schoolView().capabilities, actions: 'school-proof-moves-v2' as const },
    };
    const fresh = fakeSession(initial);
    const execute = createExplorationExecutor(() => ({ status: 'ready', session: fresh.session }), searching());
    expect(create(execute, { resume: [{ kind: 'choose-method', target: areaGoal, action: heronAction }] })).toMatchObject({
      type: 'view',
      restoring: false,
      view: { history: [{ action: { kind: 'school-move' } }] },
    });
    const stale = fakeSession({ ...initial, choices: [] });
    const refuse = createExplorationExecutor(() => ({ status: 'ready', session: stale.session }), searching());
    expect(create(refuse, { resume: [{ kind: 'choose-method', target: areaGoal, action: heronAction }] })).toMatchObject({
      type: 'rejected',
      reason: 'binding-changed',
    });
    expect(stale.session.choose).not.toHaveBeenCalled();
  });

  it('resolves proved outline focus and cancellation through the issued session handles', () => {
    const node = { goal: handle('goal', 'proved'), quantity: areaGoal, status: 'proved' as const, children: [], replaceable: true };
    const initial: SchoolView = {
      ...schoolView({ status: 'complete', choices: [] }),
      openGoals: [],
      activeGoal: undefined,
      outline: { root: node.goal, nodes: [node] },
    };
    const { session } = fakeSession(initial);
    const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searching());
    create(execute);
    expect(execute({ ...envelope, sequence: 2, type: 'focus', session: 'generic', state: 'root', goal: 'proved' }).type).toBe('view');
    expect(session.view).toHaveBeenLastCalledWith(initial.state, node.goal);
    expect(execute({ ...envelope, sequence: 3, type: 'adopt', session: 'generic', state: 'root', job: 1, proofs: [] }).type).toBe(
      'adopted',
    );
    expect(session.view).toHaveBeenLastCalledWith(initial.state, node.goal);
    expect(execute({ ...envelope, sequence: 4, type: 'focus', session: 'generic', state: 'root', goal: '' }).type).toBe('view');
    expect(session.view).toHaveBeenLastCalledWith(initial.state);
  });

  it('keeps a saved replacement pending at a proved goal until a freshly adopted alternative is offered', () => {
    const move = { ...heronAction, kind: 'school-move' as const },
      node = {
        goal: handle('goal', 'proved'),
        quantity: areaGoal,
        status: 'proved' as const,
        children: [],
      };
    const initial: SchoolView = {
      ...schoolView({ status: 'complete', choices: [] }),
      openGoals: [],
      activeGoal: undefined,
      outline: { root: node.goal, nodes: [node] },
    };
    const { session, show } = fakeSession(initial);
    const searchTools = searching(() => {
      const next: SchoolView = {
        ...initial,
        outline: { root: node.goal, nodes: [{ ...node, replaceable: true }] },
        choices: [{ ...schoolChoice('replacement', 'proved', move), kind: 'replace-method' }],
      };
      show(next);
      return { ok: true, value: { view: next, adoption: { adopted: 1, refused: [], saturated: false } } };
    });
    const execute = createExplorationExecutor(() => ({ status: 'ready', session }), searchTools);
    expect(create(execute, { resume: [{ kind: 'replace', target: areaGoal, action: move }] })).toMatchObject({
      type: 'view',
      restoring: true,
      search: JOB,
    });
    expect(searchTools.job).toHaveBeenLastCalledWith(session, initial.state, areaGoal);
    expect(session.choose).not.toHaveBeenCalled();
    expect(execute({ ...envelope, sequence: 2, type: 'adopt', session: 'generic', state: 'root', job: 1, proofs: [PROOF] })).toMatchObject({
      type: 'adopted',
      restoring: false,
    });
    expect(session.choose).toHaveBeenCalledWith(initial.state, expect.objectContaining({ id: 'replacement' }));
  });
});
