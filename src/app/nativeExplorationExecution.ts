import { EXPLORATION_LIMITS } from '../solve/exploration/types';
import { stableKey } from '../solve/claim/identity';
import type { AppLocale } from '../i18n/locale';
import type {
  ExplorationChoice,
  ExplorationCompletion,
  ExplorationFailure,
  ExplorationGoal,
  ExplorationHistoryEvent,
  ExplorationResult,
  ExplorationState,
  ExplorationView,
} from '../solve/exploration/types';
import type { NativeSectionExplorationJob, NativeSectionExplorationOperation } from '../solve/exploration/nativeSectionFacade';
import {
  nativeSectionActionChoiceKey,
  nativeSectionGoalKey,
  type NativeSectionExplorationLanguage,
} from '../solve/sections/nativeSectionExplorationVocabulary';
import { resolveNativeExplorationChoice } from './solutionProgressNative';
import { captureNativeExplorationProgress } from './solutionProgressIntent';
import type { StoredNativeExplorationChoice, StoredNativeExplorationProgress } from './solutionProgressTypes';
import type { ExplorationResponse, NativeExplorationCommand } from './explorationProtocol';
import { CHAIN_STOPS, FORCED_EVENT_LIMIT, forcedChoice, readyPerform, type IssuedChoice } from './explorationChain';

type Language = NativeSectionExplorationLanguage;
type View = ExplorationView<Language>;
type Completion = ExplorationCompletion<Language>;
type Facade = Pick<
  typeof import('../solve/exploration/nativeSectionFacade'),
  'createNativeSectionExplorationOperation' | 'createNativeSectionExplorationJob'
>;

class Refusal extends Error {
  constructor(readonly reason: ExplorationFailure) {
    super(reason);
  }
}
function checked<T>(result: ExplorationResult<T>): T {
  if (!result.ok) throw new Refusal(result.reason);
  return result.value;
}
function sameEvent(actual: ExplorationHistoryEvent<Language>, saved: StoredNativeExplorationChoice): boolean {
  return (
    actual.kind === saved.kind &&
    actual.automatic === saved.automatic &&
    nativeSectionGoalKey(actual.target) === nativeSectionGoalKey(saved.target) &&
    nativeSectionActionChoiceKey(actual.action) === nativeSectionActionChoiceKey(saved.action)
  );
}

