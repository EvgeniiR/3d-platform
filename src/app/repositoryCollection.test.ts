import { describe, expect, it } from 'vitest';
import { MemorySceneRepository } from './memoryRepository';
import { createInitialState, reducer, toDocumentState } from './store';

function lesson(index: number) {
  return toDocumentState(
    reducer(createInitialState(), {
      type: 'set-scene-title',
      title: `Lesson ${String(index).padStart(3, '0')}`,
    }),
  );
}

describe('complete scene collection', () => {
  it('returns every saved lesson beyond the paginated limit without mixing namespaces', async () => {
    const device = new MemorySceneRepository();
    const account = device.inScope('account:teacher');
    const other = device.inScope('account:other');
    const documents = Array.from({ length: 73 }, (_, index) => lesson(index));
    for (const document of documents) await account.saveScene(document, null);
    await device.saveScene(lesson(100), null);
    await other.saveScene(lesson(200), null);
    const firstPage = await account.listScenes();
    expect(firstPage.items).toHaveLength(50);
    expect(firstPage.cursor).not.toBeNull();
    const all = await account.listAllScenes();
    expect(new Set(all.map((item) => item.documentId))).toEqual(new Set(documents.map((item) => item.documentId)));
    expect(all.some((item) => item.title === 'Lesson 100' || item.title === 'Lesson 200')).toBe(false);
    expect((await device.listAllScenes()).map((item) => item.title)).toEqual(['Lesson 100']);
    expect((await other.listAllScenes()).map((item) => item.title)).toEqual(['Lesson 200']);
  });

  it('a refreshed complete collection includes later saves and excludes explicit deletions', async () => {
    const repository = new MemorySceneRepository();
    const initial = Array.from({ length: 56 }, (_, index) => lesson(index));
    for (const document of initial) await repository.saveScene(document, null);
    const before = await repository.listAllScenes();
    const added = lesson(90);
    await repository.saveScene(added, null);
    await repository.deleteScene(initial[0].documentId);
    const after = await repository.listAllScenes();
    expect(before).toHaveLength(56);
    expect(after).toHaveLength(56);
    expect(after.some((item) => item.documentId === added.documentId)).toBe(true);
    expect(after.some((item) => item.documentId === initial[0].documentId)).toBe(false);
  });
});
