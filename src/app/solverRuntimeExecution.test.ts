import { expect, it, vi } from 'vitest';
import { createSolverRuntimeExecution, type SolverRuntimeExecutors } from './solverRuntimeExecution';
import type { SolverRuntimeCommand, SolverRuntimeResponse } from './solverRuntimeProtocol';
import type { ExplorationSearchCommand } from './explorationProtocol';
import type { SolverCommand } from './solverProtocol';

const solver: SolverCommand = {
  id: 1,
  request: { key: 'same-source', locale: 'ru', kind: 'angle-planes', input: { method: 'synthetic', slots: {}, faces: [] } },
};
const search: ExplorationSearchCommand = {
  type: 'search',
  key: 'same-source',
  epoch: 3,
  job: 1,
  request: { ...solver.request, constraints: { method: 'synthetic' } },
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
};
function harness() {
  const timers = new Set<() => void>(),
    posted: SolverRuntimeResponse[] = [];
  const ledger = { work: 0, source: 'same-source' };
  const starts: object[] = [],
    visits: object[] = [];
  const executors: SolverRuntimeExecutors = {
    createSolver: () => (command, publish) => {
      ledger.work++;
      publish({ id: command.id, key: command.request.key, type: 'selected', outcome: { ok: false, error: `${ledger.work}` } });
    },
    createExploration: () => (command) => {
      ledger.work++;
      return { key: command.key, epoch: command.epoch, sequence: command.sequence, type: 'rejected', reason: 'pending' };
    },
    createSearch(command, publish) {
      starts.push(ledger);
      return {
        advance() {
          visits.push(ledger);
          ledger.work++;
          publish({
            key: command.key,
            epoch: command.epoch,
            job: command.job,
            type: 'wave',
            wave: ledger.work,
            quiet: 0,
            found: [],
            retention: { witnesses: 1, macros: 1, bytes: 1 },
          });
          return ledger.work < 7;
        },
      };
    },
  };
  const load = vi.fn(async () => executors);
  const runtime = createSolverRuntimeExecution({
    load,
    post: (response) => posted.push(response),
    schedule: (callback) => (timers.add(callback), callback),
    cancel: (timer) => void timers.delete(timer as () => void),
  });
  const tick = () => {
    const next = timers.values().next().value;
    if (next) {
      timers.delete(next);
      next();
    }
  };
  return { runtime, timers, posted, load, ledger, starts, visits, tick, executors };
}
const envelope = (port: number, channel: 'solver', command: SolverCommand): SolverRuntimeCommand => ({
  type: 'command',
  port,
  channel,
  locale: 'ru',
  command,
});

it('loads one locale realm for quick solving, worksheet commands and retained continued search', async () => {
  const h = harness();
  await h.runtime.handle(envelope(1, 'solver', solver));
  await h.runtime.handle({
    type: 'command',
    port: 2,
    channel: 'exploration',
    locale: 'ru',
    command: { type: 'create', key: 'same-source', epoch: 2, sequence: 1, request: search.request },
  });
  await h.runtime.handle({ type: 'command', port: 3, channel: 'search', locale: 'ru', command: search });
  expect(h.load).toHaveBeenCalledTimes(1);
  expect(h.ledger.work).toBe(2);
  h.tick();
  h.tick();
  expect(h.starts).toEqual([h.ledger]);
  expect(new Set(h.visits).size).toBe(1);
  await h.runtime.handle({
    type: 'command',
    port: 3,
    channel: 'search',
    locale: 'ru',
    command: { type: 'pause', key: search.key, epoch: search.epoch, job: search.job },
  });
  const work = h.ledger.work;
  expect(h.timers.size).toBe(0);
  h.tick();
  expect(h.ledger.work).toBe(work);
  // Stale controls cannot revive or stop the bound producer.
  await h.runtime.handle({
    type: 'command',
    port: 3,
    channel: 'search',
    locale: 'ru',
    command: { type: 'resume', key: search.key, epoch: search.epoch, job: 99 },
  });
  expect(h.timers.size).toBe(0);
  await h.runtime.handle({
    type: 'command',
    port: 3,
    channel: 'search',
    locale: 'ru',
    command: { type: 'resume', key: search.key, epoch: search.epoch, job: search.job },
  });
  while (h.timers.size) h.tick();
  expect(h.starts).toHaveLength(1);
  expect(h.ledger.work).toBe(7);
  expect(h.posted.filter((response) => response.channel === 'search')).toHaveLength(5);
});