/** Native authority stays in the facade; this adapter resolves only its original issued handles. */
export function createNativeExplorationExecutor(facade: Facade) {
  let job: NativeSectionExplorationJob | null = null;
  let key = '';
  let epoch = -1;
  let sequence = -1;
  let locale: AppLocale = 'ru';
  const states = new Map<string, ExplorationState>();
  const goals = new Map<string, ExplorationGoal>();
  const choices = new Map<string, ExplorationChoice>();
  const issued = new Map<string, IssuedChoice>();
  const remember = (view: View): View => {
    states.set(view.state.id, view.state);
    for (const event of view.history) states.set(event.state.id, event.state);
    for (const goal of view.openGoals) goals.set(goal.ref.id, goal.ref);
    for (const choice of view.choices) {
      choices.set(choice.ref.id, choice.ref);
      issued.set(choice.ref.id, { goal: choice.targetGoal, kind: choice.kind });
    }
    return view;
  };
  const reset = () => {
    job?.cancel();
    job = null;
    states.clear();
    goals.clear();
    choices.clear();
    issued.clear();
  };
  const read = async (operation: NativeSectionExplorationOperation, state?: ExplorationState, goal?: ExplorationGoal): Promise<View> =>
    remember(checked(await job!.view(operation, state, goal)));

  /**
   * A press that chooses a method and finds only its step left performs the step too. Both moves spend the one operation
   * of the command: a native move costs well under a tenth of its allowance, so a chain stays inside it.
   */
  const performAfter = async (operation: NativeSectionExplorationOperation, chosen: View, goal: ExplorationGoal): Promise<View> => {
    const focused = await job!.view(operation, chosen.state, goal);
    const perform = focused.ok ? readyPerform(remember(focused.value), goal) : undefined;
    if (!focused.ok || !perform) return chosen;
    const performed = await job!.choose(operation, focused.value.state, perform.ref);
    if (performed.ok) return remember(performed.value);
    if (CHAIN_STOPS.includes(performed.reason)) return chosen;
    throw new Refusal(performed.reason);
  };
  /** Every move that needs no decision, in one operation; the path stays a plain history. */
  const forced = async (operation: NativeSectionExplorationOperation, from: ExplorationState): Promise<View> => {
    let view = await read(operation, from);
    for (let events = 0; events < FORCED_EVENT_LIMIT; events++) {
      const choice = forcedChoice(view);
      if (!choice) break;
      const next = await job!.choose(operation, view.state, choice.ref);
      if (!next.ok) {
        if (CHAIN_STOPS.includes(next.reason) && events > 0) break;
        throw new Refusal(next.reason);
      }
      view = remember(next.value);
    }
    return view;
  };

  const replay = async (
    operation: NativeSectionExplorationOperation,
    initial: View,
    saved: StoredNativeExplorationProgress,
    selected: boolean,
  ): Promise<{ view: View; completion: Completion | null }> => {
    if (
      saved.version !== initial.binding.version ||
      saved.profile !== initial.binding.profile ||
      saved.actions !== initial.capabilities.actions ||
      saved.method !== initial.binding.method
    )
      throw new Refusal('binding-changed');
    let view = initial;
    const firstAutomatic = saved.history.findIndex((event) => event.automatic);
    const manual = firstAutomatic === -1 ? saved.history : saved.history.slice(0, firstAutomatic);
    if (firstAutomatic !== -1 && saved.history.slice(firstAutomatic).some((event) => !event.automatic))
      throw new Refusal('binding-changed');
    for (const intent of manual) {
      const matchingGoals = view.openGoals.filter((goal) => nativeSectionGoalKey(goal.quantity) === nativeSectionGoalKey(intent.target));
      if (matchingGoals.length !== 1) throw new Refusal('binding-changed');
      view = await read(operation, view.state, matchingGoals[0].ref);
      const match = resolveNativeExplorationChoice(view, intent);
      if (match.status !== 'ready') throw new Refusal('no-continuation');
      view = remember(checked(await job!.choose(operation, view.state, match.choice.ref)));
    }
    if (view.history.length !== manual.length || view.history.some((event, index) => !sameEvent(event, manual[index])))
      throw new Refusal('binding-changed');
    let completion: Completion | null = null;
    if (selected || firstAutomatic !== -1) {
      completion = checked(await job!.complete(operation, view.state));
      view = await read(operation, completion.state);
      // Automatic provenance is reproduced by fresh completion, never converted into
      // manual choose calls or copied from stored explanatory text.
      if (view.history.length !== saved.history.length || view.history.some((event, index) => !sameEvent(event, saved.history[index])))
        throw new Refusal('binding-changed');
    }
    if (saved.activeGoal) {
      const matching = view.openGoals.filter((goal) => nativeSectionGoalKey(goal.quantity) === nativeSectionGoalKey(saved.activeGoal!));
      if (matching.length !== 1) throw new Refusal('binding-changed');
      view = await read(operation, view.state, matching[0].ref);
    }
    return { view, completion };
  };

  return async (command: NativeExplorationCommand): Promise<ExplorationResponse> => {
    const binding = { key: command.key, epoch: command.epoch, sequence: command.sequence };
    const reject = (reason: ExplorationFailure): ExplorationResponse => ({ ...binding, type: 'rejected', reason });
    try {
      if (command.type === 'native-create') {
        if (command.request.key !== command.key || (command.restore && command.restore.kind !== 'native')) return reject('binding-changed');
        reset();
        key = command.key;
        epoch = command.epoch;
        sequence = command.sequence;
        locale = command.request.locale;
      } else {
        if (!job || command.key !== key || command.epoch !== epoch || command.session !== job.session.binding.session)
          return reject('binding-changed');
        if (command.sequence <= sequence) return reject('stale-choice');
        sequence = command.sequence;
      }
      const started = facade.createNativeSectionExplorationOperation({
        binding: { requestKey: key, workerEpoch: epoch, sequence, locale },
        ...command.budget,
        // Preparation and each saved native history retain their own source-work stage in this one wallet.
        // Compute after the public budget so it cannot select an internal workload multiplier.
        sourceStages:
          command.type === 'native-create' && command.restore
            ? command.restore.selected && command.restore.active
              ? 3
              : command.restore.selected || command.restore.active
                ? 2
                : 1
            : undefined,
      });
      if (started.status !== 'ready') return reject('capacity');
      const operation = started.operation;
      if (command.type === 'native-create') {
        const admitted = await facade.createNativeSectionExplorationJob({ request: command.request, operation });
        if (admitted.status === 'unsupported') return { ...binding, type: 'unsupported', reason: admitted.reason };
        if (admitted.status !== 'ready') return reject('no-continuation');
        job = admitted.job;
        states.set(job.session.root.id, job.session.root);
        let view = await read(operation);
        // All automatic preparation shares the admission allowance. Teacher reading time
        // begins after this command; it never consumes a session-wide wall deadline.
        for (let supplied = 0; view.status === 'pending' && supplied < EXPLORATION_LIMITS.jobs; supplied++)
          view = remember(checked(await job.advance(operation)));
        if (view.status === 'pending') throw new Refusal('capacity');
        if (command.restore) {
          let selected: Completion | null = null,
            sharedCompletedHistory = false;
          if (command.restore.selected) {
            const restored = await replay(operation, view, command.restore.selected, true);
            selected = restored.completion;
            if (!selected) throw new Refusal('no-continuation');
            // Both intents belong to this same fresh source-bound job and operation.
            // Only the complete freshly replayed history, including focus, can replace a second identical replay.
            sharedCompletedHistory =
              restored.view.status === 'complete' &&
              command.restore.active !== undefined &&
              stableKey(captureNativeExplorationProgress(restored.view)) === stableKey(command.restore.active);
            view = sharedCompletedHistory
              ? restored.view
              : remember(checked(await job.backtrack(operation, selected.state, job.session.root)));
          }
          if (command.restore.active && !sharedCompletedHistory) view = (await replay(operation, view, command.restore.active, false)).view;
          // The only restore response is atomic: no intermediate chosen argument or
          // partially restored active history can acquire disclosure on the main thread.
          return { ...binding, type: 'native-restored', root: job.session.root.id, view, selected };
        }
        return { ...binding, type: 'native-view', root: job.session.root.id, view };
      }
      if (!job) return reject('binding-changed');
      const action = command.operation;
      if (action.type === 'advance') {
        const view = remember(checked(await job.advance(operation)));
        return { ...binding, type: 'native-view', root: job.session.root.id, view };
      }
      const state = states.get(action.state);
      if (!state) return reject('foreign-handle');
      let view: View;
      switch (action.type) {
        case 'focus': {
          const goal = goals.get(action.goal);
          if (!goal) return reject('foreign-handle');
          view = await read(operation, state, goal);
          break;
        }
        case 'choose': {
          const choice = choices.get(action.choice);
          if (!choice) return reject('foreign-handle');
          view = remember(checked(await job.choose(operation, state, choice)));
          const meant = issued.get(action.choice);
          if (action.through === 'perform' && meant?.kind === 'choose-method') view = await performAfter(operation, view, meant.goal);
          break;
        }
        case 'forced': {
          view = await forced(operation, state);
          break;
        }
        case 'backtrack': {
          const ancestor = states.get(action.ancestor);
          if (!ancestor) return reject('foreign-handle');
          view = remember(checked(await job.backtrack(operation, state, ancestor)));
          break;
        }
        case 'complete': {
          const completion = checked(await job.complete(operation, state));
          view = remember(checked(await job.backtrack(operation, completion.state, state)));
          return { ...binding, type: 'native-completed', view, completion };
        }
      }
      return { ...binding, type: 'native-view', root: job.session.root.id, view };
    } catch (error) {
      reset();
      return error instanceof Refusal
        ? reject(error.reason)
        : { ...binding, type: 'error', error: error instanceof Error ? error.message : String(error) };
    }
  };
}
