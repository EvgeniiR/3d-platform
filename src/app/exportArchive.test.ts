import { readablePayload } from '../test/documentPayload';
import { describe, expect, it, vi } from 'vitest';
import { envelopeDocument } from './document';
import { createDocumentArchive } from './exportArchive';
import { parseArchive } from './persist';
import { MemorySceneRepository } from './memoryRepository';
import { createInitialState, reducer, toDocumentState } from './store';

const NOW = '2026-10-13T12:00:00.000Z';

describe('archive export of current work', () => {
  it('includes the shown revision before autosave without replacing the named saved revision', async () => {
    const repository = new MemorySceneRepository();
    const saved = reducer(createInitialState(), { type: 'set-scene-title', title: 'A named lesson' });
    await repository.saveScene(toDocumentState(saved), null);
    await repository.saveDraft(toDocumentState(saved));
    const current = toDocumentState(reducer(saved, { type: 'set-template-param', key: 'a', value: '9' }));
    const archive = await createDocumentArchive(current, repository, NOW);
    expect(archive.draft?.payload).toEqual(current);
    expect(archive.draft?.revision).toBe(current.revision);
    expect(archive.scenes).toHaveLength(1);
    expect(readablePayload(archive.scenes[0]).scene.template?.params.a).toBe('4');
    expect(archive.scenes[0].documentId).toBe(current.documentId);
    expect(readablePayload(await repository.getDraft()).scene.template?.params.a).toBe('4');
    expect(parseArchive(JSON.parse(JSON.stringify(archive))).ok).toBe(true);
  });

  it('does not require a readable or writable draft to protect the work in memory', async () => {
    const repository = new MemorySceneRepository({ failWrites: true });
    const readDraft = vi.spyOn(repository, 'getDraft').mockRejectedValue(new Error('Draft storage is unavailable'));
    const state = reducer(createInitialState(), { type: 'set-template-param', key: 'a', value: '7' });
    const archive = await createDocumentArchive(toDocumentState(state), repository, NOW);
    expect(archive.draft?.payload.scene.template?.params.a).toBe('7');
    expect(archive.scenes).toEqual([]);
    expect(readDraft).not.toHaveBeenCalled();
  });

  it('includes a complete library beyond one page while retaining the document captured at the click', async () => {
    let state = createInitialState();
    const captured = toDocumentState(state);
    const scenes = Array.from({ length: 73 }, (_, index) =>
      envelopeDocument({ ...captured, documentId: `lesson-${index}` }, undefined, NOW),
    );
    let release!: (value: typeof scenes) => void;
    const repository = {
      listAllScenes: vi.fn(
        () =>
          new Promise<typeof scenes>((resolve) => {
            release = resolve;
          }),
      ),
    };
    const exporting = createDocumentArchive(captured, repository, NOW);
    state = reducer(state, { type: 'set-template-param', key: 'a', value: '11' });
    release(scenes);
    const archive = await exporting;
    expect(archive.scenes).toEqual(scenes);
    expect(archive.draft?.payload.scene.template?.params.a).toBe('4');
    expect(toDocumentState(state).scene.template?.params.a).toBe('11');
    expect(repository.listAllScenes).toHaveBeenCalledOnce();
  });

  it('rejects an unavailable complete library so a caller can offer retry instead of downloading a partial archive', async () => {
    const repository = { listAllScenes: vi.fn().mockRejectedValue(new Error('Library storage is unavailable')) };
    await expect(createDocumentArchive(toDocumentState(createInitialState()), repository, NOW)).rejects.toThrow(
      'Library storage is unavailable',
    );
  });
});