it('releasing a search lease cancels its producer without discarding another live command port', async () => {
  const h = harness();
  await h.runtime.handle({ type: 'command', port: 3, channel: 'search', locale: 'ru', command: search });
  h.tick();
  await h.runtime.handle({ type: 'release', port: 3 });
  expect(h.timers.size).toBe(0);
  const work = h.ledger.work,
    length = h.posted.length;
  h.tick();
  expect(h.ledger.work).toBe(work);
  expect(h.posted).toHaveLength(length);
  await h.runtime.handle(envelope(1, 'solver', solver));
  expect(h.ledger.work).toBe(work + 1);
  expect(h.load).toHaveBeenCalledTimes(1);
});

it('does not execute a released or replaced producer after asynchronous module admission', async () => {
  const h = harness();
  let admit: ((executors: SolverRuntimeExecutors) => void) | undefined;
  const runtime = createSolverRuntimeExecution({
    load: () =>
      new Promise((resolve) => {
        admit = resolve;
      }),
    post: (response) => h.posted.push(response),
    schedule: () => 1,
    cancel: () => undefined,
  });
  const pending = runtime.handle(envelope(1, 'solver', solver));
  await Promise.resolve();
  await runtime.handle({ type: 'release', port: 1 });
  admit!(h.executors);
  await pending;
  expect(h.ledger.work).toBe(0);
  expect(h.posted).toEqual([]);
  await expect(
    runtime.handle({
      type: 'command',
      port: 2,
      channel: 'solver',
      locale: 'en',
      command: { ...solver, request: { ...solver.request, locale: 'en' } },
    }),
  ).rejects.toThrow('locale changed');
});

it('supersedes an old search binding and cannot leak its queued outputs into the new producer', async () => {
  const h = harness();
  await h.runtime.handle({ type: 'command', port: 3, channel: 'search', locale: 'ru', command: search });
  const stale = h.timers.values().next().value!;
  await h.runtime.handle({ type: 'command', port: 3, channel: 'search', locale: 'ru', command: { ...search, job: 2 } });
  stale();
  expect(h.ledger.work).toBe(0);
  // A cancelled callback that has already been queued cannot erase the new timer.
  await h.runtime.handle({
    type: 'command',
    port: 3,
    channel: 'search',
    locale: 'ru',
    command: { type: 'pause', key: search.key, epoch: search.epoch, job: 2 },
  });
  expect(h.timers.size).toBe(0);
  await h.runtime.handle({
    type: 'command',
    port: 3,
    channel: 'search',
    locale: 'ru',
    command: { type: 'resume', key: search.key, epoch: search.epoch, job: 2 },
  });
  h.tick();
  expect(h.posted.every((response) => response.channel !== 'search' || response.response.job === 2)).toBe(true);
  h.runtime.dispose();
  expect(h.timers.size).toBe(0);
});

it('isolates worksheet handles per lease while retaining the shared mathematical module owner', async () => {
  const h = harness();
  const sessions: string[][] = [];
  const createExploration: SolverRuntimeExecutors['createExploration'] = () => {
    const commands: string[] = [];
    sessions.push(commands);
    return (command) => {
      commands.push(command.key);
      return { key: command.key, epoch: command.epoch, sequence: command.sequence, type: 'rejected', reason: 'pending' };
    };
  };
  h.load.mockResolvedValue({ ...h.executors, createExploration });
  const create = (key: string) => ({ type: 'create' as const, key, epoch: 1, sequence: 1, request: { ...search.request, key } });
  await h.runtime.handle({ type: 'command', port: 1, channel: 'exploration', locale: 'ru', command: create('first-source') });
  await h.runtime.handle({ type: 'command', port: 2, channel: 'exploration', locale: 'ru', command: create('second-source') });
  await h.runtime.handle({
    type: 'command',
    port: 1,
    channel: 'exploration',
    locale: 'ru',
    command: { type: 'advance', key: 'first-source', epoch: 1, sequence: 2, session: 'first-session' },
  });
  expect(sessions).toEqual([['first-source', 'first-source'], ['second-source']]);
  expect(h.load).toHaveBeenCalledTimes(1);
});
