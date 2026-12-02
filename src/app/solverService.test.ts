import { describe, expect, it, vi } from 'vitest';
import { createSolverService, type SolverRequest, type SolverWorker } from './solverService';
import type { SolverCommand, SolverResponse } from './solverProtocol';

type ResponsePayload = SolverResponse extends infer Response
  ? Response extends SolverResponse
    ? Omit<Response, 'id' | 'key'>
    : never
  : never;

class ControlledWorker implements SolverWorker {
  onmessage: SolverWorker['onmessage'] = null;
  onerror: SolverWorker['onerror'] = null;
  onmessageerror: SolverWorker['onmessageerror'] = null;
  commands: SolverCommand[] = [];
  terminate = vi.fn();
  postMessage(command: SolverCommand) {
    this.commands.push(structuredClone(command));
  }
  respond(response: ResponsePayload) {
    const command = this.commands.at(-1)!;
    this.onmessage?.({ data: { id: command.id, key: command.request.key, ...response } } as MessageEvent<SolverResponse>);
  }
}

function request(key = 'A'): SolverRequest {
  const point = {
    id: 'A',
    name: 'A',
    position: { x: { terms: [{ r: 2n, c: { n: 9007199254740993n, d: 7n } }] }, y: { terms: [] }, z: { terms: [] } },
  };
  return { key, kind: 'segment-length', locale: 'ru', input: { slots: { segment: [point, point] }, allPoints: [point], faces: [] } };
}

function harness() {
  const workers: ControlledWorker[] = [];
  const createWorker = vi.fn(() => {
    const worker = new ControlledWorker();
    workers.push(worker);
    return worker;
  });
  return { workers, createWorker, service: createSolverService(createWorker) };
}

