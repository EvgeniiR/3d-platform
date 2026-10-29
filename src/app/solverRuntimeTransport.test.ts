import { expect, it, vi } from 'vitest';
import { createSolverRuntimeTransport, type RuntimeWorker } from './solverRuntimeTransport';
import type { SolverRuntimeCommand, SolverRuntimeResponse } from './solverRuntimeProtocol';
import type { SolverCommand, SolverResponse } from './solverProtocol';
import type { ExplorationSearchCommand, ExplorationSearchResponse } from './explorationProtocol';

class ControlledWorker implements RuntimeWorker<SolverRuntimeCommand, SolverRuntimeResponse> {
  onmessage: RuntimeWorker<SolverRuntimeCommand, SolverRuntimeResponse>['onmessage'] = null;
  onerror: RuntimeWorker<SolverRuntimeCommand, SolverRuntimeResponse>['onerror'] = null;
  onmessageerror: RuntimeWorker<SolverRuntimeCommand, SolverRuntimeResponse>['onmessageerror'] = null;
  readonly commands: SolverRuntimeCommand[] = [];
  terminate = vi.fn();
  postMessage(command: SolverRuntimeCommand) {
    this.commands.push(command);
  }
  respond(response: SolverRuntimeResponse) {
    this.onmessage?.({ data: response } as MessageEvent<SolverRuntimeResponse>);
  }
}
const command: SolverCommand = {
  id: 1,
  request: { key: 'same-source', kind: 'angle-planes', locale: 'ru', input: { method: 'synthetic', slots: {}, faces: [] } },
};
function harness() {
  const workers: ControlledWorker[] = [],
    timers = new Set<() => void>();
  const broker = createSolverRuntimeTransport({
    create: () => {
      const worker = new ControlledWorker();
      workers.push(worker);
      return worker;
    },
    schedule: (callback) => (timers.add(callback), callback),
    cancel: (timer) => void timers.delete(timer as () => void),
  });
  return { broker, workers, timers };
}
it('shares one locale owner while dispatching each response only to its own typed live lease', () => {
  const { broker, workers } = harness();
  const solver = broker.lease<SolverCommand, SolverResponse>('solver', 'ru');
  const research = broker.lease<ExplorationSearchCommand, ExplorationSearchResponse>('search', 'ru');
  expect(workers).toHaveLength(1);
  const selected = vi.fn(),
    found = vi.fn();
  solver.onmessage = selected;
  research.onmessage = found;
  solver.postMessage(command);
  const envelope = workers[0].commands[0];
  if (envelope.type !== 'command') throw Error('Missing command');
  const response: SolverResponse = { id: 1, key: 'same-source', type: 'selected', outcome: { ok: false, error: 'source-check' } };
  workers[0].respond({ port: envelope.port, channel: 'solver', response });
  expect(selected).toHaveBeenCalledTimes(1);
  expect(found).not.toHaveBeenCalled();
  workers[0].respond({
    port: envelope.port,
    channel: 'search',
    response: { key: 'same-source', epoch: 1, job: 1, type: 'finished', end: 'exhausted', wave: 1, quiet: 1 },
  });
  expect(found).not.toHaveBeenCalled();
  expect(selected).toHaveBeenCalledTimes(1);
  solver.terminate();
  workers[0].respond({ port: envelope.port, channel: 'solver', response });
  expect(selected).toHaveBeenCalledTimes(1);
  expect(workers[0].terminate).not.toHaveBeenCalled();
  research.terminate();
  broker.dispose();
  expect(workers[0].terminate).toHaveBeenCalledTimes(1);
});
it('retains an idle owner for handoff then releases it once its last lease remains idle', () => {
  const { broker, workers, timers } = harness();
  broker.lease('solver', 'ru').terminate();
  expect(timers.size).toBe(1);
  const continuation = broker.lease('exploration', 'ru');
  expect(timers.size).toBe(0);
  expect(workers).toHaveLength(1);
  continuation.terminate();
  const expire = timers.values().next().value!;
  timers.delete(expire);
  expire();
  expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  broker.lease('solver', 'ru');
  expect(workers).toHaveLength(2);
  broker.dispose();
});
it('isolates translated module owners by locale and invalidates every lease on transport failure', () => {
  const { broker, workers } = harness();
  const ru = broker.lease('solver', 'ru'),
    en = broker.lease('exploration', 'en');
  const first = vi.fn(),
    second = vi.fn();
  ru.onerror = first;
  en.onerror = second;
  expect(workers).toHaveLength(2);
  workers[0].onerror?.({ message: 'failed' } as ErrorEvent);
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).not.toHaveBeenCalled();
  expect(() => ru.postMessage(command)).toThrow('closed');
  expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  expect(workers[1].terminate).not.toHaveBeenCalled();
  broker.dispose();
});

it('routes the public solver, worksheet and continued-search factories into the same migrated worker realm', async () => {
  vi.useFakeTimers();
  const created: { url: URL; worker: ControlledWorker }[] = [];
  vi.stubGlobal(
    'Worker',
    class extends ControlledWorker {
      constructor(url: URL) {
        super();
        created.push({ url, worker: this });
      }
    },
  );
  try {
    const { createSolverTransport, createExplorationTransport, createExplorationSearchTransport } =
      await import('./solverRuntimeTransport');
    const quick = createSolverTransport(),
      worksheet = createExplorationTransport(),
      research = createExplorationSearchTransport();
    quick.postMessage(command);
    const request = { ...command.request, constraints: { method: 'synthetic' as const } };
    worksheet.postMessage({ type: 'create', key: 'same-source', epoch: 1, sequence: 1, request });
    research.postMessage({
      type: 'search',
      key: 'same-source',
      epoch: 1,
      job: 1,
      request,
      spec: {
        primary: 'proof',
        root: 'angle',
        performed: [],
        required: [],
        known: [],
        offered: [],
        retention: { witnesses: 1, macros: 1, bytes: 1 },
      },
      wave: 1,
      quiet: 0,
    });
    expect(created).toHaveLength(1);
    expect(created[0].url.pathname).toMatch(/solverRuntimeWorker\.ts$/);
    expect(created[0].worker.commands.flatMap((envelope) => (envelope.type === 'command' ? [envelope.channel] : []))).toEqual([
      'solver',
      'exploration',
      'search',
    ]);
    quick.terminate();
    expect(created[0].worker.terminate).not.toHaveBeenCalled();
    worksheet.terminate();
    research.terminate();
    vi.runAllTimers();
    expect(created[0].worker.terminate).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
