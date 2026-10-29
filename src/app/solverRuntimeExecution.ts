/** One worker realm owns the quick solve, worksheet commands and resumed mathematical search. */
import type { AppLocale } from '../i18n/locale';
import type { SolverCommand, SolverResponse } from './solverProtocol';
import type {
  ExplorationSessionCommand,
  ExplorationResponse,
  ExplorationSearchCommand,
  ExplorationSearchControlCommand,
  ExplorationSearchResponse,
} from './explorationProtocol';
import type { SolverRuntimeCommand, SolverRuntimeResponse, SolverRuntimeChannel } from './solverRuntimeProtocol';

export interface SolverRuntimeExecutors {
  readonly createSolver: () => (command: SolverCommand, publish: (response: SolverResponse) => void) => void;
  readonly createExploration: () => (command: ExplorationSessionCommand) => ExplorationResponse;
  readonly createSearch: (
    command: ExplorationSearchCommand,
    publish: (response: ExplorationSearchResponse) => void,
  ) => { advance(): boolean };
}
export interface SolverRuntimeHost {
  /** Locale is installed before the first import of translated solver metadata. */
  load(locale: AppLocale): Promise<SolverRuntimeExecutors>;
  post(response: SolverRuntimeResponse): void;
  schedule(callback: () => void): unknown;
  cancel(timer: unknown): void;
}
interface Port {
  readonly channel: SolverRuntimeChannel;
  serial: Promise<void>;
  revision: number;
  binding?: ExplorationSearchCommand;
  execution?: { advance(): boolean };
  timer?: unknown;
  paused: boolean;
  solver?: ReturnType<SolverRuntimeExecutors['createSolver']>;
  exploration?: ReturnType<SolverRuntimeExecutors['createExploration']>;
}

/** Release invalidates only its transport lease; source-owned arenas survive in the issuing realm. */
export function createSolverRuntimeExecution(host: SolverRuntimeHost) {
  const ports = new Map<number, Port>();
  let locale: AppLocale | undefined;
  let loading: Promise<SolverRuntimeExecutors> | undefined;
  const current = (id: number, port: Port) => ports.get(id) === port;
  const cancel = (port: Port) => {
    if (port.timer !== undefined) host.cancel(port.timer);
    port.timer = undefined;
  };
  const schedule = (id: number, port: Port) => {
    if (!current(id, port) || port.paused || !port.execution || port.timer !== undefined) return;
    const revision = port.revision;
    const timer = host.schedule(() => {
      if (!current(id, port) || port.timer !== timer || port.paused || revision !== port.revision) return;
      port.timer = undefined;
      if (port.execution?.advance()) schedule(id, port);
      else port.execution = undefined;
    });
    port.timer = timer;
  };
  const control = (id: number, port: Port, command: ExplorationSearchControlCommand) => {
    const binding = port.binding;
    if (!binding || binding.key !== command.key || binding.epoch !== command.epoch || binding.job !== command.job) return;
    port.paused = command.type === 'pause';
    if (port.paused) cancel(port);
    else schedule(id, port);
  };
  return {
    async handle(envelope: SolverRuntimeCommand): Promise<void> {
      const id = envelope.port;
      if (!Number.isSafeInteger(id) || id < 1) throw Error('Invalid solver runtime port');
      if (envelope.type === 'release') {
        const port = ports.get(id);
        if (port) {
          cancel(port);
          port.revision++;
          ports.delete(id);
        }
        return;
      }
      if (locale && envelope.locale !== locale) throw Error('Solver runtime locale changed');
      locale ??= envelope.locale;
      let port = ports.get(id);
      if (port && port.channel !== envelope.channel) throw Error('Solver runtime channel changed');
      if (!port) {
        if (ports.size >= 32) throw Error('Solver runtime port capacity');
        port = { channel: envelope.channel, serial: Promise.resolve(), revision: 0, paused: false };
        ports.set(id, port);
      }
      const owned = port;
      if (envelope.channel === 'search' && envelope.command.type !== 'search') {
        control(id, owned, envelope.command);
        return;
      }
      // Record a search's binding before loading: pause/release can arrive while modules load.
      if (envelope.channel === 'search' && envelope.command.type === 'search') {
        cancel(owned);
        owned.revision++;
        owned.execution = undefined;
        owned.binding = envelope.command;
        owned.paused = false;
      }
      const revision = owned.revision;
      loading ??= host.load(locale);
      const execute = async () => {
        const executors = await loading!;
        if (!current(id, owned) || revision !== owned.revision) return;
        if (envelope.channel === 'solver') {
          const executeSolver = owned.solver ?? (owned.solver = executors.createSolver());
          executeSolver(envelope.command, (response) => {
            if (current(id, owned)) host.post({ port: id, channel: 'solver', response });
          });
        } else if (envelope.channel === 'exploration') {
          const executeExploration = owned.exploration ?? (owned.exploration = executors.createExploration());
          const response = executeExploration(envelope.command);
          if (current(id, owned)) host.post({ port: id, channel: 'exploration', response });
        } else if (envelope.command.type === 'search') {
          owned.execution = executors.createSearch(envelope.command, (response) => {
            if (current(id, owned) && revision === owned.revision) host.post({ port: id, channel: 'search', response });
          });
          schedule(id, owned);
        }
      };
      const pending = owned.serial.then(execute);
      // One failed command cannot leave its lease's subsequent commands permanently blocked.
      owned.serial = pending.catch(() => undefined);
      await pending;
    },
    dispose() {
      for (const port of ports.values()) cancel(port);
      ports.clear();
    },
  };
}
