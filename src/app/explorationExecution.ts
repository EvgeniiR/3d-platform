import {
  adoptSchoolProofs,
  adoptSchoolArgument,
  createSolutionExploration,
  createSolutionExplorationRecovery,
  sameSchoolProofChoice,
  schoolProofSearchJob,
  type SchoolProofSearchJob,
} from '../solve/exploration';
import type { StoredArgumentIntent } from '../solve/argumentSelection/types';
import { stableKey } from '../solve/claim/identity';
import { CHAIN_STOPS, FORCED_EVENT_LIMIT, forcedChoice, readyPerform, type IssuedChoice } from './explorationChain';
import type {
  ExplorationAdmission,
  ExplorationChoice,
  ExplorationGoal,
  ExplorationRequest,
  ExplorationResult,
  ExplorationState,
  SolutionExploration,
} from '../solve/exploration/types';
import type {
  ExplorationReplayAction,
  ExplorationResponse,
  ExplorationSessionCommand,
  SchoolProofExplorationView,
} from './explorationProtocol';
import type { SchoolProofExplorationLanguage } from '../solve/exploration/schoolProofLanguage';
import type { SchoolProofAdoption } from '../solve/exploration';
import type { SchoolProofTransfer } from '../solve/exploration/schoolProofSearchTypes';

type SelectedCompletion = NonNullable<Extract<ExplorationResponse, { type: 'view' }>['restoredSelection']>;
type Session = SolutionExploration<SchoolProofExplorationLanguage>;
type View = SchoolProofExplorationView;

/**
 * The worker owns live proof authority. A structured-cloned handle is only an address into
 * this issued-object table, never a replacement for the session's original handle.
 */