describe('solver worker lifetime', () => {
  it('publishes the selected result before availability and detaches exact request data for retry', () => {
    const { service, workers } = harness();
    const original = request();
    service.request(original);
    const worker = workers[0];
    const clone = worker.commands[0].request;
    expect(clone).toEqual(original);
    expect(clone.input.allPoints![0]).toBe(clone.input.slots.segment[0]);
    expect(clone.input.allPoints![0]).not.toBe(original.input.allPoints![0]);
    original.input.slots.segment[0].name = 'Changed';
    expect(clone.input.slots.segment[0].name).toBe('A');
    expect(service.getSnapshot()).toMatchObject({ status: 'pending', outcome: null, methods: null });
    worker.respond({ type: 'selected', outcome: { ok: false, error: 'Exact mathematical refusal' } });
    expect(service.getSnapshot()).toMatchObject({ status: 'ready', outcome: { ok: false }, methods: null });
    worker.respond({ type: 'methods', methods: [], outcome: { ok: false, error: 'Only answering alternatives' } });
    expect(service.getSnapshot()).toMatchObject({ status: 'ready', methods: [], outcome: { error: 'Only answering alternatives' } });
    service.request(request());
    expect(worker.commands).toHaveLength(1);
    service.request(request('B'));
    expect(workers).toHaveLength(1);
    expect(worker.commands).toHaveLength(2);
    service.request(request('C'), 'latest');
    expect(workers).toHaveLength(1);
    expect(worker.commands).toHaveLength(2);
    expect(service.getSnapshot()).toMatchObject({ status: 'pending', key: 'C' });
    service.dispose();
  });

  it('terminates busy work and rejects queued replies even after A → B → A', () => {
    const { service, workers } = harness();
    service.request(request());
    const first = workers[0];
    const deliverQueued = first.onmessage!;
    const staleCommand = first.commands[0];
    service.request(request('B'));
    service.request(request());
    expect(workers).toHaveLength(3);
    expect(first.terminate).toHaveBeenCalledOnce();
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    const current = service.getSnapshot();
    deliverQueued({
      data: { id: staleCommand.id, key: 'A', type: 'selected', outcome: { ok: false, error: 'Stale' } },
    } as MessageEvent<SolverResponse>);
    expect(service.getSnapshot()).toBe(current);
    workers[2].respond({ type: 'selected', outcome: { ok: false, error: 'Current' } });
    expect(service.getSnapshot().outcome).toEqual({ ok: false, error: 'Current' });
    service.dispose();
  });

  it('keeps one selected solve through an exploration burst and promotes only its newest pending edit', () => {
    const { service, workers } = harness();
    service.request(request('Initial'));
    const first = workers[0];
    const deliverQueued = first.onmessage!;
    const staleCommand = first.commands[0];
    for (let frame = 1; frame <= 120; frame++) service.request(request(`Frame-${frame}`), 'latest');
    expect(workers).toHaveLength(1);
    expect(first.terminate).not.toHaveBeenCalled();
    expect(service.getSnapshot()).toMatchObject({ status: 'pending', key: 'Frame-120', outcome: null });

    first.respond({ type: 'selected', outcome: { ok: false, error: 'Obsolete result' } });
    expect(first.terminate).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(2);
    expect(workers[1].commands[0].request.key).toBe('Frame-120');
    expect(service.getSnapshot()).toMatchObject({ status: 'pending', key: 'Frame-120', outcome: null });
    const current = service.getSnapshot();
    deliverQueued(
      new MessageEvent<SolverResponse>('message', { data: { id: staleCommand.id, key: 'Initial', type: 'methods', methods: [] } }),
    );
    expect(service.getSnapshot()).toBe(current);

    workers[1].respond({ type: 'selected', outcome: { ok: false, error: 'Current result' } });
    expect(service.getSnapshot()).toMatchObject({ status: 'ready', key: 'Frame-120', outcome: { error: 'Current result' } });
    // Availability never delays a newer selected explanation.
    service.request(request('After-selected'), 'latest');
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(3);
    service.dispose();
  });

  it('replaces immediately on pointer release even when the newest key is already pending', () => {
    const { service, workers } = harness();
    service.request(request('Initial'));
    service.request(request('Intermediate'), 'latest');
    service.request(request('Final'), 'latest');
    expect(workers).toHaveLength(1);
    service.request(request('Final'));
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(2);
    expect(workers[1].commands[0].request.key).toBe('Final');
    service.dispose();
  });

  it('reports a fault against the latest queued edit and cancels queued work with its owner', () => {
    const { service, workers } = harness();
    service.request(request('Initial'));
    service.request(request('Latest'), 'latest');
    workers[0].onerror!({ message: 'Worker unavailable' } as ErrorEvent);
    expect(service.getSnapshot()).toMatchObject({ status: 'error', key: 'Latest', outcome: null, methods: null });
    service.retry();
    expect(workers[1].commands[0].request.key).toBe('Latest');

    service.request(request('Discarded'), 'latest');
    const deliverQueued = workers[1].onmessage!;
    const command = workers[1].commands[0];
    service.cancel();
    deliverQueued({
      data: { id: command.id, key: 'Latest', type: 'selected', outcome: { ok: false, error: 'Obsolete' } },
    } as MessageEvent<SolverResponse>);
    expect(service.getSnapshot()).toMatchObject({ status: 'idle', key: null, outcome: null });
    expect(workers).toHaveLength(2);
    service.dispose();
  });

  it('reports transport faults without solving locally, and retries the same detached snapshot', () => {
    for (const fault of ['error', 'messageerror', 'response'] as const) {
      const { service, workers } = harness();
      const original = request();
      service.request(original);
      original.input.slots.segment[0].name = 'Changed';
      if (fault === 'error') workers[0].onerror!({ message: 'Worker unavailable' } as ErrorEvent);
      else if (fault === 'messageerror') workers[0].onmessageerror!({} as MessageEvent);
      else workers[0].respond({ type: 'error', error: 'Module import failed' });
      expect(service.getSnapshot()).toMatchObject({ status: 'error', outcome: null });
      expect(workers[0].terminate).toHaveBeenCalledOnce();
      service.request(request());
      expect(workers).toHaveLength(1);
      service.retry();
      expect(workers).toHaveLength(2);
      expect(workers[1].commands[0].request.input.slots.segment[0].name).toBe('A');
      expect(service.getSnapshot().status).toBe('pending');
      service.dispose();
    }
  });

  it('withholds an already selected proof and method options on every transport fault, then retries its detached request', () => {
    for (const stage of ['selected', 'methods'] as const) {
      for (const fault of ['error', 'messageerror', 'response'] as const) {
        const { service, workers } = harness();
        const original = request();
        service.request(original);
        original.input.slots.segment[0].name = 'Changed';
        workers[0].respond({
          type: 'selected',
          outcome: { ok: true, solution: { question: 'Fixture', answerTex: '1', steps: [], cues: [], warnings: [] } },
        });
        if (stage === 'methods') workers[0].respond({ type: 'methods', methods: [] });
        expect(service.getSnapshot().outcome).not.toBeNull();
        if (fault === 'error') workers[0].onerror!({ message: 'Worker failed after selection' } as ErrorEvent);
        else if (fault === 'messageerror') workers[0].onmessageerror!({} as MessageEvent);
        else workers[0].respond({ type: 'error', error: 'Discovery failed' });
        expect(service.getSnapshot()).toMatchObject({ status: 'error', key: 'A', outcome: null, methods: null });
        expect(workers[0].terminate).toHaveBeenCalledOnce();
        service.retry();
        expect(service.getSnapshot()).toMatchObject({ status: 'pending', key: 'A', outcome: null, methods: null });
        expect(workers[1].commands[0].request.input.slots.segment[0].name).toBe('A');
        workers[1].respond({ type: 'selected', outcome: { ok: false, error: 'Recovered result' } });
        expect(service.getSnapshot().outcome).toEqual({ ok: false, error: 'Recovered result' });
        service.dispose();
      }
    }
  });

  it('reports constructor and postMessage failures and permits explicit retry', () => {
    const worker = new ControlledWorker();
    const factory = vi
      .fn<() => SolverWorker>()
      .mockImplementationOnce(() => {
        throw new Error('Construction failed');
      })
      .mockReturnValue(worker);
    const service = createSolverService(factory);
    service.request(request());
    expect(service.getSnapshot()).toMatchObject({ status: 'error', error: 'Construction failed' });
    vi.spyOn(worker, 'postMessage').mockImplementationOnce(() => {
      throw new Error('Clone failed');
    });
    service.retry();
    expect(service.getSnapshot()).toMatchObject({ status: 'error', error: 'Clone failed' });
    service.retry();
    expect(service.getSnapshot().status).toBe('pending');
    service.dispose();
  });

  it('reports serialization failure for the attempted task and accepts a valid replacement with the same key', () => {
    const { service, workers } = harness();
    service.request(request('Previous'));
    workers[0].respond({ type: 'selected', outcome: { ok: false, error: 'Previous refusal' } });
    workers[0].respond({ type: 'methods', methods: [] });

    const invalid = request('Attempted');
    Object.assign(invalid.input, { uncloneable: () => undefined });
    service.request(invalid);
    expect(service.getSnapshot()).toMatchObject({ status: 'error', key: 'Attempted', outcome: null, methods: null });
    expect(service.getSnapshot().error).not.toBeNull();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    service.retry();
    expect(workers).toHaveLength(1);
    expect(service.getSnapshot().status).toBe('error');

    service.request(request('Attempted'));
    expect(workers).toHaveLength(2);
    expect(service.getSnapshot()).toMatchObject({ status: 'pending', key: 'Attempted', outcome: null, methods: null });
    service.dispose();
  });

  it('replaces an idle worker when locale changes, and cancels and disposes without late notifications', () => {
    const { service, workers } = harness();
    const notify = vi.fn();
    const unsubscribe = service.subscribe(notify);
    service.request(request());
    workers[0].respond({ type: 'selected', outcome: { ok: false, error: 'Refusal' } });
    workers[0].respond({ type: 'methods', methods: [] });
    service.request({ ...request('English'), locale: 'en' });
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(2);
    service.cancel();
    expect(service.getSnapshot()).toMatchObject({ status: 'idle', outcome: null, methods: null });
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    unsubscribe();
    notify.mockClear();
    service.request(request());
    service.dispose();
    service.request(request('Ignored'));
    service.retry();
    expect(workers).toHaveLength(3);
    expect(workers[2].terminate).toHaveBeenCalledOnce();
    expect(notify).not.toHaveBeenCalled();
  });
});

