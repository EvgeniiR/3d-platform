import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestore = vi.hoisted(() => ({
  getDocFromServer: vi.fn(),
  getDocsFromServer: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  collection: (...parts: unknown[]) => ({ kind: 'collection', parts }),
  deleteDoc: vi.fn(),
  doc: (...parts: unknown[]) => ({ kind: 'document', parts }),
  getDocFromServer: firestore.getDocFromServer,
  getDocsFromServer: firestore.getDocsFromServer,
  query: (...parts: unknown[]) => ({ kind: 'query', parts }),
  serverTimestamp: () => ({ kind: 'server-timestamp' }),
  setDoc: vi.fn(),
  where: (...parts: unknown[]) => ({ kind: 'where', parts }),
}));

import { FirestoreBackend } from './firestoreBackend';

describe('FirestoreBackend server reads', () => {
  beforeEach(() => {
    firestore.getDocFromServer.mockReset();
    firestore.getDocsFromServer.mockReset();
    firestore.getDocFromServer.mockResolvedValue({ exists: () => false });
    firestore.getDocsFromServer.mockResolvedValue({ docs: [] });
  });

  it('не принимает SDK-кэш за актуальный draft или состояние ссылки', async () => {
    const backend = new FirestoreBackend({} as never, 'teacher');

    await expect(backend.getDraft()).resolves.toEqual({ document: null, seen: false, complete: true });
    await expect(backend.fetchShare('abcdefghijklmnop')).resolves.toEqual({ kind: 'not-found' });

    expect(firestore.getDocFromServer).toHaveBeenCalledTimes(2);
  });

  it('читает списки сцен и публикаций только с server', async () => {
    const backend = new FirestoreBackend({} as never, 'teacher');

    await expect(backend.listScenes()).resolves.toMatchObject({ documents: [], complete: true });
    await expect(backend.listPublishedShares()).resolves.toEqual([]);

    expect(firestore.getDocsFromServer).toHaveBeenCalledTimes(2);
  });
});
