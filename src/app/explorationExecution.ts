import { createSolutionExploration } from '../solve/exploration';
import { stableKey } from '../solve/claim/identity';
import type { ApqQuantity } from '../solve/exploration/apqProjection';
import type {
  ExplorationChoice,
  ExplorationGoal,
  ExplorationResult,
  ExplorationState,
  ExplorationView,
  SolutionExploration,
} from '../solve/exploration/types';
import type { ExplorationSessionCommand, ExplorationReplayAction, ExplorationResponse } from './explorationProtocol';

/**
 * The worker owns live proof authority. A structured-cloned handle is only an address into
 * this issued-object table, never a replacement for the session's original handle.
 */
export function createExplorationExecutor(create = createSolutionExploration) {
  let session: SolutionExploration | null = null;
  let key = '';
  let epoch = -1;
  let sequence = -1;
  let resume: readonly ExplorationReplayAction[] = [];
  let restoredFocus: ApqQuantity | undefined;
  const states = new Map<string, ExplorationState>();
  const goals = new Map<string, ExplorationGoal>();
  const choices = new Map<string, ExplorationChoice>();

  const remember = (view: ExplorationView): ExplorationView => {
    states.set(view.state.id, view.state);
    for (const event of view.history) states.set(event.state.id, event.state);
    for (const goal of view.openGoals) goals.set(goal.ref.id, goal.ref);
    for (const choice of view.choices) choices.set(choice.ref.id, choice.ref);
    return view;
  };
  const same = (a: unknown, b: unknown): boolean => stableKey(a) === stableKey(b);

  const restore = (initial: ExplorationView): ExplorationResult<ExplorationView> => {
    if (!session || initial.status === 'pending') return { ok: true, value: initial };
    if (resume.length === 0 && !restoredFocus) return { ok: true, value: initial };
    if (initial.status !== 'ready' && initial.status !== 'complete') return { ok: false, reason: 'no-continuation' };
    let view = initial;
    for (const action of resume) {
      const matchingGoals = view.openGoals.filter((candidate) => same(candidate.quantity, action.target));
      if (matchingGoals.length !== 1) return { ok: false, reason: 'binding-changed' };
      const goal = matchingGoals[0];
      const focused = session.view(view.state, goal.ref);
      if (!focused.ok) return focused;
      const matchingChoices = focused.value.choices.filter(
        (candidate) => candidate.kind === action.kind && same(candidate.action, action.action),
      );
      if (matchingChoices.length !== 1) return { ok: false, reason: 'no-continuation' };
      const choice = matchingChoices[0];
      const chosen = session.choose(view.state, choice.ref);
      if (!chosen.ok) return chosen;
      view = chosen.value;
    }
    resume = [];
    if (restoredFocus) {
      const focus = view.openGoals.filter((goal) => same(goal.quantity, restoredFocus));
      restoredFocus = undefined;
      if (focus.length !== 1) return { ok: false, reason: 'binding-changed' };
      return session.view(view.state, focus[0].ref);
    }
    return { ok: true, value: view };
  };

  return (command: ExplorationSessionCommand): ExplorationResponse => {
    const binding = { key: command.key, epoch: command.epoch, sequence: command.sequence };
    const rejected = (reason: 'foreign-handle' | 'binding-changed' | 'stale-choice'): ExplorationResponse => ({
      ...binding,
      type: 'rejected',
      reason,
    });
    try {
      if (command.type === 'create') {
        session?.cancel();
        session = null;
        states.clear();
        goals.clear();
        choices.clear();
        key = command.key;
        epoch = command.epoch;
        sequence = command.sequence;
        resume = command.resume ?? [];
        restoredFocus = command.focus;
        const admission = create(command.request);
        if (admission.status === 'unsupported') return { ...binding, type: 'unsupported', reason: admission.reason };
        session = admission.session;
        states.set(session.root.id, session.root);
        const result = session.view();
        return result.ok
          ? { ...binding, type: 'view', view: remember(result.value), restoring: resume.length > 0 || restoredFocus !== undefined }
          : { ...binding, type: 'rejected', reason: result.reason };
      }
      if (!session || command.key !== key || command.epoch !== epoch || command.session !== session.binding.session)
        return rejected('binding-changed');
      if (command.sequence <= sequence) return rejected('stale-choice');
      sequence = command.sequence;
      let result: ExplorationResult<ExplorationView>;
      if (command.type === 'advance') {
        result = session.advance(1);
        if (result.ok) result = restore(result.value);
      } else {
        const state = states.get(command.state);
        if (!state) return rejected('foreign-handle');
        switch (command.type) {
          case 'focus': {
            const goal = goals.get(command.goal);
            if (!goal) return rejected('foreign-handle');
            result = session.view(state, goal);
            break;
          }
          case 'choose': {
            const choice = choices.get(command.choice);
            if (!choice) return rejected('foreign-handle');
            result = session.choose(state, choice);
            break;
          }
          case 'backtrack': {
            const ancestor = states.get(command.ancestor);
            if (!ancestor) return rejected('foreign-handle');
            result = session.backtrack(state, ancestor);
            break;
          }
          case 'complete': {
            const completion = session.complete(state);
            if (!completion.ok) return { ...binding, type: 'rejected', reason: completion.reason };
            // Completion is a separate artifact. Keep the original interactive prefix active
            // and issue fresh choices after returning from the temporary completed descendant.
            const prefix = session.backtrack(completion.value.state, state);
            return prefix.ok
              ? { ...binding, type: 'completed', completion: completion.value, view: remember(prefix.value) }
              : { ...binding, type: 'rejected', reason: prefix.reason };
          }
        }
      }
      return result.ok
        ? { ...binding, type: 'view', view: remember(result.value), restoring: resume.length > 0 || restoredFocus !== undefined }
        : { ...binding, type: 'rejected', reason: result.reason };
    } catch (error) {
      return { ...binding, type: 'error', error: error instanceof Error ? error.message : String(error) };
    }
  };
}