it('keeps the first selected proof fixed across later improvements and availability delivery', () => {
  const { service, workers } = harness();
  service.request(request());
  const worker = workers[0];
  const proof = (id: string) => ({
    ok: true as const,
    solution: {
      question: 'Exact proof',
      answerTex: '1',
      steps: [{ id, title: 'Checked conclusion', note: 'The conclusion follows from the retained premises.', lines: ['1=1'], cues: [] }],
      cues: [],
      warnings: [],
    },
  });
  worker.respond({ type: 'methods', methods: [], outcome: proof('premature') });
  expect(service.getSnapshot()).toMatchObject({ status: 'pending', outcome: null, methods: null });
  const first = proof('first');
  worker.respond({ type: 'selected', outcome: first });
  for (let at = 0; at < 6; at++) {
    worker.respond({ type: 'selected', outcome: proof('improvement-' + at) });
    worker.respond({ type: 'methods', methods: [], outcome: proof('availability-' + at) });
    expect(service.getSnapshot().outcome).toBe(first);
  }
  service.request(request('Explicit recomputation'));
  expect(service.getSnapshot()).toMatchObject({ status: 'pending', outcome: null });
  const recomputed = proof('recomputed');
  worker.respond({ type: 'selected', outcome: recomputed });
  expect(service.getSnapshot().outcome).toBe(recomputed);
});
it('refines refusal wording without turning late discovery into a silently published proof', () => {
  const { service, workers } = harness();
  service.request(request());
  const worker = workers[0];
  worker.respond({ type: 'selected', outcome: { ok: false, error: 'Initial refusal' } });
  const refined = { ok: false as const, error: 'Refusal with answering alternatives' };
  worker.respond({ type: 'methods', methods: [], outcome: refined });
  expect(service.getSnapshot().outcome).toBe(refined);
  worker.respond({
    type: 'methods',
    methods: [],
    outcome: { ok: true, solution: { question: 'Late proof', answerTex: '1', steps: [], cues: [], warnings: [] } },
  });
  expect(service.getSnapshot().outcome).toBe(refined);
});

