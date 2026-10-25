/** Worker-only native enrollment. Source, queries and publication share one paid operation. */
import { appLocale } from '../../i18n/locale';
import { immutable, stableKey } from '../claim/identity';
import {
  acquireResourceOptimizationNativeSectionExplorationSource,
  createQualifiedNativeSectionExecutionRun,
  invalidateResourceOptimizationContext,
  resourceOptimizationCheckpoint,
  resourceOptimizationContextView,
  resourceOptimizationQualifiedNativeSectionCapabilities,
  resourceOptimizationRunContext,
  resourceOptimizationRunFailure,
  resourceOptimizationRunAccounting,
  runQualifiedNativeSectionContinuation,
  runResourceOptimizationPhase,
} from '../runtime/resourceOptimization';
import type {
  ResourceOptimizationContextView,
  ResourceOptimizationAccounting,
  ResourceOptimizationLimits,
  ResourceOptimizationPhase,
  ResourceOptimizationRun,
} from '../runtime/resourceOptimizationTypes';
import { qualifiedNativeSectionCapabilities } from '../sections/qualifiedNativeSection';
import {
  nativeSectionGoalKey,
  parseNativeSectionAreaIntent,
  type NativeSectionAreaIntent,
  type NativeSectionExplorationLanguage,
} from '../sections/nativeSectionExplorationVocabulary';
import { createGuidedSession, guidedContinuationControl } from './session';
import {
  createNativeSectionProvider,
  nativeSectionProviderControl,
  ownNativeSectionExplorationRequest,
  NativeSectionProviderAdmissionFailure,
} from './nativeSectionProvider';
import { probeNativeSectionExploration, type NativeSectionExplorationJobBinding } from './nativeSectionSupport';
import type {
  ExplorationChoice,
  ExplorationCompletion,
  ExplorationFailure,
  ExplorationGoal,
  ExplorationRequest,
  ExplorationResult,
  ExplorationState,
  ExplorationView,
  SolutionExploration,
} from './types';

type Language = NativeSectionExplorationLanguage;
type View = ExplorationView<Language>;
declare const operationBrand: unique symbol;
export interface NativeSectionExplorationOperation {
  readonly [operationBrand]: true;
}
export interface NativeSectionExplorationOperationOptions {
  readonly binding: NativeSectionExplorationJobBinding;
  readonly wallMilliseconds: number;
  readonly deadlineAt: number;
  readonly signal?: AbortSignal;
  /** Internal atomic restore scope; explicit caller limits still only tighten the allowance. */
  readonly sourceStages?: 1 | 2 | 3;
  readonly limits?: ResourceOptimizationLimits;
}
interface OperationFrame {
  readonly run: ResourceOptimizationRun;
  readonly binding: NativeSectionExplorationJobBinding;
  owner?: object;
  refusal?: Readonly<{ phase: 'delivery'; status: 'unsupported' | 'inconclusive'; reason: string }>;
}
const operations = new WeakMap<NativeSectionExplorationOperation, OperationFrame>();
const fail = (reason: ExplorationFailure) => ({ ok: false as const, reason });
const helperFrame = () => [
  acquireResourceOptimizationNativeSectionExplorationSource,
  createQualifiedNativeSectionExecutionRun,
  invalidateResourceOptimizationContext,
  resourceOptimizationCheckpoint,
  resourceOptimizationContextView,
  resourceOptimizationQualifiedNativeSectionCapabilities,
  resourceOptimizationRunContext,
  resourceOptimizationRunFailure,
  runQualifiedNativeSectionContinuation,
  runResourceOptimizationPhase,
  qualifiedNativeSectionCapabilities,
  nativeSectionGoalKey,
  parseNativeSectionAreaIntent,
  createGuidedSession,
  guidedContinuationControl,
  createNativeSectionProvider,
  nativeSectionProviderControl,
  ownNativeSectionExplorationRequest,
  appLocale,
  immutable,
  stableKey,
];
const originalHelpers = helperFrame();
const helpersCurrent = (): boolean => helperFrame().every((helper, index) => helper === originalHelpers[index]);

