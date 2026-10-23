import type {
  ApqExplorationLanguage,
  ExplorationCompletion,
  ExplorationFailure,
  ExplorationLanguage,
  ExplorationView,
} from '../solve/exploration/types';
import type { ApqQuantity } from '../solve/exploration/apqProjection';
import { probeNativeSectionExploration } from '../solve/exploration/nativeSectionSupport';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import { captureNativeExplorationProgress } from './solutionProgressIntent';
import {
  RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
  type NativeSectionOptimizationRequest,
  type ResourceOptimizationView,
} from '../solve/runtime/resourceOptimizationTypes';
import type {
  ExplorationClientRequest,
  ExplorationCommand,
  ExplorationResponse,
  ExplorationReplayAction,
  ExplorationUnsupportedReason,
  ExplorationClientOperation,
  ExplorationCommandBudget,
  NativeExplorationRestoreIntent,
  SupportedExplorationLanguage,
  SupportedExplorationView,
} from './explorationProtocol';

export interface ExplorationSnapshot<L extends ExplorationLanguage = ApqExplorationLanguage> {
  readonly key: string | null;
  readonly status: 'idle' | 'candidate' | 'checking' | 'supported' | 'unsupported' | 'cancelled' | 'error';
  readonly busy: boolean;
  readonly restoring: boolean;
  readonly view: ExplorationView<L> | null;
  readonly root: string | null;
  readonly completion: ExplorationCompletion<L> | null;
  readonly restoredSelection: ExplorationCompletion<NativeSectionExplorationLanguage> | null;
  readonly error: string | null;
  readonly rejection: ExplorationFailure | null;
  readonly unsupported: ExplorationUnsupportedReason | null;
  readonly optimization: ResourceOptimizationView | null;
  /** An exact original-binding observation, display-only; never a selected proof or reusable receipt. */
  readonly optimizationPublished: ResourceOptimizationView | null;
  readonly optimizationPending: boolean;
  readonly optimizationStop: 'deadline' | 'cancelled' | 'worker-error' | null;
}

export interface SectionOptimizationOptions {
  readonly wallMilliseconds?: number;
  readonly limits?: NativeSectionOptimizationRequest['limits'];
}
interface OptimizationRun {
  readonly wallMilliseconds: number;
  readonly deadlineAt: number;
  readonly limits?: NativeSectionOptimizationRequest['limits'];
}