it('terminates background continuation immediately on an edit and rejects its late result', () => {
  const { service, workers } = harness();
  const original = request();
  original.input.method = 'synthetic';
  service.request(original);
  const old = workers[0],
    queued = old.onmessage!,
    binding = old.commands[0];
  old.respond({ type: 'selected', outcome: { ok: false, error: 'First allowance' } });
  old.respond({ type: 'methods', methods: [], continuing: true });
  expect(service.getSnapshot().continuing).toBe(true);
  service.request({ ...request('Edited'), input: { ...request('Edited').input, method: 'synthetic' } }, 'latest');
  expect(old.terminate).toHaveBeenCalledOnce();
  expect(workers).toHaveLength(2);
  queued(
    new MessageEvent<SolverResponse>('message', {
      data: {
        id: binding.id,
        key: binding.request.key,
        type: 'continued',
        outcome: {
          ok: true,
          solution: { question: 'Old source', answerTex: '1', steps: [], cues: [], warnings: [] },
        },
      },
    }),
  );
  expect(service.getSnapshot()).toMatchObject({ key: 'Edited', outcome: null, status: 'pending' });
});

it('adopts continued ordinary proof once and never replaces it with a later result', () => {
  const { service, workers } = harness();
  const asked = request();
  asked.input.method = 'synthetic';
  service.request(asked);
  const worker = workers[0];
  worker.respond({ type: 'selected', outcome: { ok: false, error: 'First allowance' } });
  worker.respond({ type: 'methods', methods: [], continuing: true });
  const proof = { ok: true as const, solution: { question: 'Current source', answerTex: '1', steps: [], cues: [], warnings: [] } };
  worker.respond({ type: 'continued', outcome: proof });
  expect(service.getSnapshot()).toMatchObject({ continuing: false, methods: null });
  expect(service.getSnapshot().outcome).toBe(proof);
  worker.respond({ type: 'continued', outcome: { ...proof, solution: { ...proof.solution, answerTex: '2' } } });
  expect(service.getSnapshot().outcome).toBe(proof);
});

it('keeps a published proof, not pending, while its list of methods is decided, and replaces the worker on an edit', () => {
  const { service, workers } = harness();
  service.request(request());
  const worker = workers[0];
  const proof = { ok: true as const, solution: { question: 'Current source', answerTex: '1', steps: [], cues: [], warnings: [] } };
  worker.respond({ type: 'selected', outcome: proof });
  worker.respond({ type: 'methods', methods: [], continuing: true });
  expect(service.getSnapshot()).toMatchObject({ continuing: false, methods: [] });
  expect(service.getSnapshot().outcome).toBe(proof);
  service.request(request('Edited'));
  expect(worker.terminate).toHaveBeenCalledOnce();
});

it('clears continuation activity on a transport fault before retrying its detached source', () => {
  const { service, workers } = harness();
  const asked = request();
  asked.input.method = 'synthetic';
  service.request(asked);
  workers[0].respond({ type: 'selected', outcome: { ok: false, error: 'First allowance' } });
  workers[0].respond({ type: 'methods', methods: [], continuing: true });
  workers[0].onerror!({ message: 'Background worker failed' } as ErrorEvent);
  expect(service.getSnapshot()).toMatchObject({ status: 'error', continuing: false, outcome: null });
  service.retry();
  expect(workers[1].commands[0].request.input).toEqual(asked.input);
  expect(service.getSnapshot()).toMatchObject({ status: 'pending', outcome: null });
});
