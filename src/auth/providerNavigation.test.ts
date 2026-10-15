import { afterEach, expect, it, vi } from 'vitest';
import { MemorySceneRepository } from '../app/memoryRepository';
import { createInitialState, reducer, toDocumentState, toDraftHistoryRecord } from '../app/store';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function setup() {
  vi.resetModules();
  vi.stubEnv('VITE_CLOUD_ENABLED', 'true');
  const assign = vi.fn();
  vi.stubGlobal('location', { pathname: '/board', search: '', assign });
  const handoff = await import('../app/sessionHandoff');
  const service = await import('./authService');
  const repository = new MemorySceneRepository();
  const session = new handoff.DraftSession('device', repository);
  session.attach();
  const publish = (title: string) => {
    const state = reducer(createInitialState(), { type: 'set-scene-title', title });
    const work = { document: toDocumentState(state), history: toDraftHistoryRecord(state) };
    session.publish(() => work);
    return work;
  };
  return { assign, repository, session, publish, ...service };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('provider navigation waits for draft and undo, including edits committed while the write was pending', async () => {
  const { assign, repository, publish, signInWithProvider } = await setup();
  publish('First edit');
  const held = deferred();
  const started = deferred();
  const original = repository.saveDraftHistory.bind(repository);
  vi.spyOn(repository, 'saveDraftHistory').mockImplementationOnce(async (history) => {
    started.resolve();
    await held.promise;
    await original(history);
  });
  const navigation = signInWithProvider('google');
  await started.promise;
  expect(assign).not.toHaveBeenCalled();
  const latest = publish('Edited while waiting');
  held.resolve();
  await navigation;
  expect((await repository.getDraft())?.payload).toEqual(latest.document);
  expect(await repository.getDraftHistory()).toEqual(latest.history);
  expect(assign).toHaveBeenCalledExactlyOnceWith('/api/auth/google?next=%2Fboard');
});

it('a refused local write stops provider navigation and retains exportable work', async () => {
  const { assign, repository, publish, signInWithProvider } = await setup();
  const latest = publish('Keep this work');
  vi.spyOn(repository, 'saveDraft').mockRejectedValue(new Error('quota'));
  await expect(signInWithProvider('yandex')).rejects.toThrow();
  expect(assign).not.toHaveBeenCalled();
  const { departureBackup } = await import('../app/sessionHandoff');
  expect(departureBackup('device')).toEqual(latest);
});

it('provider navigation also waits for an explicit replacement requested during its pending save', async () => {
  const { assign, repository, session, publish, signInWithProvider } = await setup();
  const old = publish('Previous board');
  const held = deferred();
  const started = deferred();
  const original = repository.saveDraftHistory.bind(repository);
  vi.spyOn(repository, 'saveDraftHistory').mockImplementationOnce(async (history) => {
    started.resolve();
    await held.promise;
    await original(history);
  });
  const navigation = signInWithProvider('google');
  await started.promise;
  const incomingState = reducer(createInitialState(), { type: 'set-scene-title', title: 'Opened lesson' });
  const incoming = { document: toDocumentState(incomingState), history: toDraftHistoryRecord(incomingState) };
  const replacing = session.replace(incoming, old);
  expect(assign).not.toHaveBeenCalled();
  held.resolve();
  await navigation;
  await replacing;
  expect((await repository.getDraft())?.payload).toEqual(incoming.document);
  expect(await repository.getDraftHistory()).toEqual(incoming.history);
  expect(assign).toHaveBeenCalledOnce();
});