export function createExplorationExecutor(
  create: (
    request: ExplorationRequest,
    recovery?: boolean,
    argument?: StoredArgumentIntent,
  ) => ExplorationAdmission<SchoolProofExplorationLanguage> = (request, recovery, argument) =>
    recovery ? createSolutionExplorationRecovery(request, argument) : createSolutionExploration(request),
  searching: {
    readonly job: (
      session: Session,
      state: ExplorationState,
      replaceGoal?: SchoolProofExplorationLanguage['goal'],
    ) => ExplorationResult<SchoolProofSearchJob>;
    readonly adopt: (
      session: Session,
      state: ExplorationState,
      proofs: readonly SchoolProofTransfer[],
    ) => ExplorationResult<{ readonly view: View; readonly adoption: SchoolProofAdoption }>;
  } = { job: schoolProofSearchJob, adopt: adoptSchoolProofs },
) {
  let session: Session | null = null;
  let key = '';
  let epoch = -1;
  let sequence = -1;
  let resume: readonly ExplorationReplayAction[] = [];
  let requestedFocus: ExplorationGoal | undefined;
  let restoredFocus: SchoolProofExplorationLanguage['goal'] | undefined;
  let selectedRecovery:
    | {
        readonly resume: readonly ExplorationReplayAction[];
        readonly focus?: SchoolProofExplorationLanguage['goal'];
        readonly argument?: StoredArgumentIntent;
      }
    | undefined;
  let restoredSelection: SelectedCompletion | undefined;
  const states = new Map<string, ExplorationState>();
  const goals = new Map<string, ExplorationGoal>();
  const choices = new Map<string, ExplorationChoice>();
  const issued = new Map<string, IssuedChoice>();

  const remember = (view: View): View => {
    states.set(view.state.id, view.state);
    for (const event of view.history) states.set(event.state.id, event.state);
    for (const goal of view.openGoals) goals.set(goal.ref.id, goal.ref);
    for (const node of view.outline?.nodes ?? []) goals.set(node.goal.id, node.goal);
    for (const choice of view.choices) {
      choices.set(choice.ref.id, choice.ref);
      issued.set(choice.ref.id, { goal: choice.targetGoal, kind: choice.kind });
    }
    return view;
  };
  const same = (a: unknown, b: unknown): boolean => stableKey(a) === stableKey(b);

  /** The uniquely matching open goal and the choices currently offered for it. */
  const locate = (
    live: Session,
    view: View,
    action: ExplorationReplayAction,
  ): ExplorationResult<{ readonly view: View; readonly matching: View['choices'] }> => {
    const matchingGoals =
      action.kind === 'replace'
        ? (view.outline?.nodes ?? []).filter((node) => same(node.quantity, action.target)).map((node) => ({ ref: node.goal }))
        : view.openGoals.filter((candidate) => same(candidate.quantity, action.target));
    if (matchingGoals.length !== 1) return { ok: false, reason: 'binding-changed' };
    if (action.kind === 'replace' && !view.outline?.nodes.find((node) => node.goal === matchingGoals[0].ref)?.replaceable)
      return { ok: true, value: { view, matching: [] } };
    const focused = live.view(view.state, matchingGoals[0].ref);
    if (!focused.ok) return focused;
    return {
      ok: true,
      value: {
        view: focused.value,
        // A way the session shows once may have been saved under another reading of it.
        matching: focused.value.choices.filter(
          (candidate) =>
            candidate.kind === (action.kind === 'replace' ? 'replace-method' : action.kind) &&
            (same(candidate.action, action.action) ||
              (action.action.kind === 'school-step' &&
                candidate.action.kind === 'school-move' &&
                same({ ...candidate.action, kind: 'school-step' }, action.action)) ||
              sameSchoolProofChoice(live, candidate.action, action.action)),
        ),
      },
    };
  };

  /** Whether a saved path is still being replayed. */
  const restoring = () => resume.length > 0 || restoredFocus !== undefined || selectedRecovery !== undefined;

  /**
   * Replays as much of the saved path as the choices offered now allow. A saved choice that is not offered yet may belong
   * to a proof the search is still finding: the replay waits with the steps it has performed and resumes when the session
   * adopts more.
   */
  const restore = (initial: View): ExplorationResult<View> => {
    if (!session || initial.status === 'pending') return { ok: true, value: initial };
    if (!restoring()) return { ok: true, value: initial };
    if (initial.status === 'cancelled') return { ok: false, reason: 'no-continuation' };
    let view = initial;
    while (resume.length) {
      const action = resume[0];
      const located = locate(session, view, action);
      if (!located.ok) return located;
      if (located.value.matching.length === 0) {
        // The v1 bridge admits only a uniquely offered checked theorem with the same
        // value-free goal and ordered bindings. Changed card ownership needs explicit recovery.
        if (action.action.kind === 'school-step' && view.capabilities.actions === 'school-proof-moves-v2')
          return { ok: false, reason: 'binding-changed' };
        // Not offered yet; without the goal the saved path no longer fits this question.
        if (![...view.openGoals, ...(view.outline?.nodes ?? [])].some((candidate) => same(candidate.quantity, action.target)))
          return { ok: false, reason: 'binding-changed' };
        return { ok: true, value: view };
      }
      if (located.value.matching.length !== 1) return { ok: false, reason: 'no-continuation' };
      const chosen = session.choose(located.value.view.state, located.value.matching[0].ref);
      if (!chosen.ok) return chosen;
      view = remember(chosen.value);
      resume = resume.slice(1);
    }
    if (selectedRecovery) {
      // The selected argument is freshly published before returning to a separate root branch.
      const completed = session.complete(view.state);
      if (!completed.ok) return completed;
      const root = session.backtrack(completed.value.state, session.root);
      if (!root.ok) return root;
      restoredSelection = completed.value;
      let activeRoot = root.value;
      if (selectedRecovery.argument) {
        const adopted = adoptSchoolArgument(session, activeRoot.state, selectedRecovery.argument);
        if (!adopted.ok || adopted.value.adoption.refused.length) return { ok: false, reason: 'binding-changed' };
        activeRoot = adopted.value.view;
      }
      resume = selectedRecovery.resume;
      restoredFocus = selectedRecovery.focus;
      selectedRecovery = undefined;
      requestedFocus = undefined;
      return restore(remember(activeRoot));
    }
    if (restoredFocus) {
      const focus = [...view.openGoals, ...(view.outline?.nodes ?? []).map((node) => ({ quantity: node.quantity, ref: node.goal }))]
        .filter((goal, index, all) => all.findIndex((entry) => entry.ref === goal.ref) === index)
        .filter((goal) => same(goal.quantity, restoredFocus));
      restoredFocus = undefined;
      if (focus.length !== 1) return { ok: false, reason: 'binding-changed' };
      requestedFocus = focus[0].ref;
      return session.view(view.state, focus[0].ref);
    }
    return { ok: true, value: view };
  };
  /**
   * A press that chooses a method and finds only its step left performs the step too, as one command. A step that
   * cannot follow leaves the method chosen.
   */
  const performAfter = (live: Session, chosen: View, goal: ExplorationGoal): ExplorationResult<View> => {
    const focused = live.view(chosen.state, goal);
    const perform = focused.ok ? readyPerform(focused.value, goal) : undefined;
    if (!focused.ok || !perform) return { ok: true, value: chosen };
    const performed = live.choose(focused.value.state, perform.ref);
    return performed.ok || !CHAIN_STOPS.includes(performed.reason) ? performed : { ok: true, value: chosen };
  };
  /** Every move that needs no decision, in the one command, so that no search interleaves; the path stays a plain history. */
  const forced = (live: Session, from: ExplorationState): ExplorationResult<View> => {
    let current = live.view(from);
    for (let events = 0; current.ok && events < FORCED_EVENT_LIMIT; events++) {
      const choice = forcedChoice(current.value);
      if (!choice) break;
      const next = live.choose(current.value.state, choice.ref);
      if (!next.ok) return CHAIN_STOPS.includes(next.reason) && events > 0 ? current : next;
      current = next;
    }
    return current;
  };
  /** What a search needs for the view's active state; none for a state that needs no search. */
  const searchOf = (view: View): SchoolProofSearchJob | null => {
    const replaceGoal =
      resume[0]?.kind === 'replace'
        ? resume[0].target
        : view.outline?.nodes.find((node) => node.goal === view.activeGoal && node.status === 'proved')?.quantity;
    if (!session || (view.status !== 'ready' && !replaceGoal)) return null;
    const job = searching.job(session, view.state, replaceGoal);
    return job.ok ? job.value : null;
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
        issued.clear();
        key = command.key;
        epoch = command.epoch;
        sequence = command.sequence;
        requestedFocus = undefined;
        restoredSelection = undefined;
        selectedRecovery = command.selected
          ? { resume: command.resume ?? [], focus: command.focus, argument: command.argument }
          : undefined;
        resume = command.selected?.history ?? command.resume ?? [];
        restoredFocus = command.selected ? undefined : command.focus;
        const admission = create(
          command.request,
          Boolean(command.selected) || !!command.argument,
          command.selected?.argument ?? command.argument,
        );
        if (admission.status === 'unsupported') return { ...binding, type: 'unsupported', reason: admission.reason };
        session = admission.session;
        states.set(session.root.id, session.root);
        const first = session.view();
        const result = first.ok ? restore(remember(first.value)) : first;
        return result.ok
          ? {
              ...binding,
              type: 'view',
              view: remember(result.value),
              root: session!.root.id,
              restoring: restoring(),
              ...(!restoring() && restoredSelection ? { restoredSelection } : {}),
              search: searchOf(result.value),
            }
          : { ...binding, type: 'rejected', reason: result.reason };
      }
      if (!session || command.key !== key || command.epoch !== epoch || command.session !== session.binding.session)
        return rejected('binding-changed');
      if (command.sequence <= sequence) return rejected('stale-choice');
      sequence = command.sequence;
      let result: ExplorationResult<View>;
      if (command.type === 'advance') {
        result = session.advance(1);
        if (result.ok) result = restore(remember(result.value));
      } else {
        const state = states.get(command.state);
        if (!state) return rejected('foreign-handle');
        switch (command.type) {
          case 'focus': {
            if (command.goal === '') {
              requestedFocus = undefined;
              result = session.view(state);
              break;
            }
            const goal = goals.get(command.goal);
            if (!goal) return rejected('foreign-handle');
            result = session.view(state, goal);
            if (result.ok) requestedFocus = goal;
            break;
          }
          case 'adopt': {
            const adopted = searching.adopt(session, state, command.proofs);
            const stale = {
              ...binding,
              type: 'adopted',
              job: command.job,
              stale: true,
              adopted: 0,
              saturated: false,
              restoring: restoring(),
            } as const;
            if (!adopted.ok)
              return ['stale-choice', 'inactive-state', 'foreign-handle'].includes(adopted.reason)
                ? stale
                : { ...binding, type: 'rejected', reason: adopted.reason };
            // More proofs may be exactly what a saved path was waiting for.
            const incoming = requestedFocus
              ? session.view(adopted.value.view.state, requestedFocus)
              : { ok: true as const, value: adopted.value.view };
            const restored = incoming.ok ? restore(remember(incoming.value)) : incoming;
            if (!restored.ok) return { ...binding, type: 'rejected', reason: restored.reason };
            return {
              ...binding,
              type: 'adopted',
              job: command.job,
              stale: false,
              adopted: adopted.value.adoption.adopted,
              saturated: adopted.value.adoption.saturated,
              restoring: restoring(),
              ...(!restoring() && restoredSelection ? { restoredSelection } : {}),
              view: remember(restored.value),
              search: searchOf(restored.value),
            };
          }
          case 'choose': {
            requestedFocus = undefined;
            const choice = choices.get(command.choice);
            if (!choice) return rejected('foreign-handle');
            result = session.choose(state, choice);
            const meant = issued.get(command.choice);
            if (result.ok && command.through === 'perform' && meant?.kind === 'choose-method')
              result = performAfter(session, result.value, meant.goal);
            break;
          }
          case 'forced': {
            requestedFocus = undefined;
            result = forced(session, state);
            break;
          }
          case 'backtrack': {
            requestedFocus = undefined;
            const ancestor = states.get(command.ancestor);
            if (!ancestor) return rejected('foreign-handle');
            result = session.backtrack(state, ancestor);
            break;
          }
          case 'complete': {
            requestedFocus = undefined;
            const completion = session.complete(state);
            if (!completion.ok) return { ...binding, type: 'rejected', reason: completion.reason };
            // Completion is a separate artifact. Keep the original interactive prefix active
            // and issue fresh choices after returning from the temporary completed descendant.
            const prefix = session.backtrack(completion.value.state, state);
            return prefix.ok
              ? {
                  ...binding,
                  type: 'completed',
                  completion: completion.value,
                  view: remember(prefix.value),
                  search: searchOf(prefix.value),
                }
              : { ...binding, type: 'rejected', reason: prefix.reason };
          }
        }
      }
      return result.ok
        ? {
            ...binding,
            type: 'view',
            view: remember(result.value),
            root: session!.root.id,
            restoring: restoring(),
            ...(!restoring() && restoredSelection ? { restoredSelection } : {}),
            search: searchOf(result.value),
          }
        : { ...binding, type: 'rejected', reason: result.reason };
    } catch (error) {
      return { ...binding, type: 'error', error: error instanceof Error ? error.message : String(error) };
    }
  };
}