export interface ExplorationWorker {
  onmessage: ((event: MessageEvent<ExplorationResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(command: ExplorationCommand): void;
  terminate(): void;
}

export const idleExploration = <L extends ExplorationLanguage = ApqExplorationLanguage>(): ExplorationSnapshot<L> => ({
  key: null,
  status: 'idle',
  busy: false,
  restoring: false,
  view: null,
  root: null,
  completion: null,
  restoredSelection: null,
  error: null,
  rejection: null,
  unsupported: null,
  optimization: null,
  optimizationPublished: null,
  optimizationPending: false,
  optimizationStop: null,
});

type Operation = ExplorationClientOperation;

export interface ExplorationRestoreIntent {
  readonly history: readonly ExplorationReplayAction[];
  readonly activeGoal?: ApqQuantity;
}
export type SavedExplorationIntent = ExplorationRestoreIntent | NativeExplorationRestoreIntent;

/**
 * One source-bound session per workspace. Leaving a busy worker terminates real work;
 * retries re-admit and re-perform the checked prefix rather than trusting a serialized view.
 */
export function createExplorationService(
  createWorker: () => ExplorationWorker = () => new Worker(new URL('./explorationWorker.ts', import.meta.url), { type: 'module' }),
  host: { readonly now?: () => number } = {},
) {
  let snapshot = idleExploration<SupportedExplorationLanguage>();
  let request: ExplorationClientRequest | null = null;
  let worker: ExplorationWorker | null = null;
  let transportView: SupportedExplorationView | null = null;
  let pendingRestoreIntent: ExplorationRestoreIntent | null = null;
  let pendingNativeRestoreIntent: NativeExplorationRestoreIntent | null = null;
  let epoch = 0;
  let sequence = 0;
  let disposed = false;
  const now = host.now ?? (() => performance.timeOrigin + performance.now());
  let optimizationTimer: ReturnType<typeof setTimeout> | undefined;
  let commandDeadline: number | null = null;
  let lastOptimization: Omit<OptimizationRun, 'deadlineAt'> | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: ExplorationSnapshot<SupportedExplorationLanguage>) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };
  const stop = () => {
    if (optimizationTimer !== undefined) clearTimeout(optimizationTimer);
    optimizationTimer = undefined;
    commandDeadline = null;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
    }
    worker = null;
    transportView = null;
    epoch += 1;
  };
  const fail = (error: unknown, finiteStop: ExplorationSnapshot['optimizationStop'] = 'worker-error') => {
    const optimizing = snapshot.optimizationPending;
    stop();
    publish({
      ...snapshot,
      status: 'error',
      busy: false,
      restoring: false,
      completion: null,
      error: error instanceof Error ? error.message : String(error),
      optimizationPending: false,
      optimizationStop: optimizing ? finiteStop : snapshot.optimizationStop,
    });
  };
  const native = () => request?.kind === 'section' && lastOptimization === null;
  const clearDeadline = () => {
    if (optimizationTimer !== undefined) clearTimeout(optimizationTimer);
    optimizationTimer = undefined;
    commandDeadline = null;
  };
  const expired = () => commandDeadline !== null && now() >= commandDeadline;
  const expire = () => fail('Exploration command exceeded its whole-command deadline', 'deadline');
  const armDeadline = (budget: ExplorationCommandBudget, original: ExplorationClientRequest, generation: number, serial: number) => {
    clearDeadline();
    commandDeadline = budget.deadlineAt;
    optimizationTimer = setTimeout(
      () => {
        if (!disposed && request === original && epoch === generation && sequence === serial && snapshot.busy) expire();
      },
      Math.max(0, budget.deadlineAt - now()),
    );
  };
  const send = (operation: Operation): boolean => {
    if (disposed || snapshot.busy || !worker || !request || !transportView || snapshot.status !== 'supported') return false;
    if (snapshot.restoring && operation.type !== 'advance') return false;
    const original = request,
      active = worker,
      generation = epoch;
    const envelope = { key: request.key, epoch, sequence: ++sequence, session: transportView.binding.session };
    const budget = native()
      ? {
          wallMilliseconds: RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
          deadlineAt: now() + RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
        }
      : undefined;
    const command: ExplorationCommand = budget ? { ...envelope, type: 'native-action', operation, budget } : { ...operation, ...envelope };
    if (budget) armDeadline(budget, original, generation, command.sequence);
    publish({ ...snapshot, busy: true, error: null, rejection: null, ...(operation.type === 'complete' ? {} : { completion: null }) });
    if (disposed || worker !== active || request !== original || epoch !== generation) return false;
    try {
      if (expired()) {
        expire();
        return false;
      }
      active.postMessage(command);
      if (worker === active && snapshot.busy && expired()) expire();
    } catch (error) {
      fail(error);
    }
    return true;
  };
  const start = (
    resume = false,
    saved?: ExplorationRestoreIntent,
    finite?: OptimizationRun,
    nativeRestore?: { readonly intent?: NativeExplorationRestoreIntent },
  ) => {
    if (!request || disposed) return;
    const original = request;
    saved ??= resume && !finite && !nativeRestore ? (pendingRestoreIntent ?? undefined) : undefined;
    if (saved) pendingRestoreIntent = structuredClone(saved);
    const apqView =
      snapshot.view?.binding.profile === 'regular-tetrahedron-area-subdivision-v1' ? (snapshot.view as ExplorationView) : null;
    const prefix =
      finite || nativeRestore
        ? undefined
        : (saved?.history ?? (resume ? apqView?.history.map(({ kind, target, action }) => ({ kind, target, action })) : undefined));
    const retained =
      finite && snapshot.key === original.key && snapshot.optimizationPublished?.binding.locale === original.locale
        ? snapshot.optimizationPublished
        : null;
    stop();
    const generation = epoch;
    const envelope = { key: original.key, epoch, sequence: ++sequence };
    const nativeBudget: ExplorationCommandBudget | undefined = nativeRestore
      ? {
          wallMilliseconds: RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
          deadlineAt: now() + RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
        }
      : undefined;
    const command: ExplorationCommand =
      nativeRestore && nativeBudget
        ? { ...envelope, type: 'native-create', request: original, budget: nativeBudget, restore: nativeRestore.intent }
        : finite
          ? {
              ...envelope,
              type: 'optimize-section',
              request: {
                binding: { requestKey: original.key, workerEpoch: epoch, sequence, locale: original.locale },
                profile: 'native-box-diagonal-ground-v1',
                kind: 'section',
                input: original.input,
                goalContract: 'unqualified-section-area',
                wallMilliseconds: finite.wallMilliseconds,
                deadlineAt: finite.deadlineAt,
                ...(finite.limits ? { limits: finite.limits } : {}),
              },
            }
          : {
              type: 'create',
              ...envelope,
              request: original,
              resume: prefix,
              focus: saved?.activeGoal,
            };
    if (finite || nativeBudget) {
      pendingRestoreIntent = null;
      armDeadline((nativeBudget ?? finite)!, original, generation, command.sequence);
    }
    if (!finite) {
      lastOptimization = null;
    }
    publish({
      ...(resume ? snapshot : idleExploration()),
      key: original.key,
      status: 'checking',
      busy: true,
      restoring: Boolean(saved || prefix?.length || nativeRestore?.intent),
      completion: null,
      restoredSelection: null,
      error: null,
      rejection: null,
      unsupported: null,
      optimization: null,
      optimizationPublished: retained,
      optimizationPending: Boolean(finite),
      optimizationStop: null,
    });
    if (disposed || request !== original || epoch !== generation) return;
    if (expired()) {
      expire();
      return;
    }
    try {
      const active = createWorker();
      worker = active;
      const current = () => !disposed && worker === active && request === original && epoch === generation;
      active.onmessage = ({ data }) => {
        if (!current() || data.key !== original.key || data.epoch !== generation || data.sequence !== sequence) return;
        if (nativeRestore && !snapshot.busy) return;
        if (expired()) {
          expire();
          return;
        }
        if (finite) {
          if (!snapshot.optimizationPending) return;
          // Timers cannot interrupt the main thread. Delivery must still meet the absolute
          // deadline if response cloning or another event delayed the watchdog callback.
          if (expired()) {
            expire();
            return;
          }
          if (data.type === 'error') {
            fail(data.error);
            return;
          }
          if (data.type !== 'optimization-progress' && data.type !== 'optimization-completed') {
            fail('Finite optimization returned a session response');
            return;
          }
          const binding = data.view.binding;
          if (
            binding.requestKey !== original.key ||
            binding.workerEpoch !== generation ||
            binding.sequence !== command.sequence ||
            binding.locale !== original.locale
          ) {
            fail('Finite optimization response does not belong to this command');
            return;
          }
          const terminal = data.type === 'optimization-completed';
          if (terminal) clearDeadline();
          const invalidated = data.view.sourceObservation === 'invalidated' || data.view.status === 'binding-changed';
          publish({
            ...snapshot,
            status: terminal ? 'idle' : 'checking',
            busy: !terminal,
            optimizationPending: !terminal,
            optimization: data.view,
            optimizationPublished: invalidated ? null : data.view.publication ? data.view : snapshot.optimizationPublished,
          });
          return;
        }
        const nativeViewCurrent = (view: ExplorationView<NativeSectionExplorationLanguage>): boolean =>
          Boolean(
            nativeRestore &&
            view.binding.locale === original.locale &&
            view.binding.profile === 'native-section-area-exploration-v1' &&
            view.capabilities.actions === 'native-section-school-actions-v1' &&
            (!transportView ||
              (view.binding.session === transportView.binding.session && view.binding.epoch === transportView.binding.epoch)),
          );
        switch (data.type) {
          case 'view': {
            if (nativeRestore) {
              fail('Native exploration returned an APQ session response');
              return;
            }
            const binding = data.view.binding;
            if (
              binding.profile !== 'regular-tetrahedron-area-subdivision-v1' ||
              binding.locale !== original.locale ||
              (transportView && (binding.session !== transportView.binding.session || binding.epoch !== transportView.binding.epoch))
            ) {
              fail('Exploration response does not belong to this session');
              return;
            }
            transportView = data.view;
            if (!data.restoring) pendingRestoreIntent = null;
            publish({
              ...snapshot,
              status: 'supported',
              busy: false,
              restoring: data.restoring,
              view: data.restoring && snapshot.view ? snapshot.view : data.view,
              root: data.view.history.length === 0 ? data.view.state.id : snapshot.root,
              completion: null,
              rejection: null,
            });
            break;
          }
          case 'completed': {
            if (nativeRestore) {
              fail('Native exploration returned an APQ completion');
              return;
            }
            if (
              !transportView ||
              data.completion.binding.profile !== 'regular-tetrahedron-area-subdivision-v1' ||
              data.completion.binding.session !== transportView.binding.session ||
              data.completion.binding.epoch !== transportView.binding.epoch ||
              data.completion.binding.locale !== original.locale
            ) {
              fail('Completed argument does not belong to this session');
              return;
            }
            transportView = data.view;
            publish({ ...snapshot, busy: false, restoring: false, view: data.view, completion: data.completion, rejection: null });
            break;
          }
          case 'native-view': {
            if (!nativeViewCurrent(data.view) || (snapshot.root !== null && snapshot.root !== data.root)) {
              fail('Native exploration response does not belong to this session');
              return;
            }
            clearDeadline();
            transportView = data.view;
            publish({ ...snapshot, status: 'supported', busy: false, restoring: false, view: data.view, root: data.root, rejection: null });
            break;
          }
          case 'native-completed': {
            if (
              !nativeViewCurrent(data.view) ||
              data.completion.binding.session !== data.view.binding.session ||
              data.completion.binding.epoch !== data.view.binding.epoch ||
              data.completion.binding.profile !== data.view.binding.profile ||
              data.completion.binding.locale !== original.locale
            ) {
              fail('Completed native argument does not belong to this session');
              return;
            }
            clearDeadline();
            transportView = data.view;
            publish({ ...snapshot, busy: false, restoring: false, view: data.view, completion: data.completion, rejection: null });
            break;
          }
          case 'native-restored': {
            if (
              !nativeViewCurrent(data.view) ||
              !pendingNativeRestoreIntent ||
              Boolean(data.selected) !== Boolean(pendingNativeRestoreIntent.selected) ||
              (data.selected &&
                (data.selected.binding.session !== data.view.binding.session ||
                  data.selected.binding.epoch !== data.view.binding.epoch ||
                  data.selected.binding.profile !== data.view.binding.profile ||
                  data.selected.binding.locale !== original.locale))
            ) {
              fail('Restored native histories do not belong to this session');
              return;
            }
            clearDeadline();
            transportView = data.view;
            pendingNativeRestoreIntent = null;
            publish({
              ...snapshot,
              status: 'supported',
              busy: false,
              restoring: false,
              view: data.view,
              root: data.root,
              restoredSelection: data.selected,
              rejection: null,
            });
            break;
          }
          case 'unsupported':
            stop();
            publish({ ...idleExploration(), key: original.key, status: 'unsupported', unsupported: data.reason });
            break;
          case 'rejected':
            clearDeadline();
            publish({
              ...snapshot,
              status: snapshot.restoring ? 'error' : snapshot.status,
              busy: false,
              restoring: false,
              rejection: data.reason,
              completion: null,
            });
            break;
          case 'error':
            fail(data.error);
            break;
        }
      };
      active.onerror = (event) => {
        if (current()) fail(event.message || 'Exploration worker failed');
      };
      active.onmessageerror = () => {
        if (current()) fail('Exploration response could not be read');
      };
      if (expired()) {
        expire();
        return;
      }
      active.postMessage(command);
      if (current() && snapshot.busy && expired()) expire();
    } catch (error) {
      fail(error);
    }
  };

  const startNative = (resume = false) => {
    const view =
      snapshot.view?.binding.profile === 'native-section-area-exploration-v1'
        ? (snapshot.view as ExplorationView<NativeSectionExplorationLanguage>)
        : null;
    const intent =
      pendingNativeRestoreIntent ??
      (resume && view ? { kind: 'native' as const, active: captureNativeExplorationProgress(view) } : undefined);
    pendingNativeRestoreIntent = intent ? structuredClone(intent) : null;
    start(false, undefined, undefined, { intent: pendingNativeRestoreIntent ?? undefined });
  };
  const candidate = () => {
    if (!request) return;
    const hint = probeNativeSectionExploration(request);
    publish({
      ...idleExploration<SupportedExplorationLanguage>(),
      key: request.key,
      status: hint.status === 'candidate' ? 'candidate' : 'unsupported',
      unsupported: hint.status === 'unsupported' ? hint.reason : null,
    });
  };

  const optimizeSection = (next: ExplorationClientRequest, options: SectionOptimizationOptions = {}): boolean => {
    if (
      disposed ||
      next.kind !== 'section' ||
      next.constraints.method !== 'synthetic' ||
      Object.keys(next.constraints).some((key) => key !== 'method') ||
      next.input.method !== 'synthetic' ||
      next.input.route !== undefined
    )
      return false;
    const sameSource = next.key === request?.key && next.locale === request?.locale;
    // A raw unqualified query cannot erase a chosen goal method or a saved recovery path.
    if (
      sameSource &&
      (snapshot.busy ||
        snapshot.restoring ||
        pendingRestoreIntent ||
        pendingNativeRestoreIntent ||
        snapshot.view?.history.length ||
        snapshot.completion)
    )
      return false;
    const wallMilliseconds = options.wallMilliseconds ?? RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS;
    if (!Number.isFinite(wallMilliseconds) || wallMilliseconds <= 0 || wallMilliseconds > RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS)
      return false;
    // Copying the input and posting it both spend this same whole-command allowance.
    const deadlineAt = now() + wallMilliseconds;
    let ownedRequest: ExplorationClientRequest;
    let limits: NativeSectionOptimizationRequest['limits'];
    try {
      ownedRequest = structuredClone(next);
      limits = options.limits ? structuredClone(options.limits) : undefined;
    } catch {
      return false;
    }
    request = ownedRequest;
    lastOptimization = { wallMilliseconds, ...(limits ? { limits } : {}) };
    start(false, undefined, { ...lastOptimization, deadlineAt });
    return true;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    bind(next: ExplorationClientRequest | null, saved?: SavedExplorationIntent) {
      if (disposed || (next?.key === request?.key && next?.locale === request?.locale)) return;
      stop();
      request = next ? structuredClone(next) : null;
      lastOptimization = null;
      const nativeSaved = saved && 'kind' in saved ? saved : undefined;
      const apqSaved = saved && !('kind' in saved) ? saved : undefined;
      pendingRestoreIntent = apqSaved ? structuredClone(apqSaved) : null;
      pendingNativeRestoreIntent = nativeSaved ? structuredClone(nativeSaved) : null;
      if (request?.kind === 'section') {
        candidate();
        if (apqSaved) publish({ ...snapshot, status: 'unsupported', unsupported: 'profile' });
        else if (snapshot.status === 'candidate' && nativeSaved) startNative();
      } else if (request && nativeSaved)
        publish({ ...idleExploration<SupportedExplorationLanguage>(), key: request.key, status: 'unsupported', unsupported: 'profile' });
      else if (request) start(false, apqSaved);
      else publish(idleExploration());
    },
    optimizeSection,
    prepare() {
      if (snapshot.status === 'candidate') startNative();
    },
    advance() {
      return send({ type: 'advance' });
    },
    focus(goal: string) {
      return snapshot.view ? send({ type: 'focus', state: snapshot.view.state.id, goal }) : false;
    },
    choose(choice: string) {
      return snapshot.view ? send({ type: 'choose', state: snapshot.view.state.id, choice }) : false;
    },
    backtrack(ancestor: string) {
      return snapshot.view ? send({ type: 'backtrack', state: snapshot.view.state.id, ancestor }) : false;
    },
    complete() {
      return snapshot.view ? send({ type: 'complete', state: snapshot.view.state.id }) : false;
    },
    resumePrefix() {
      if (snapshot.status === 'supported' && !snapshot.busy && !snapshot.restoring && snapshot.completion)
        publish({ ...snapshot, completion: null });
    },
    /** Closing keeps an idle live session. Busy work cannot publish after the surface leaves. */
    pause() {
      if (snapshot.busy && (snapshot.status !== 'checking' || snapshot.optimizationPending || native())) {
        stop();
        publish({
          ...snapshot,
          status: 'cancelled',
          busy: false,
          restoring: false,
          completion: null,
          optimizationPending: false,
          optimizationStop: snapshot.optimizationPending ? 'cancelled' : snapshot.optimizationStop,
        });
      }
    },
    cancel() {
      stop();
      publish({
        ...snapshot,
        status: 'cancelled',
        busy: false,
        restoring: false,
        completion: null,
        error: null,
        rejection: null,
        optimizationPending: false,
        optimizationStop: snapshot.optimizationPending ? 'cancelled' : snapshot.optimizationStop,
      });
    },
    retry() {
      if (snapshot.status === 'error' || snapshot.status === 'cancelled' || snapshot.rejection) {
        if (lastOptimization && request) optimizeSection(request, lastOptimization);
        else if (native()) startNative(true);
        else start(true);
      }
    },
    reset() {
      pendingRestoreIntent = null;
      pendingNativeRestoreIntent = null;
      if (native()) {
        stop();
        candidate();
      } else start();
    },
    nextPending: () => transportView?.status === 'pending',
    dispose() {
      disposed = true;
      stop();
      request = null;
      pendingRestoreIntent = null;
      pendingNativeRestoreIntent = null;
      snapshot = idleExploration();
      listeners.clear();
    },
  };
}
