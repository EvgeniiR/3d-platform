import { createExplorationTransport, createExplorationSearchTransport } from './solverRuntimeTransport';
import { stableKey } from '../solve/claim/identity';
import type { ExplorationCompletion, ExplorationFailure, ExplorationLanguage, ExplorationView } from '../solve/exploration/types';
import { probeNativeSectionExploration } from '../solve/exploration/nativeSectionSupport';
import { schoolProofExplorationHint } from './explorationAvailability';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import { captureNativeExplorationProgress } from './solutionProgressIntent';
import {
  RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
  type NativeSectionOptimizationRequest,
  type ResourceOptimizationView,
} from '../solve/runtime/resourceOptimizationTypes';
import type { SchoolProofSearchJob, SchoolProofTransfer } from '../solve/exploration/schoolProofSearchTypes';
import type {
  ExplorationClientRequest,
  ExplorationCommand,
  ExplorationResponse,
  ExplorationSearchCommand,
  ExplorationSearchControlCommand,
  ExplorationSearchResponse,
  ExplorationReplayAction,
  ExplorationUnsupportedReason,
  ExplorationSessionOperation,
  ExplorationCommandBudget,
  NativeExplorationRestoreIntent,
  SupportedExplorationLanguage,
  SupportedExplorationView,
  SupportedExplorationCompletion,
} from './explorationProtocol';
import type { SchoolProofExplorationLanguage } from '../solve/exploration/schoolProofLanguage';
import { stepBackTarget } from './explorationChain';

/** The profile served by the synchronous worker session; the native language runs through its own async facade. */
const SYNCHRONOUS_PROFILE: SchoolProofExplorationLanguage['profile'] = 'checked-school-proof-v1';

export interface ExplorationSnapshot<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly key: string | null;
  readonly status: 'idle' | 'candidate' | 'checking' | 'supported' | 'unsupported' | 'cancelled' | 'error';
  readonly busy: boolean;
  readonly restoring: boolean;
  readonly view: ExplorationView<L> | null;
  readonly root: string | null;
  readonly completion: ExplorationCompletion<L> | null;
  readonly restoredSelection: SupportedExplorationCompletion | null;
  readonly error: string | null;
  readonly rejection: ExplorationFailure | null;
  /**
   * The search for further ways of the active path: it runs while resources allow, the teacher can stop it, and it ends
   * having shown every way it could find.
   */
  readonly search: 'idle' | 'running' | 'stopped' | 'exhausted';
  readonly searchStop?: 'not-started' | 'ceiling' | 'generator-limit' | 'error';
  /** The ways the search added at the shown goal since the teacher arrived at the shown state. */
  readonly searchFound: number;
  /** The ways of the shown goal added since the teacher's last command: the display marks them new. */
  readonly searchNew: readonly string[];
  /** `found` once the search has stopped or ended having added ways at the shown goal. */
  readonly searchOutcome: 'none' | 'found';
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

