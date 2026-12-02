import { argumentSelectionKey } from '../solve/argumentSelection/codec';
import type { SolutionMethodOption } from '../solve/methods';
import type { SolveOutcome } from '../solve/types';
import type { SolverArgumentResult, SolverCommand, SolverRequest, SolverResponse } from './solverProtocol';

export type { SolverRequest } from './solverProtocol';

export interface SolverSnapshot {
  status: 'idle' | 'pending' | 'ready' | 'error';
  key: string | null;
  outcome: SolveOutcome | null;
  methods: SolutionMethodOption[] | null;
  error: string | null;
  continuing?: boolean;
  argument?: SolverArgumentResult;
}

/** The narrow transport boundary also permits deterministic lifecycle tests. */
export interface SolverWorker {
  onmessage: ((event: MessageEvent<SolverResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(command: SolverCommand): void;
  terminate(): void;
}

const idle = (): SolverSnapshot => ({ status: 'idle', key: null, outcome: null, methods: null, error: null });

/** Owns transport lifetime only: exact mathematics stays in the worker and synchronous core. */
export function createSolverService(
  createWorker: () => SolverWorker = () => new Worker(new URL('./solverWorker.ts', import.meta.url), { type: 'module' }),
) {
  let snapshot = idle();
  let worker: SolverWorker | null = null;
  let workerLocale: SolverRequest['locale'] | null = null;
  let current: SolverRequest | null = null;
  let pending: SolverRequest | null = null;
  let generation = 0;
  let busy = false;
  let selectedReady = false;
  let disposed = false;
  const listeners = new Set<() => void>();

  const publish = (next: SolverSnapshot) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };
  const stop = () => {
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
      worker = null;
    }
    workerLocale = null;
    busy = false;
    selectedReady = false;
  };
  const fail = (error: unknown, failedSnapshot = snapshot) => {
    // A transport failure belongs to the latest requested task, including a queued edit.
    if (pending) current = pending;
    pending = null;
    stop();
    publish({
      ...failedSnapshot,
      status: 'error',
      outcome: null,
      methods: null,
      continuing: false,
      error: error instanceof Error ? error.message : String(error),
    });
  };
  const start = () => {
    if (!current || disposed) return;
    const request = current;
    // Replacing the worker stops synchronous arithmetic; generation checks reject late replies.
    if (busy || workerLocale !== request.locale) stop();
    const id = ++generation;
    selectedReady = false;
    publish({ status: 'pending', key: request.key, outcome: null, methods: null, error: null });
    try {
      const active = worker ?? createWorker();
      worker = active;
      workerLocale = request.locale;
      busy = true;
      const isCurrent = () => !disposed && worker === active && generation === id && current === request;
      active.onmessage = ({ data }) => {
        if (!isCurrent() || data.id !== id || data.key !== request.key) return;
        switch (data.type) {
          case 'selected':
            if (selectedReady) return;
            if (
              request.selection?.kind === 'argument' &&
              (!data.argument || data.argument.selectionKey !== argumentSelectionKey(request.selection.argument))
            )
              return;
            if (request.selection?.kind !== 'argument' && data.argument) return;
            if (pending) {
              promote();
              return;
            }
            selectedReady = true;
            publish({ ...snapshot, status: 'ready', outcome: data.outcome, ...(data.argument ? { argument: data.argument } : {}) });
            break;
          case 'argument-refused':
            if (selectedReady || request.selection?.kind !== 'argument') return;
            if (data.argument.selectionKey && data.argument.selectionKey !== argumentSelectionKey(request.selection.argument)) return;
            if (pending) {
              promote();
              return;
            }
            busy = false;
            selectedReady = true;
            publish({ ...snapshot, status: 'ready', outcome: null, methods: null, argument: data.argument });
            break;
          case 'methods':
            if (!selectedReady) return;
            if (pending) {
              promote();
              return;
            }
            // A published proof stays on the page while its list of methods is decided; a refusal is not final until then.
            busy = data.continuing === true;
            // Availability can refine a refusal's advice, but never publish a
            // different proof after a walkthrough has received its first result.
            publish({
              ...snapshot,
              methods: data.methods,
              continuing: busy && snapshot.outcome?.ok === false,
              outcome: snapshot.outcome && !snapshot.outcome.ok && data.outcome && !data.outcome.ok ? data.outcome : snapshot.outcome,
            });
            break;
          case 'continued':
            if (!selectedReady || request.selection?.kind === 'argument' || !snapshot.outcome || snapshot.outcome.ok) return;
            if (pending) {
              promote();
              return;
            }
            // Availability follows: what the methods list said while the selected solve ran does not describe its result.
            publish({ ...snapshot, status: 'ready', outcome: data.outcome, methods: null, error: null, continuing: false });
            break;
          case 'error':
            fail(data.error);
            break;
        }
      };
      active.onerror = (event) => {
        if (isCurrent()) fail(event.message || 'Solver worker failed');
      };
      active.onmessageerror = () => {
        if (isCurrent()) fail('Solver worker response could not be read');
      };
      active.postMessage({ id, request });
    } catch (error) {
      fail(error);
    }
  };
  const promote = () => {
    if (!pending) return;
    current = pending;
    pending = null;
    start();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    request(request: SolverRequest, policy: 'replace' | 'latest' = 'replace') {
      if (disposed) return;
      if ((pending ?? current)?.key === request.key) {
        if (policy === 'replace' && pending) promote();
        return;
      }
      try {
        // Structured clone preserves exact BigInt rationals and shared references. Retain
        // this detached snapshot for retry; callers may replace their own objects later.
        const detached = structuredClone(request);
        if (policy === 'latest' && busy && !selectedReady) {
          // While following the answer, finish one selected solve while retaining only the
          // newest edit. A pointer stream cannot repeatedly abort a long exact proof.
          pending = detached;
          publish({ status: 'pending', key: request.key, outcome: null, methods: null, error: null });
          return;
        }
        pending = null;
        current = detached;
        start();
      } catch (error) {
        // An uncloneable input has no detached snapshot to retry. Publish its own
        // identity; a subsequent valid request, including this key, can replace it.
        current = null;
        pending = null;
        fail(error, { ...idle(), key: request.key });
      }
    },
    retry() {
      if (snapshot.status === 'error' || (snapshot.argument && snapshot.argument.status !== 'published')) start();
    },
    cancel() {
      if (disposed) return;
      current = null;
      pending = null;
      generation++;
      stop();
      publish(idle());
    },
    dispose() {
      disposed = true;
      current = null;
      pending = null;
      generation++;
      stop();
      listeners.clear();
      snapshot = idle();
    },
  };
}
