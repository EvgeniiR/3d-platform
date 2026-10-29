/** Shared worker leases for the migrated ordinary geometry transport profile. */
import type { AppLocale } from '../i18n/locale';
import type { SolveInput, TaskKind } from '../solve/types';
import type { SolverWorker } from './solverService';
import type { ExplorationWorker, ExplorationSearchWorker } from './explorationService';
import type { ExplorationCommand, ExplorationSearchCommand, ExplorationSearchControlCommand } from './explorationProtocol';
import type { SolverCommand } from './solverProtocol';
import type { SolverRuntimeChannel, SolverRuntimeCommand, SolverRuntimeResponse } from './solverRuntimeProtocol';

export interface RuntimeWorker<Command, Response> {
  onmessage: ((event: MessageEvent<Response>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(command: Command): void;
  terminate(): void;
}
interface Listener {
  readonly channel: SolverRuntimeChannel;
  message(response: SolverRuntimeResponse['response']): void;
  error(event: ErrorEvent): void;
  messageError(event: MessageEvent): void;
}
interface Owner {
  readonly worker: RuntimeWorker<SolverRuntimeCommand, SolverRuntimeResponse>;
  readonly ports: Map<number, Listener>;
  idle?: unknown;
}
export interface SolverRuntimeTransportHost {
  create(locale: AppLocale): RuntimeWorker<SolverRuntimeCommand, SolverRuntimeResponse>;
  schedule(callback: () => void): unknown;
  cancel(timer: unknown): void;
}

/** Only two interface locales can issue owners; idle leases release after a bounded handoff window. */
export function createSolverRuntimeTransport(host: SolverRuntimeTransportHost) {
  const owners = new Map<AppLocale, Owner>();
  let sequence = 0;
  const stop = (locale: AppLocale, owner: Owner) => {
    if (owners.get(locale) !== owner) return;
    if (owner.idle !== undefined) host.cancel(owner.idle);
    owners.delete(locale);
    owner.worker.onmessage = null;
    owner.worker.onerror = null;
    owner.worker.onmessageerror = null;
    owner.worker.terminate();
  };
  const acquire = (locale: AppLocale) => {
    let owner = owners.get(locale);
    if (!owner) {
      owner = { worker: host.create(locale), ports: new Map() };
      owners.set(locale, owner);
      const current = owner;
      owner.worker.onmessage = ({ data }) => {
        if (owners.get(locale) !== current) return;
        const listener = current.ports.get(data.port);
        if (listener?.channel === data.channel) listener.message(data.response);
      };
      owner.worker.onerror = (event) => {
        if (owners.get(locale) !== current) return;
        const listeners = [...current.ports.values()];
        stop(locale, current);
        for (const listener of listeners) listener.error(event);
      };
      owner.worker.onmessageerror = (event) => {
        if (owners.get(locale) !== current) return;
        const listeners = [...current.ports.values()];
        stop(locale, current);
        for (const listener of listeners) listener.messageError(event);
      };
    }
    if (owner.idle !== undefined) host.cancel(owner.idle);
    owner.idle = undefined;
    return owner;
  };
  return {
    lease<Command, Response>(channel: SolverRuntimeChannel, locale: AppLocale): RuntimeWorker<Command, Response> {
      const owner = acquire(locale),
        id = ++sequence;
      let released = false;
      const port: RuntimeWorker<Command, Response> = {
        onmessage: null,
        onerror: null,
        onmessageerror: null,
        postMessage(command) {
          if (released || owners.get(locale) !== owner) throw Error('Solver runtime lease is closed');
          // The channel's typed adapter supplies only its own existing protocol.
          owner.worker.postMessage({ type: 'command', port: id, channel, locale, command } as SolverRuntimeCommand);
        },
        terminate() {
          if (released) return;
          released = true;
          owner.ports.delete(id);
          if (owners.get(locale) !== owner) return;
          owner.worker.postMessage({ type: 'release', port: id });
          if (!owner.ports.size)
            owner.idle = host.schedule(() => {
              if (!owner.ports.size) stop(locale, owner);
            });
        },
      };
      owner.ports.set(id, {
        channel,
        message: (response) => {
          if (!released) port.onmessage?.({ data: response } as MessageEvent<Response>);
        },
        error: (event) => {
          if (!released) port.onerror?.(event);
        },
        messageError: (event) => {
          if (!released) port.onmessageerror?.(event);
        },
      });
      return port;
    },
    dispose() {
      for (const [locale, owner] of owners) stop(locale, owner);
    },
  };
}

const shared = createSolverRuntimeTransport({
  create: () => new Worker(new URL('./solverRuntimeWorker.ts', import.meta.url), { type: 'module' }),
  schedule: (callback) => setTimeout(callback, 30_000),
  cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
});
interface Route {
  readonly channel: SolverRuntimeChannel;
  readonly locale: AppLocale;
}
/** This transport classification grants no semantic capability or checked-source authority. */
function geometryProfile(kind: TaskKind, _input: SolveInput, _method?: string): boolean {
  return !kind.startsWith('construct-');
}
function routedWorker<Command, Response>(
  initial: (command: Command) => Route | false | undefined,
  dedicated: () => RuntimeWorker<Command, Response>,
): RuntimeWorker<Command, Response> {
  let backend: RuntimeWorker<Command, Response> | undefined;
  let route: Route | false | undefined;
  let closed = false;
  const port: RuntimeWorker<Command, Response> = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage(command) {
      if (closed) throw Error('Solver transport is closed');
      const next = initial(command);
      if (!backend || (next !== undefined && JSON.stringify(next) !== JSON.stringify(route))) {
        backend?.terminate();
        route = next ?? false;
        backend = route ? shared.lease(route.channel, route.locale) : dedicated();
        const owned = backend;
        backend.onmessage = (event) => {
          if (!closed && backend === owned) port.onmessage?.(event);
        };
        backend.onerror = (event) => {
          if (!closed && backend === owned) port.onerror?.(event);
        };
        backend.onmessageerror = (event) => {
          if (!closed && backend === owned) port.onmessageerror?.(event);
        };
      }
      backend.postMessage(command);
    },
    terminate() {
      closed = true;
      backend?.terminate();
      backend = undefined;
    },
  };
  return port;
}
export function createSolverTransport(): SolverWorker {
  return routedWorker<SolverCommand, Parameters<NonNullable<SolverWorker['onmessage']>>[0]['data']>(
    (command) =>
      geometryProfile(command.request.kind, command.request.input) ? { channel: 'solver', locale: command.request.locale } : false,
    () => new Worker(new URL('./solverWorker.ts', import.meta.url), { type: 'module' }),
  );
}
export function createExplorationTransport(): ExplorationWorker {
  return routedWorker<ExplorationCommand, Parameters<NonNullable<ExplorationWorker['onmessage']>>[0]['data']>(
    (command) => {
      if (command.type === 'create')
        return geometryProfile(command.request.kind, command.request.input, command.request.constraints?.method)
          ? { channel: 'exploration', locale: command.request.locale }
          : false;
      if (command.type === 'native-create' || command.type === 'optimize-section') return false;
      return undefined;
    },
    () => new Worker(new URL('./explorationWorker.ts', import.meta.url), { type: 'module' }),
  );
}
export function createExplorationSearchTransport(): ExplorationSearchWorker {
  return routedWorker<
    ExplorationSearchCommand | ExplorationSearchControlCommand,
    Parameters<NonNullable<ExplorationSearchWorker['onmessage']>>[0]['data']
  >(
    (command) =>
      command.type !== 'search'
        ? undefined
        : geometryProfile(command.request.kind, command.request.input, command.request.constraints?.method)
          ? { channel: 'search', locale: command.request.locale }
          : false,
    () => new Worker(new URL('./explorationSearchWorker.ts', import.meta.url), { type: 'module' }),
  );
}