export interface ExplorationSearchWorker {
  onmessage: ((event: MessageEvent<ExplorationSearchResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(command: ExplorationSearchCommand | ExplorationSearchControlCommand): void;
  terminate(): void;
}

export const idleExploration = <L extends ExplorationLanguage = ExplorationLanguage>(): ExplorationSnapshot<L> => ({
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
  search: 'idle',
  searchFound: 0,
  searchNew: [],
  searchOutcome: 'none',
  unsupported: null,
  optimization: null,
  optimizationPublished: null,
  optimizationPending: false,
  optimizationStop: null,
});

type Operation = ExplorationSessionOperation;

export interface ExplorationRestoreIntent {
  readonly argument?: import('../solve/argumentSelection/types').StoredArgumentIntent;
  /** The stored language; a session of another language never satisfies this intent. */
  readonly profile?: SchoolProofExplorationLanguage['profile'];
  readonly history: readonly ExplorationReplayAction[];
  readonly activeGoal?: SchoolProofExplorationLanguage['goal'];
  readonly selected?: import('./solutionProgressTypes').StoredSchoolProofExplorationProgress;
}
export type SavedExplorationIntent = ExplorationRestoreIntent | NativeExplorationRestoreIntent;

/**
 * One source-bound session per workspace. Leaving a busy worker terminates real work;
 * retries re-admit and re-perform the checked prefix rather than trusting a serialized view.
 */
export function createExplorationService(
  createWorker: () => ExplorationWorker = createExplorationTransport,
  host: { readonly now?: () => number; readonly createSearchWorker?: () => ExplorationSearchWorker } = {},
) {
  let snapshot = idleExploration<SupportedExplorationLanguage>();
  let request: ExplorationClientRequest | null = null;
  let worker: ExplorationWorker | null = null;
  let transportView: SupportedExplorationView | null = null;
  let pendingRestoreIntent: ExplorationRestoreIntent | null = null;
  let pendingNativeRestoreIntent: NativeExplorationRestoreIntent | null = null;
  /** Which worker path the bound request takes; decided by the shape probes at binding. */
  let mode: 'native' | 'synchronous' | null = null;
  let epoch = 0;
  let sequence = 0;
  let disposed = false;
  const now = host.now ?? (() => performance.timeOrigin + performance.now());
  const createSearchWorker = host.createSearchWorker ?? createExplorationSearchTransport;

  // Further search owns an independently cancellable transport channel; migrated geometry shares the source's
  // mathematical worker realm. Findings return as plain data in small batches for fresh session checks.
  interface SearchRecord {
    /** The next wave to run and the consecutive waves before it that added no method choice. */
    wave: number;
    quiet: number;
    phase: 'running' | 'stopped' | 'exhausted';
    stop?: ExplorationSnapshot['searchStop'];
  }
  /** Proofs per adoption command: a teacher's move can wait only behind this many re-checks. */
  const ADOPTION_BATCH = 4;
  let searchWorker: ExplorationSearchWorker | null = null;
  let searchJob = 0;
  let searchPaused = false;
  let searchBinding: ExplorationSearchControlCommand | null = null;
  /** The state of the path being searched, its latest search specification, and what each searched path has reached. */
  let searchState: string | null = null;
  let searchContext: string | null = null;
  let searchSpec: SchoolProofSearchJob | null = null;
  const records = new Map<string, SearchRecord>();
  let backlog: { readonly state: string; readonly job: number; readonly proofs: readonly SchoolProofTransfer[] }[] = [];
  let adopting = false;
  /** A teacher's operation that arrived while a batch was being adopted; it follows the batch. */
  let deferred: Operation | null = null;
  let surfaceOpen = false;
  let tabVisible = true;
  let optimizationTimer: ReturnType<typeof setTimeout> | undefined;
  let commandDeadline: number | null = null;
  let lastOptimization: Omit<OptimizationRun, 'deadlineAt'> | null = null;
  const listeners = new Set<() => void>();
  // The ways seen at each goal of each state the teacher has visited. The first sight of a goal is what the teacher
  // starts from; every way that appears afterwards was found by the search.
  interface GoalWays {
    readonly seen: Set<string>;
    readonly found: Set<string>;
    fresh: Set<string>;
  }
  const waysSeen = new Map<string, GoalWays>();
  const observeWays = (view: SupportedExplorationView | null) => {
    if (!view?.activeGoal) return undefined;
    const ways = view.choices.filter((choice) => choice.kind === 'choose-method').map((choice) => choice.way);
    if (!ways.length) return undefined;
    const key = `${view.state.id}|${view.activeGoal.id}`;
    let record = waysSeen.get(key);
    if (!record) waysSeen.set(key, (record = { seen: new Set(ways), found: new Set(), fresh: new Set() }));
    for (const way of ways)
      if (!record.seen.has(way)) {
        record.seen.add(way);
        record.found.add(way);
        record.fresh.add(way);
      }
    return record;
  };
  const NO_WAYS: readonly string[] = [];
  const publish = (next: ExplorationSnapshot<SupportedExplorationLanguage>) => {
    const record = observeWays(next.view);
    const found = record?.found.size ?? 0;
    snapshot = {
      ...next,
      searchStop: recordOf()?.stop,
      searchFound: found,
      searchNew: record && record.fresh.size ? [...record.fresh] : NO_WAYS,
      searchOutcome: found > 0 && (next.search === 'exhausted' || next.search === 'stopped') ? 'found' : 'none',
    };
    listeners.forEach((listener) => listener());
  };
  /** Discards an obsolete source/path frontier; a user pause keeps the worker instead. */
  const haltSearch = () => {
    if (searchWorker) {
      searchWorker.onmessage = null;
      searchWorker.onerror = null;
      searchWorker.onmessageerror = null;
      searchWorker.terminate();
    }
    searchWorker = null;
    searchBinding = null;
    searchPaused = false;
  };
  const pauseSearch = () => {
    if (!searchWorker || !searchBinding || searchPaused) return;
    searchPaused = true;
    searchWorker.postMessage({ ...searchBinding, type: 'pause' });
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
    haltSearch();
    backlog = [];
    adopting = false;
    deferred = null;
    records.clear();
    waysSeen.clear();
    searchState = null;
    searchContext = null;
    searchSpec = null;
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
      search: 'idle',
      error: error instanceof Error ? error.message : String(error),
      optimizationPending: false,
      optimizationStop: optimizing ? finiteStop : snapshot.optimizationStop,
    });
  };
  const native = () => mode === 'native' && lastOptimization === null;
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
    // A way is new until the teacher next acts.
    for (const record of waysSeen.values()) record.fresh = new Set();
    if (adopting) {
      // The session is re-checking a batch of found proofs; the operation follows it at once.
      deferred = operation;
      publish({ ...snapshot, busy: true, error: null, rejection: null, ...(operation.type === 'complete' ? {} : { completion: null }) });
      return true;
    }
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
    publish({
      ...snapshot,
      busy: true,
      error: null,
      rejection: null,
      ...(operation.type === 'complete' ? {} : { completion: null }),
    });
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
  /** The state a completion was last asked for: a refusal is not asked again for the same state. */
  let completionAsked: string | null = null;
  /**
   * A proved root leaves nothing to fill in, so the argument is completed at once and the answer is shown without a
   * further press. A teacher who returns to the path after presenting it keeps the completion.
   */
  const autoComplete = () => {
    const view = snapshot.view;
    if (
      !view ||
      view.status !== 'complete' ||
      view.outline?.nodes.some((node) => node.goal.id === view.activeGoal?.id && node.status === 'proved') ||
      snapshot.completion ||
      snapshot.status !== 'supported' ||
      snapshot.busy ||
      snapshot.restoring ||
      completionAsked === view.state.id
    )
      return;
    completionAsked = view.state.id;
    send({ type: 'complete', state: view.state.id });
  };
  const wanted = () => tabVisible && (surfaceOpen || snapshot.restoring);
  const recordOf = () => (searchContext === null ? undefined : records.get(searchContext));
  /** What the card shows of the search: it keeps looking until the last found batch is adopted. */
  const shownSearch = (): ExplorationSnapshot['search'] => {
    const record = recordOf();
    if (!record || !searchSpec) return 'idle';
    if (record.phase === 'exhausted' && (adopting || backlog.length || deferred)) return 'running';
    return record.phase;
  };
  /** A path and a focused replacement goal own separate bounded searches; adoption does not reset their progress. */
  const trackSearch = (stateId: string, spec: SchoolProofSearchJob | null | undefined): ExplorationSnapshot['search'] => {
    if (mode !== 'synchronous') return 'idle';
    searchSpec = spec ?? null;
    if (!spec) {
      haltSearch();
      backlog = [];
      searchState = null;
      searchContext = null;
      return 'idle';
    }
    const context = stableKey({ state: stateId, replacement: spec.replacement ?? null });
    if (searchContext !== context) {
      // A path change ends the search of the old path; what it found for it is stale.
      haltSearch();
      backlog = [];
      searchState = stateId;
      searchContext = context;
      if (!records.has(context))
        records.set(context, {
          wave: 1,
          quiet: 0,
          phase: snapshot.restoring ? 'running' : 'stopped',
          ...(snapshot.restoring ? {} : { stop: 'not-started' }),
        });
    }
    return shownSearch();
  };
  /** A saved path waits for its choice to be found; a search that ends without it leaves the path stale, still saved. */
  const refreshSearch = () => {
    if (disposed) return;
    const record = recordOf();
    if (snapshot.restoring && record && record.phase !== 'running' && !adopting && !backlog.length && !deferred) {
      haltSearch();
      publish({
        ...snapshot,
        status: 'error',
        busy: false,
        restoring: false,
        rejection: 'no-continuation',
        completion: null,
        search: 'idle',
      });
      return;
    }
    const shown = shownSearch();
    if (shown !== snapshot.search || record?.stop !== snapshot.searchStop) publish({ ...snapshot, search: shown });
  };
  /** Sends the next found batch to the session when it is free for it. */
  const flushBacklog = () => {
    const active = transportView?.state.id;
    backlog = backlog.filter((item) => item.state === active);
    if (adopting || snapshot.busy || !backlog.length || !worker || !request || !transportView || snapshot.status !== 'supported') return;
    const next = backlog.shift()!;
    adopting = true;
    try {
      worker.postMessage({
        key: request.key,
        epoch,
        sequence: ++sequence,
        session: transportView.binding.session,
        type: 'adopt',
        state: next.state,
        job: next.job,
        proofs: next.proofs,
      });
    } catch (error) {
      fail(error);
    }
  };
  const onSearchMessage = (data: ExplorationSearchResponse, record: SearchRecord, state: string) => {
    if (data.type === 'wave') {
      record.wave = data.wave;
      record.quiet = data.quiet;
      for (let at = 0; at < data.found.length; at += ADOPTION_BATCH)
        backlog.push({ state, job: data.job, proofs: data.found.slice(at, at + ADOPTION_BATCH) });
      flushBacklog();
      return;
    }
    // A resource pause retains its pending producer; a completed or failed producer releases its worker.
    if (data.type === 'finished') {
      record.wave = data.wave;
      record.quiet = data.quiet;
    }
    if (data.type === 'finished' && data.end === 'ceiling') pauseSearch();
    else haltSearch();
    record.phase = data.type === 'finished' && data.end === 'exhausted' ? 'exhausted' : 'stopped';
    record.stop = data.type === 'finished' && data.end !== 'exhausted' ? data.end : data.type === 'error' ? 'error' : undefined;
    refreshSearch();
  };
  /** Starts, or resumes where it was left, the search of the active path when it is wanted and nothing runs. */
  const maybeSearch = () => {
    const record = recordOf();
    if (disposed || !record || record.phase !== 'running' || !searchSpec || searchState === null) return;
    if (!wanted()) {
      pauseSearch();
      return;
    }
    if (!request || !transportView || snapshot.status !== 'supported') return;
    if (searchWorker) {
      if (searchPaused && searchBinding) {
        searchPaused = false;
        searchWorker.postMessage({ ...searchBinding, type: 'resume' });
      }
      return;
    }
    const original = request,
      generation = epoch,
      job = ++searchJob,
      state = searchState,
      context = searchContext;
    let created: ExplorationSearchWorker;
    try {
      created = createSearchWorker();
    } catch {
      record.phase = 'stopped';
      record.stop = 'error';
      refreshSearch();
      return;
    }
    searchWorker = created;
    searchBinding = { type: 'pause', key: original.key, epoch: generation, job };
    const current = () =>
      !disposed &&
      searchWorker === created &&
      request === original &&
      epoch === generation &&
      searchState === state &&
      searchContext === context;
    const ended = () => {
      if (!current()) return;
      haltSearch();
      record.phase = 'stopped';
      record.stop = 'error';
      refreshSearch();
    };
    created.onmessage = ({ data }) => {
      if (current() && data.key === original.key && data.epoch === generation && data.job === job) onSearchMessage(data, record, state);
    };
    created.onerror = ended;
    created.onmessageerror = ended;
    try {
      created.postMessage({
        type: 'search',
        key: original.key,
        epoch: generation,
        job,
        request: original,
        spec: searchSpec,
        wave: record.wave,
        quiet: record.quiet,
      });
    } catch {
      ended();
    }
  };
  /** After any response of the session: the deferred operation first, then the next found batch, then the search itself. */
  const continueSearching = () => {
    if (deferred) {
      const next = deferred;
      deferred = null;
      publish({ ...snapshot, busy: false });
      send(next);
    }
    flushBacklog();
    maybeSearch();
    refreshSearch();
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
    const synchronousView =
      snapshot.view && snapshot.view.binding.profile === SYNCHRONOUS_PROFILE
        ? (snapshot.view as ExplorationView<SchoolProofExplorationLanguage>)
        : null;
    const prefix =
      finite || nativeRestore
        ? undefined
        : (saved?.history ?? (resume ? synchronousView?.history.map(({ kind, target, action }) => ({ kind, target, action })) : undefined));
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
              selected: saved?.selected,
              ...(saved?.argument ? { argument: saved.argument } : {}),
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
      search: 'idle',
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
              fail('Native exploration returned a synchronous session response');
              return;
            }
            const binding = data.view.binding;
            if (
              binding.profile !== SYNCHRONOUS_PROFILE ||
              (pendingRestoreIntent?.profile && binding.profile !== pendingRestoreIntent.profile) ||
              binding.locale !== original.locale ||
              (transportView &&
                (binding.profile !== transportView.binding.profile ||
                  binding.session !== transportView.binding.session ||
                  binding.epoch !== transportView.binding.epoch))
            ) {
              fail('Exploration response does not belong to this session');
              return;
            }
            if (data.restoredSelection && (data.restoring || stableKey(data.restoredSelection.binding) !== stableKey(binding))) {
              fail('Selected argument does not belong to this session');
              return;
            }
            transportView = data.view;
            if (!data.restoring) pendingRestoreIntent = null;
            adopting = false;
            const search = trackSearch(data.view.state.id, data.search ?? null);
            publish({
              ...snapshot,
              status: 'supported',
              busy: false,
              restoring: data.restoring,
              restoredSelection: data.restoredSelection ?? snapshot.restoredSelection,
              view: data.restoring && snapshot.view ? snapshot.view : data.view,
              root: data.root ?? (data.view.history.length === 0 ? data.view.state.id : snapshot.root),
              completion: null,
              rejection: null,
              search,
            });
            continueSearching();
            autoComplete();
            break;
          }
          case 'adopted': {
            if (nativeRestore || !transportView) {
              fail('Native exploration returned a synchronous session response');
              return;
            }
            adopting = false;
            const record = recordOf();
            if (data.saturated && record) {
              // The receiving session is full; keep the source-bound frontier paused until its context is discarded.
              record.phase = 'stopped';
              record.stop = 'ceiling';
              pauseSearch();
              backlog = [];
            }
            let search = snapshot.search;
            if (!data.stale && data.view) {
              const binding = data.view.binding;
              if (
                binding.profile !== transportView.binding.profile ||
                binding.session !== transportView.binding.session ||
                binding.epoch !== transportView.binding.epoch ||
                binding.locale !== original.locale
              ) {
                fail('Exploration response does not belong to this session');
                return;
              }
              if (data.restoredSelection && (data.restoring || stableKey(data.restoredSelection.binding) !== stableKey(binding))) {
                fail('Selected argument does not belong to this session');
                return;
              }
              transportView = data.view;
              if (!data.restoring) pendingRestoreIntent = null;
              search = trackSearch(data.view.state.id, data.search ?? null);
              publish({
                ...snapshot,
                restoring: data.restoring,
                restoredSelection: data.restoredSelection ?? snapshot.restoredSelection,
                view: data.restoring && snapshot.view ? snapshot.view : data.view,
                search,
              });
            }
            continueSearching();
            autoComplete();
            break;
          }
          case 'completed': {
            if (nativeRestore) {
              fail('Native exploration returned a synchronous completion');
              return;
            }
            if (
              !transportView ||
              data.completion.binding.profile !== transportView.binding.profile ||
              data.completion.binding.profile !== SYNCHRONOUS_PROFILE ||
              data.completion.binding.session !== transportView.binding.session ||
              data.completion.binding.epoch !== transportView.binding.epoch ||
              data.completion.binding.locale !== original.locale
            ) {
              fail('Completed argument does not belong to this session');
              return;
            }
            transportView = data.view;
            adopting = false;
            const search = trackSearch(data.view.state.id, data.search ?? null);
            publish({
              ...snapshot,
              busy: false,
              restoring: false,
              view: data.view,
              completion: data.completion,
              rejection: null,
              search,
            });
            continueSearching();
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
            autoComplete();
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
              root: data.root ?? (data.view.history.length === 0 ? data.view.state.id : snapshot.root),
              restoredSelection: data.selected,
              rejection: null,
            });
            autoComplete();
            break;
          }
          case 'unsupported':
            stop();
            // The native entry recognises a section question by its shape and may still refuse the source: the
            // generic provider then answers it, unless the saved path to restore is a native one.
            if (mode === 'native' && !pendingNativeRestoreIntent && schoolProofExplorationHint(original).status === 'candidate') {
              mode = 'synchronous';
              start();
              break;
            }
            publish({ ...idleExploration(), key: original.key, status: 'unsupported', unsupported: data.reason });
            break;
          case 'rejected': {
            clearDeadline();
            adopting = false;
            deferred = null;
            if (snapshot.restoring) {
              haltSearch();
              backlog = [];
            }
            publish({
              ...snapshot,
              status: snapshot.restoring ? 'error' : snapshot.status,
              busy: false,
              restoring: false,
              rejection: data.reason,
              completion: null,
              ...(snapshot.restoring ? { search: 'idle' as const } : {}),
            });
            break;
          }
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
  /** Native cube/box sections first; any other synthetic task is a candidate for the generic provider. */
  const candidate = () => {
    if (!request) return;
    const nativeHint = probeNativeSectionExploration(request);
    const hint = nativeHint.status === 'candidate' ? nativeHint : schoolProofExplorationHint(request);
    mode = nativeHint.status === 'candidate' ? 'native' : hint.status === 'candidate' ? 'synchronous' : null;
    publish({
      ...idleExploration<SupportedExplorationLanguage>(),
      key: request.key,
      status: hint.status === 'candidate' ? 'candidate' : 'unsupported',
      // A section the native probe refused keeps its more specific reason.
      unsupported:
        hint.status === 'unsupported'
          ? request.kind === 'section' && nativeHint.status === 'unsupported'
            ? nativeHint.reason
            : hint.reason
          : null,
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

  const cancel = () => {
    stop();
    publish({
      ...snapshot,
      status: 'cancelled',
      busy: false,
      restoring: false,
      completion: null,
      error: null,
      rejection: null,
      search: 'idle',
      optimizationPending: false,
      optimizationStop: snapshot.optimizationPending ? 'cancelled' : snapshot.optimizationStop,
    });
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
      const schoolSaved = saved && !('kind' in saved) ? saved : undefined;
      pendingRestoreIntent = schoolSaved ? structuredClone(schoolSaved) : null;
      pendingNativeRestoreIntent = nativeSaved ? structuredClone(nativeSaved) : null;
      if (!request) {
        mode = null;
        publish(idleExploration());
        return;
      }
      candidate();
      if (snapshot.status !== 'candidate') return;
      // A saved intent of the other language is never replayed by this request's provider.
      if ((mode === 'native' && schoolSaved) || (mode === 'synchronous' && nativeSaved))
        publish({ ...snapshot, status: 'unsupported', unsupported: 'profile' });
      else if (nativeSaved) startNative();
      else if (schoolSaved) start(false, schoolSaved);
    },
    optimizeSection,
    prepare() {
      if (snapshot.status !== 'candidate') return;
      if (mode === 'native') startNative();
      else start();
    },
    advance() {
      return send({ type: 'advance' });
    },
    /** The teacher stops the search of the active path; the ways already shown stay. */
    stopSearch() {
      if (snapshot.restoring) {
        cancel();
        return true;
      }
      const record = recordOf();
      if (!record || record.phase !== 'running') return false;
      record.phase = 'stopped';
      record.stop = undefined;
      pauseSearch();
      refreshSearch();
      return true;
    },
    /** The teacher lets a stopped search go on from where it stopped. */
    resumeSearch() {
      const record = recordOf();
      if (!record || record.phase !== 'stopped' || (record.stop && record.stop !== 'not-started')) return false;
      record.phase = 'running';
      record.stop = undefined;
      maybeSearch();
      refreshSearch();
      return true;
    },
    /**
     * Whether the surface is open and the tab visible. The search runs while the teacher is looking and, for a saved path
     * that is still being restored, while the tab is visible; it pauses otherwise and resumes where it was left.
     */
    attend(open: boolean, visible: boolean) {
      surfaceOpen = open;
      tabVisible = visible;
      if (!wanted()) pauseSearch();
      else maybeSearch();
    },
    focus(goal: string) {
      return snapshot.view ? send({ type: 'focus', state: snapshot.view.state.id, goal }) : false;
    },
    /** `through: 'perform'` also writes the step down when the method chosen leaves only that step to do. */
    choose(choice: string, options: { readonly through?: 'perform' } = {}) {
      return snapshot.view
        ? send({ type: 'choose', state: snapshot.view.state.id, choice, ...(options.through ? { through: options.through } : {}) })
        : false;
    },
    /** Takes every move that needs no decision, up to the next choice between ways, the end or a refusal. */
    forced() {
      return snapshot.view ? send({ type: 'forced', state: snapshot.view.state.id }) : false;
    },
    /** Undoes the last event, or the pair of events one press made. */
    stepBack() {
      const target = snapshot.view ? stepBackTarget(snapshot.view.history, snapshot.root) : null;
      return target ? send({ type: 'backtrack', state: snapshot.view!.state.id, ancestor: target }) : false;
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
      // A path whose root is proved always has its argument ready.
      completionAsked = null;
      autoComplete();
    },
    /** Closing keeps an idle live session. Busy work cannot publish after the surface leaves. */
    pause() {
      if (snapshot.busy && (snapshot.status !== 'checking' || snapshot.optimizationPending || native() || snapshot.search === 'running')) {
        stop();
        publish({
          ...snapshot,
          status: 'cancelled',
          busy: false,
          restoring: false,
          search: 'idle',
          completion: null,
          optimizationPending: false,
          optimizationStop: snapshot.optimizationPending ? 'cancelled' : snapshot.optimizationStop,
        });
      }
    },
    cancel,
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
      stop();
      lastOptimization = null;
      candidate();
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