/** Start once before source admission; every phase of a full restore reuses this same handle. */
export function createNativeSectionExplorationOperation(
  options: NativeSectionExplorationOperationOptions,
):
  | { readonly status: 'ready'; readonly operation: NativeSectionExplorationOperation }
  | { readonly status: 'unsupported'; readonly reason: string } {
  if (!helpersCurrent()) return { status: 'unsupported', reason: 'Native exploration helper changed' };
  const made = createQualifiedNativeSectionExecutionRun(options);
  if (made.status !== 'ready') return made;
  const operation = Object.freeze({}) as NativeSectionExplorationOperation;
  operations.set(operation, { run: made.run, binding: immutable(options.binding) });
  return Object.freeze({ status: 'ready', operation });
}

/** Observation only. Neither this record nor its binding can recreate an operation. */
export function nativeSectionExplorationOperationView(operation: NativeSectionExplorationOperation): ResourceOptimizationContextView {
  const frame = operations.get(operation);
  if (!frame) throw Error('Unknown native exploration operation');
  return resourceOptimizationContextView(resourceOptimizationRunContext(frame.run));
}

/** Last paid counters only. This snapshot checks neither current source authority nor the clock. */
export function nativeSectionExplorationOperationAccounting(
  operation: NativeSectionExplorationOperation,
): ResourceOptimizationAccounting & { readonly refusal?: OperationFrame['refusal'] } {
  const frame = operations.get(operation);
  if (!frame) throw Error('Unknown native exploration operation');
  return Object.freeze({
    ...resourceOptimizationRunAccounting(frame.run, false),
    ...(frame.refusal ? { refusal: frame.refusal } : {}),
  });
}

export interface NativeSectionExplorationJob {
  /** The existing generic session; the worker retains its original issued handles. */
  readonly session: SolutionExploration<Language>;
  /** Command/restore reads share that operation; passive session inspection may use session.view(). */
  view(operation: NativeSectionExplorationOperation, state?: ExplorationState, goal?: ExplorationGoal): Promise<ExplorationResult<View>>;
  advance(operation: NativeSectionExplorationOperation): Promise<ExplorationResult<View>>;
  acquire(
    operation: NativeSectionExplorationOperation,
    state: ExplorationState,
    goal: ExplorationGoal,
    intent: NativeSectionAreaIntent,
  ): Promise<ExplorationResult<View>>;
  choose(
    operation: NativeSectionExplorationOperation,
    state: ExplorationState,
    choice: ExplorationChoice,
  ): Promise<ExplorationResult<View>>;
  complete(
    operation: NativeSectionExplorationOperation,
    state: ExplorationState,
  ): Promise<ExplorationResult<ExplorationCompletion<Language>>>;
  backtrack(
    operation: NativeSectionExplorationOperation,
    state: ExplorationState,
    ancestor: ExplorationState,
  ): Promise<ExplorationResult<View>>;
  cancel(): void;
}
export type NativeSectionExplorationJobAdmission =
  | { readonly status: 'ready'; readonly job: NativeSectionExplorationJob }
  | { readonly status: 'unsupported'; readonly reason: 'task' | 'method' | 'route' | 'input' | 'constraints' | 'profile' }
  | { readonly status: 'inconclusive'; readonly reason: string };

const isIssuedBudgetFailure = (frame: OperationFrame, error: unknown): boolean => {
  if (!helpersCurrent()) return false;
  switch (resourceOptimizationRunFailure(frame.run, error)?.code) {
    case 'source-budget':
    case 'acquisition-budget':
    case 'domain-budget':
    case 'initial-witness-budget':
    case 'compilation-budget':
    case 'native-budget':
    case 'publication-budget':
    case 'decision-budget':
      return true;
    default:
      return false;
  }
};
const operationFailure = (frame: OperationFrame, error?: unknown): ExplorationFailure => {
  const view = resourceOptimizationContextView(resourceOptimizationRunContext(frame.run));
  return view.status === 'cancelled'
    ? 'cancelled'
    : view.status === 'binding-changed'
      ? 'binding-changed'
      : view.status === 'deadline' || isIssuedBudgetFailure(frame, error)
        ? 'capacity'
        : 'no-continuation';
};

