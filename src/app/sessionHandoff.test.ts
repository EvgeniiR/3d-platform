import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer, toDocumentState, toDraftHistoryRecord, restoreDraftHistory } from './store';
import { MemorySceneRepository } from './memoryRepository';
import type { DraftWork } from './sessionHandoff';

function work(title: string, initial = createInitialState()): DraftWork {
  const state = reducer(initial, { type: 'set-scene-title', title });
  return { document: toDocumentState(state), history: toDraftHistoryRecord(state) };
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function storage() {
  const values = new Map<string, string>();
  const store = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      values.delete(key);
    }),
  };
  vi.stubGlobal('window', { sessionStorage: store });
  return store;
}
async function load() {
  vi.resetModules();
  return import('./sessionHandoff');
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('committed draft handoff at account boundaries', () => {
  it('flushes the last committed edit and undo history before the 300 ms autosave window', async () => {
    vi.useFakeTimers();
    storage();
    const { DraftSession, departScope, awaitScopeDeparture } = await load();
    const repository = new MemorySceneRepository();
    const session = new DraftSession('device', repository);
    const detach = session.attach();
    const latest = work('Latest edit');
    session.publish(() => latest);
    const autosave = setTimeout(() => {
      void session.autosave(() => latest)();
    }, 300);
    vi.advanceTimersByTime(190);
    detach();
    clearTimeout(autosave);
    const departed = departScope('device');
    await awaitScopeDeparture();
    expect(await departed).toBe(true);
    expect((await repository.getDraft())?.payload).toEqual(latest.document);
    expect(await repository.getDraftHistory()).toEqual(latest.history);
    expect(restoreDraftHistory(latest.document, await repository.getDraftHistory()).past).toHaveLength(1);
  });

  it('a crash cleanup cancels the timer without writing its committed snapshot', async () => {
    vi.useFakeTimers();
    storage();
    const { DraftSession, prepareProviderNavigation } = await load();
    const repository = new MemorySceneRepository();
    const save = vi.spyOn(repository, 'saveDraft');
    const session = new DraftSession('device', repository);
    const detach = session.attach();
    const latest = work('Shown before an effect failed');
    session.publish(() => latest);
    const timer = setTimeout(() => {
      void session.autosave(() => latest)();
    }, 300);
    detach();
    clearTimeout(timer);
    await vi.advanceTimersByTimeAsync(500);
    await prepareProviderNavigation();
    expect(save).not.toHaveBeenCalled();
  });

  it('waits for both writes after one rejects before releasing the next queued snapshot', async () => {
    storage();
    const { DraftSession } = await load();
    const repository = new MemorySceneRepository();
    const session = new DraftSession('device', repository);
    session.attach();
    const old = work('Earlier');
    const latest = work('Latest');
    const held = deferred();
    vi.spyOn(repository, 'saveDraft').mockRejectedValueOnce(new Error('quota'));
    const history = vi.spyOn(repository, 'saveDraftHistory');
    const original = repository.saveDraftHistory.bind(repository);
    history.mockImplementationOnce(async (value) => {
      await held.promise;
      await original(value);
    });
    const first = session
      .autosave(() => old)()
      .catch(() => false);
    session.publish(() => latest);
    const flush = session.flush();
    await Promise.resolve();
    await Promise.resolve();
    expect(history).toHaveBeenCalledTimes(1);
    held.resolve();
    expect(await first).toBe(false);
    await flush;
    expect((await repository.getDraft())?.payload).toEqual(latest.document);
    expect(await repository.getDraftHistory()).toEqual(latest.history);
  });

  it('replacement invalidates queued and not-yet-fired old autosaves, and departure keeps the replacement', async () => {
    storage();
    const { DraftSession } = await load();
    const repository = new MemorySceneRepository();
    const session = new DraftSession('device', repository);
    session.attach();
    const old = work('Old');
    const incoming = work('Incoming');
    session.publish(() => old);
    const timerSave = session.autosave(() => old);
    const queuedSave = timerSave();
    const replacement = session.replace(incoming, old);
    const departure = session.flush();
    expect(await queuedSave).toBe(false);
    await replacement;
    await departure;
    expect(await timerSave()).toBe(false);
    expect((await repository.getDraft())?.payload).toEqual(incoming.document);
    expect(await repository.getDraftHistory()).toEqual(incoming.history);
    expect((await repository.listRecovery(5))[0]?.payload).toEqual(old.document);
  });

  it('a failed departure remains scoped in memory when sessionStorage is full', async () => {
    const store = storage();
    store.setItem.mockImplementation(() => {
      throw new Error('quota');
    });
    const { DraftSession, departScope, departureBackup } = await load();
    const repository = new MemorySceneRepository();
    vi.spyOn(repository, 'saveDraft').mockRejectedValue(new Error('disk full'));
    const session = new DraftSession('account:alice', repository);
    session.attach();
    const latest = work('Alice private work');
    session.publish(() => latest);
    expect(await departScope('account:alice')).toBe(false);
    expect(departureBackup('account:alice')).toEqual(latest);
    expect(departureBackup('account:bob')).toBeNull();
    expect(departureBackup('device')).toBeNull();
    await expect(session.recover(latest)).rejects.toThrow('disk full');
    expect(departureBackup('account:alice')).toEqual(latest);
  });

  it('reads and validates a failed departure across a provider round trip, retaining history', async () => {
    const store = storage();
    let module = await load();
    const repository = new MemorySceneRepository();
    vi.spyOn(repository, 'saveDraft').mockRejectedValueOnce(new Error('quota'));
    const session = new module.DraftSession('device', repository);
    session.attach();
    const latest = work('Return to this work');
    session.publish(() => latest);
    expect(await module.departScope('device')).toBe(false);
    module = await load();
    const backup = module.departureBackup('device');
    expect(backup?.document).toEqual(latest.document);
    expect(backup?.history).toEqual(latest.history);
    await new module.DraftSession('device', repository).recover(backup!);
    expect(module.departureBackup('device')).toBeNull();
    expect(store.removeItem).toHaveBeenCalled();
  });

  it('a later successful autosave retires the backup of a failed provider preflight', async () => {
    storage();
    let module = await load();
    const repository = new MemorySceneRepository();
    vi.spyOn(repository, 'saveDraft').mockRejectedValueOnce(new Error('quota'));
    const session = new module.DraftSession('device', repository);
    session.attach();
    const old = work('Old unsaved');
    session.publish(() => old);
    await expect(module.prepareProviderNavigation()).rejects.toThrow();
    const latest = work('More recent');
    session.publish(() => latest);
    await session.autosave(() => latest)();
    module = await load();
    expect(module.departureBackup('device')).toBeNull();
    expect((await repository.getDraft())?.payload).toEqual(latest.document);
  });
});

it('cancels a queued autosave when crash unmount happens behind a slow earlier write', async () => {
  storage();
  const { DraftSession } = await load();
  const repository = new MemorySceneRepository();
  const session = new DraftSession('device', repository);
  const detach = session.attach();
  const held = deferred();
  const started = deferred();
  const original = repository.saveDraft.bind(repository);
  const save = vi.spyOn(repository, 'saveDraft').mockImplementationOnce(async (document) => {
    started.resolve();
    await held.promise;
    return original(document);
  });
  const first = work('Already writing');
  const failing = work('Committed before crash');
  const writing = session.autosave(() => first)();
  await started.promise;
  const queued = session.autosave(() => failing)();
  detach();
  held.resolve();
  await writing;
  expect(await queued).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
  expect((await repository.getDraft())?.payload).toEqual(first.document);
});

it('repairs a partially saved departure whose document is durable but undo write failed', async () => {
  storage();
  let module = await load();
  const repository = new MemorySceneRepository();
  vi.spyOn(repository, 'saveDraftHistory').mockRejectedValueOnce(new Error('quota'));
  const session = new module.DraftSession('device', repository);
  session.attach();
  const latest = work('Keep Undo');
  session.publish(() => latest);
  expect(await module.departScope('device')).toBe(false);
  expect((await repository.getDraft())?.revision).toBe(latest.document.revision);
  module = await load();
  const backup = module.departureBackup('device')!;
  await new module.DraftSession('device', repository).recover(backup);
  expect(await repository.getDraftHistory()).toEqual(latest.history);
  expect(module.departureBackup('device')).toBeNull();
});

it('a stale storage backup cannot overwrite a newer durable revision when both removal and tombstoning fail', async () => {
  const store = storage();
  let module = await load();
  const repository = new MemorySceneRepository();
  const session = new module.DraftSession('device', repository);
  session.attach();
  const initial = createInitialState();
  const old = work('Old', initial);
  session.publish(() => old);
  vi.spyOn(repository, 'saveDraft').mockRejectedValueOnce(new Error('quota'));
  await expect(session.flush()).rejects.toThrow();
  store.removeItem.mockImplementation(() => {
    throw new Error('blocked');
  });
  store.setItem.mockImplementation(() => {
    throw new Error('blocked');
  });
  const newerState = reducer(reducer(initial, { type: 'set-scene-title', title: 'Old' }), { type: 'set-scene-title', title: 'Newer' });
  const newer = { document: toDocumentState(newerState), history: toDraftHistoryRecord(newerState) };
  await session.autosave(() => newer)();
  module = await load();
  const stale = module.departureBackup('device')!;
  expect(stale.document.revision).toBeLessThan(newer.document.revision);
  await new module.DraftSession('device', repository).recover(stale);
  expect((await repository.getDraft())?.payload).toEqual(newer.document);
  expect(await repository.getDraftHistory()).toEqual(newer.history);
});

it('rejects damaged backup documents and validates a damaged history without losing the document', async () => {
  const store = storage();
  const { departureBackup } = await load();
  store.setItem('stereometry:auth-departure:account:bad', JSON.stringify({ document: { format: 'wrong' } }));
  expect(departureBackup('account:bad')).toBeNull();
  const latest = work('Readable');
  store.setItem(
    'stereometry:auth-departure:device',
    JSON.stringify({ ...latest, history: { ...latest.history, history: { past: [null], future: [] } } }),
  );
  const backup = departureBackup('device')!;
  expect(backup.document).toEqual(latest.document);
  expect(backup.history.history).toEqual({ past: [], future: [] });
});

it('rapid scope changes keep the combined departure barrier until both scopes finish', async () => {
  storage();
  const { DraftSession, departScope, awaitScopeDeparture } = await load();
  const a = new MemorySceneRepository();
  const b = new MemorySceneRepository();
  const heldA = deferred();
  const startedA = deferred();
  const heldB = deferred();
  const startedB = deferred();
  const originalA = a.saveDraft.bind(a);
  const originalB = b.saveDraft.bind(b);
  vi.spyOn(a, 'saveDraft').mockImplementationOnce(async (document) => {
    startedA.resolve();
    await heldA.promise;
    return originalA(document);
  });
  vi.spyOn(b, 'saveDraft').mockImplementationOnce(async (document) => {
    startedB.resolve();
    await heldB.promise;
    return originalB(document);
  });
  const sa = new DraftSession('account:a', a);
  const sb = new DraftSession('account:b', b);
  sa.attach();
  sb.attach();
  sa.publish(() => work('A'));
  sb.publish(() => work('B'));
  const leaveA = departScope('account:a');
  await startedA.promise;
  const leaveB = departScope('account:b');
  await startedB.promise;
  let done = false;
  const barrier = awaitScopeDeparture().then(() => {
    done = true;
  });
  heldB.resolve();
  await leaveB;
  expect(done).toBe(false);
  heldA.resolve();
  await leaveA;
  await barrier;
  expect(done).toBe(true);
});

it('preserves both versions of an ambiguous equal revision without overwriting the durable board', async () => {
  storage();
  let module = await load();
  const repository = new MemorySceneRepository();
  const session = new module.DraftSession('device', repository);
  session.attach();
  const backupWork = work('Failed departure');
  session.publish(() => backupWork);
  vi.spyOn(repository, 'saveDraft').mockRejectedValueOnce(new Error('quota'));
  await expect(session.flush()).rejects.toThrow();
  const other = { ...backupWork.document, scene: { ...backupWork.document.scene, title: 'Different same-revision content' } };
  await repository.saveDraft(other);
  await repository.saveDraftHistory(backupWork.history);
  module = await load();
  const backup = module.departureBackup('device')!;
  await new module.DraftSession('device', repository).recover(backup);
  expect((await repository.getDraft())?.payload).toEqual(other);
  expect((await repository.listRecovery(5))[0]?.payload).toEqual(backupWork.document);
  expect(module.departureBackup('device')?.history).toEqual(backupWork.history);
});

it.each(['portable', 'retry', 'blocked'] as const)(
  'provider departure preserves inactive failed work through the %s route',
  async (route) => {
    const store = storage();
    if (route !== 'portable')
      store.setItem.mockImplementation(() => {
        throw new Error('quota');
      });
    const { DraftSession, departScope, prepareProviderNavigation, departureBackup } = await load();
    const previous = new MemorySceneRepository();
    const save = vi.spyOn(previous, 'saveDraft').mockRejectedValue(new Error('disk full'));
    const old = new DraftSession('account:previous', previous);
    const detach = old.attach();
    const retained = work('Previous account work');
    old.publish(() => retained);
    detach();
    expect(await departScope('account:previous')).toBe(false);
    const current = new DraftSession('device', new MemorySceneRepository());
    current.attach();
    current.publish(() => work('Current board'));
    if (route === 'retry') save.mockRestore();
    if (route === 'blocked') {
      await expect(prepareProviderNavigation()).rejects.toThrow();
      expect(departureBackup('account:previous')).toEqual(retained);
    } else {
      await prepareProviderNavigation();
      if (route === 'retry') expect((await previous.getDraft())?.payload).toEqual(retained.document);
      else expect(store.getItem('stereometry:auth-departure:account:previous')).toContain('Previous account work');
    }
  },
);

it.each([true, false])(
  'a newer draft allows an inactive memory-only backup to leave only with its matching durable history (%s)',
  async (historyStored) => {
    const store = storage();
    store.setItem.mockImplementation(() => {
      throw new Error('quota');
    });
    const { DraftSession, departScope, prepareProviderNavigation } = await load();
    const repository = new MemorySceneRepository();
    const session = new DraftSession('account:previous', repository);
    const detach = session.attach();
    const initial = createInitialState();
    const previous = work('Previous', initial);
    session.publish(() => previous);
    vi.spyOn(repository, 'saveDraft').mockRejectedValueOnce(new Error('disk full'));
    detach();
    expect(await departScope('account:previous')).toBe(false);
    const newerState = reducer(reducer(initial, { type: 'set-scene-title', title: 'Previous' }), {
      type: 'set-scene-title',
      title: 'Newer',
    });
    await repository.saveDraft(toDocumentState(newerState));
    if (historyStored) await repository.saveDraftHistory(toDraftHistoryRecord(newerState));
    if (historyStored) await expect(prepareProviderNavigation()).resolves.toBeUndefined();
    else await expect(prepareProviderNavigation()).rejects.toThrow();
    expect((await repository.getDraft())?.payload).toEqual(toDocumentState(newerState));
  },
);