export async function createNativeSectionExplorationJob(request: {
  readonly request: ExplorationRequest;
  readonly operation: NativeSectionExplorationOperation;
}): Promise<NativeSectionExplorationJobAdmission> {
  const hint = probeNativeSectionExploration(request.request);
  if (hint.status === 'unsupported') return hint;
  if (!helpersCurrent()) return { status: 'unsupported', reason: 'input' };
  const initialOperation = operations.get(request.operation);
  if (!initialOperation || initialOperation.owner) return { status: 'unsupported', reason: 'input' };
  const owner = Object.freeze({});
  initialOperation.owner = owner;
  let owned: ReturnType<typeof ownNativeSectionExplorationRequest>;
  try {
    owned = ownNativeSectionExplorationRequest(request.request);
  } catch {
    return { status: 'unsupported', reason: 'input' };
  }
  const context = resourceOptimizationRunContext(initialOperation.run);
  if (initialOperation.binding.locale !== owned.locale || !resourceOptimizationCheckpoint(context))
    return { status: 'inconclusive', reason: 'Native exploration operation is not current' };
  let acquired: Awaited<ReturnType<typeof acquireResourceOptimizationNativeSectionExplorationSource>>;
  try {
    acquired = await runResourceOptimizationPhase(context, 'acquisition', async () => {
      owned.assertCurrent();
      const result = await acquireResourceOptimizationNativeSectionExplorationSource(initialOperation.run, owned.request.input);
      owned.assertCurrent();
      return result;
    });
  } catch {
    return { status: 'inconclusive', reason: 'Native exploration source acquisition did not finish' };
  }
  if (acquired.status !== 'ready')
    return acquired.status === 'unsupported'
      ? { status: 'unsupported', reason: 'profile' }
      : { status: 'inconclusive', reason: acquired.reason };
  let provider: ReturnType<typeof createNativeSectionProvider>;
  try {
    provider = createNativeSectionProvider(owned, acquired.source, initialOperation.run);
  } catch (error) {
    if (
      !resourceOptimizationCheckpoint(context) ||
      (error instanceof NativeSectionProviderAdmissionFailure && error.status === 'inconclusive')
    )
      return { status: 'inconclusive', reason: 'Native exploration source admission did not finish' };
    return { status: 'unsupported', reason: 'input' };
  }
  const control = nativeSectionProviderControl(provider),
    session = createGuidedSession(provider),
    delivery = guidedContinuationControl(session);
  if (!delivery) return { status: 'unsupported', reason: 'profile' };
  const capabilities = resourceOptimizationQualifiedNativeSectionCapabilities(initialOperation.run, acquired.source);
  if (capabilities.status !== 'ready')
    return capabilities.status === 'inconclusive'
      ? { status: 'inconclusive', reason: capabilities.reason }
      : { status: 'unsupported', reason: 'profile' };
  const methods = capabilities.methods.map(({ areaMethod }) => ({ kind: 'section-area' as const, areaMethod }));
  let currentOperation = request.operation,
    sequence = initialOperation.binding.sequence,
    cursor = 0,
    inFlight = false,
    cancelled = false;
  if (!methods.length) control.finish('source-has-no-checked-area-producer');

  const claim = (operation: NativeSectionExplorationOperation): ExplorationResult<OperationFrame> => {
    const frame = operations.get(operation);
    if (!frame) return fail('foreign-handle');
    if (cancelled) return fail('cancelled');
    if (!helpersCurrent()) return fail('binding-changed');
    if (
      (frame.owner && frame.owner !== owner) ||
      frame.binding.requestKey !== initialOperation.binding.requestKey ||
      frame.binding.workerEpoch !== initialOperation.binding.workerEpoch ||
      frame.binding.locale !== initialOperation.binding.locale ||
      appLocale() !== frame.binding.locale
    )
      return fail('binding-changed');
    if (operation !== currentOperation) {
      if (frame.binding.sequence <= sequence) return fail('stale-choice');
      invalidateResourceOptimizationContext(resourceOptimizationRunContext(operations.get(currentOperation)!.run));
      currentOperation = operation;
      sequence = frame.binding.sequence;
    }
    frame.owner = owner;
    if (!resourceOptimizationCheckpoint(resourceOptimizationRunContext(frame.run))) return fail(operationFailure(frame));
    return { ok: true, value: frame };
  };
  const current = (operation: NativeSectionExplorationOperation, frame: OperationFrame): boolean =>
    !cancelled &&
    helpersCurrent() &&
    operation === currentOperation &&
    resourceOptimizationCheckpoint(resourceOptimizationRunContext(frame.run));
  const delivered = <T>(
    operation: NativeSectionExplorationOperation,
    frame: OperationFrame,
    result: ExplorationResult<T>,
  ): ExplorationResult<T> => {
    if (operation !== currentOperation) return fail('stale-choice');
    let reason: ExplorationFailure | undefined;
    try {
      if (cancelled) reason = 'cancelled';
      else if (!helpersCurrent()) reason = 'binding-changed';
      else {
        control.run(frame.run, () => provider.assertCurrent());
        if (!current(operation, frame)) reason = operationFailure(frame);
      }
    } catch (error) {
      if (error instanceof NativeSectionProviderAdmissionFailure) {
        try {
          const status = Object.getOwnPropertyDescriptor(error, 'status')?.value,
            message = Object.getOwnPropertyDescriptor(error, 'message')?.value;
          if ((status === 'unsupported' || status === 'inconclusive') && typeof message === 'string')
            frame.refusal = Object.freeze({ phase: 'delivery', status, reason: message });
        } catch {
          // Historical diagnostics do not participate in delivery.
        }
      }
      reason = !resourceOptimizationCheckpoint(resourceOptimizationRunContext(frame.run))
        ? operationFailure(frame)
        : (error instanceof NativeSectionProviderAdmissionFailure && error.status === 'inconclusive') || isIssuedBudgetFailure(frame, error)
          ? 'capacity'
          : 'binding-changed';
    }
    if (!reason) return result;
    // Installation may already advance the private revision. No failed delivery keeps usable handles.
    if (operation === currentOperation) {
      cancelled = true;
      session.cancel();
    }
    return fail(reason);
  };
  const guarded = async <T>(
    operation: NativeSectionExplorationOperation,
    phase: ResourceOptimizationPhase,
    action: (run: ResourceOptimizationRun) => ExplorationResult<T>,
  ): Promise<ExplorationResult<T>> => {
    const accepted = claim(operation);
    if (!accepted.ok) return accepted;
    try {
      const result = await runResourceOptimizationPhase(resourceOptimizationRunContext(accepted.value.run), phase, () =>
        control.run(accepted.value.run, () => action(accepted.value.run)),
      );
      return delivered(operation, accepted.value, result);
    } catch (error) {
      // A response after its deadline exposes no newly performed facts or ordinary solution.
      // The worker's restore barrier retains the original intent and retries in a fresh session.
      if (operation === currentOperation) {
        cancelled = true;
        session.cancel();
      }
      return fail(operation === currentOperation ? operationFailure(accepted.value, error) : 'stale-choice');
    }
  };

  const job = Object.freeze<NativeSectionExplorationJob>({
    session,
    view: (operation, state, goal) => guarded(operation, 'delivery', () => session.view(state, goal)),
    async advance(operation): Promise<ExplorationResult<View>> {
      const accepted = claim(operation);
      if (!accepted.ok) return accepted;
      if (provider.status !== 'pending') return delivered(operation, accepted.value, session.view());
      if (inFlight) return fail('pending');
      const state = session.view();
      if (!state.ok) return state;
      if (state.value.state !== session.root) return fail('inactive-state');
      const intent = methods[cursor];
      if (!intent) {
        control.finish();
        return delivered(operation, accepted.value, session.advance(0));
      }
      inFlight = true;
      try {
        const query = control.query(control.initial, intent, undefined, accepted.value.run);
        if (query.status !== 'ready') {
          cursor++;
          if (cursor >= methods.length) control.finish(query.reason);
          return delivered(operation, accepted.value, session.advance(0));
        }
        const continuation = await runQualifiedNativeSectionContinuation(accepted.value.run, query.domain);
        if (!current(operation, accepted.value))
          return fail(operation === currentOperation ? operationFailure(accepted.value) : 'stale-choice');
        const before = session.view();
        if (!before.ok) return before;
        if (before.value.state !== session.root) return fail('stale-choice');
        if (continuation.status === 'checked') control.install(query, continuation.program, accepted.value.run);
        cursor++;
        if (cursor >= methods.length) control.finish(continuation.status === 'checked' ? undefined : continuation.reason);
        return delivered(operation, accepted.value, session.advance(0));
      } catch {
        if (operation !== currentOperation) return fail('stale-choice');
        control.finish('native-continuation-incomplete');
        return delivered(
          operation,
          accepted.value,
          resourceOptimizationCheckpoint(resourceOptimizationRunContext(accepted.value.run))
            ? session.advance(0)
            : fail(operationFailure(accepted.value)),
        );
      } finally {
        inFlight = false;
      }
    },
    async acquire(operation, state, goal, originalIntent): Promise<ExplorationResult<View>> {
      const accepted = claim(operation);
      if (!accepted.ok) return accepted;
      if (inFlight) return fail('pending');
      const intent = parseNativeSectionAreaIntent(originalIntent);
      if (!intent) return fail('unsupported-operation');
      const begun = delivery.begin(state, goal, intent);
      if (!begun.ok) return begun;
      inFlight = true;
      try {
        const query = control.query(begun.value.prefix, intent, begun.value.goal, accepted.value.run, begun.value.commitments);
        if (query.status !== 'ready') return fail(query.status === 'inconclusive' ? 'capacity' : 'no-continuation');
        const continuation = await runQualifiedNativeSectionContinuation(accepted.value.run, query.domain);
        if (!current(operation, accepted.value))
          return fail(operation === currentOperation ? operationFailure(accepted.value) : 'stale-choice');
        if (continuation.status !== 'checked') return fail(continuation.status === 'inconclusive' ? 'capacity' : 'no-continuation');
        const result = delivery.accept(begun.value.ticket, (target) => {
          if (
            target.prefix !== begun.value.prefix ||
            target.revision !== begun.value.revision ||
            nativeSectionGoalKey(target.goal) !== nativeSectionGoalKey(begun.value.goal) ||
            stableKey(target.commitments) !== stableKey(begun.value.commitments) ||
            stableKey(target.query) !== stableKey(intent)
          )
            throw Error('Native continuation delivery binding changed');
          control.install(query, continuation.program, accepted.value.run);
        });
        return delivered(operation, accepted.value, result);
      } catch {
        return delivered(
          operation,
          accepted.value,
          fail(operation === currentOperation ? operationFailure(accepted.value) : 'stale-choice'),
        );
      } finally {
        inFlight = false;
      }
    },
    choose: (operation, state, choice) => guarded(operation, 'publication', () => session.choose(state, choice)),
    complete: (operation, state) => guarded(operation, 'publication', () => session.complete(state)),
    backtrack: (operation, state, ancestor) => guarded(operation, 'delivery', () => session.backtrack(state, ancestor)),
    cancel() {
      cancelled = true;
      invalidateResourceOptimizationContext(resourceOptimizationRunContext(operations.get(currentOperation)!.run));
      session.cancel();
    },
  });
  try {
    control.run(initialOperation.run, () => provider.assertCurrent());
  } catch (error) {
    const incomplete =
      !resourceOptimizationCheckpoint(context) ||
      (error instanceof NativeSectionProviderAdmissionFailure && error.status === 'inconclusive');
    job.cancel();
    return incomplete
      ? { status: 'inconclusive', reason: 'Native exploration source delivery did not finish' }
      : { status: 'unsupported', reason: 'input' };
  }
  if (!resourceOptimizationCheckpoint(context) || !helpersCurrent()) {
    job.cancel();
    return { status: 'inconclusive', reason: 'Native exploration source delivery did not finish' };
  }
  return Object.freeze({ status: 'ready', job });
}
