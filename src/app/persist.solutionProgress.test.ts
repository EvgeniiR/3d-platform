import { readablePayload } from '../test/documentPayload';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DOCUMENT_VERSION, publicationPayload } from './document';
import { parseArchive, parseDocument, readDocumentFile } from './persist';
import { initialProgress, progressTask } from './solutionProgress.testSupport';
import { SOLUTION_PROGRESS_LIMITS } from './solutionProgress';
import { createInitialState, reducer, toDocumentState } from './store';
import { MemorySceneRepository } from './memoryRepository';
import { IndexedDbSceneRepository } from './indexedDbRepository';
import { CloudSync } from './cloud';
import { MemoryCloudBackend, cloudDraft, cloudScenes, emptyMemoryCloudAccount } from '../testing/memoryCloud';
import { shareRecord } from './share';

beforeAll(() => vi.stubGlobal('IDBKeyRange', IDBKeyRange));
afterAll(() => vi.unstubAllGlobals());

function document() {
  const state = progressTask('2,5');
  return toDocumentState({ ...state, scene: { ...state.scene, title: 'Prepared problem' }, solutionProgress: initialProgress(state) });
}

describe('versioned solution progress document boundary', () => {
  it('round trips canonical intent through JSON and file import without restoring facts or disclosure', async () => {
    const saved = document(),
      text = JSON.stringify(saved);
    const parsed = parseDocument(JSON.parse(text));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.solutionProgress).toEqual(saved.solutionProgress);
    expect(parsed.warnings).toEqual([]);
    const file = await readDocumentFile(new File([text], 'lesson.json', { type: 'application/json' }));
    expect(file.kind).toBe('document');
    if (file.kind !== 'document') return;
    expect(file.document.solutionProgress).toEqual(saved.solutionProgress);
    const restored = reducer(createInitialState(), { type: 'apply-document', document: file.document });
    expect(restored).toMatchObject({ solved: false, revealed: 0, hideAnswer: true, walkthrough: null });
    const plain = JSON.stringify(saved.solutionProgress);
    for (const forbidden of ['session', 'world', 'ref', 'snapshot', 'givens', 'proven', 'tex', 'answerTex'])
      expect(plain).not.toContain(`"${forbidden}"`);
  });

  it('migrates an existing scene-only-progress format and refuses a newer document without deleting work', () => {
    const { solutionProgress: _progress, ...old } = document();
    const parsed = parseDocument({ ...old, version: 25 });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.document.version).toBe(DOCUMENT_VERSION);
      expect(parsed.document.solutionProgress).toBeUndefined();
      expect(parsed.document.scene).toEqual(old.scene);
    }
    const future = parseDocument({ ...old, version: DOCUMENT_VERSION + 1 });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.errors.map(({ path }) => path)).toEqual(['version']);
  });

  it('keeps the lesson and reports malformed, forged or oversized progress instead of accepting authority', () => {
    const saved = document(),
      progress = saved.solutionProgress!;
    const malformed = [
      { ...progress, version: 2 },
      { ...progress, basis: 'localized problem title' },
      { ...progress, session: 'forged-live-session' },
      { ...progress, source: { ...progress.source, points: ['A', 'A'] } },
      { ...progress, exploration: { ...progress.exploration!, history: Array(SOLUTION_PROGRESS_LIMITS.history + 1).fill({}) } },
      {
        ...progress,
        exploration: {
          ...progress.exploration!,
          history: [
            {
              kind: 'perform',
              target: { kind: 'triangle-area', triangle: ['A', 'P', 'Q'] },
              action: { kind: 'heron-area', triangle: ['A', 'P', 'Q'], proof: 'forged' },
              automatic: false,
            },
          ],
        },
      },
      { ...progress, source: { ...progress.source, segments: Array.from({ length: 512 }, (_, index) => `${index}-${'x'.repeat(200)}`) } },
    ];
    for (const invalid of malformed) {
      const parsed = parseDocument({ ...saved, solutionProgress: invalid });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.scene).toEqual(saved.scene);
      expect(parsed.document.solutionProgress).toBeUndefined();
      expect(parsed.warnings.map(({ path }) => path)).toEqual(['solutionProgress']);
    }
  });

  it('retains progress in explicit share snapshots and removes it from a public catalog problem', () => {
    const saved = document();
    expect(shareRecord(saved, saved.scene.title).payload.solutionProgress).toEqual(saved.solutionProgress);
    expect(publicationPayload(saved).solutionProgress).toBeUndefined();
    expect(saved.solutionProgress).toBeDefined();
    expect(publicationPayload(saved).scene).toEqual(saved.scene);
  });
});

describe('solution progress uses the ordinary durable payload', () => {
  it.each(['memory', 'IndexedDB'] as const)('retains the same progress in draft and named lesson on %s', async (backend) => {
    const repository = backend === 'memory' ? new MemorySceneRepository() : new IndexedDbSceneRepository('device', new IDBFactory());
    const saved = document();
    await repository.saveDraft(saved);
    await repository.saveScene(saved, null);
    expect(readablePayload(await repository.getDraft()).solutionProgress).toEqual(saved.solutionProgress);
    expect(readablePayload(await repository.getScene(saved.documentId)).solutionProgress).toEqual(saved.solutionProgress);
    const archive = parseArchive({
      format: 'stereometry-archive',
      version: 1,
      exportedAt: '2026-10-23T12:00:00Z',
      draft: await repository.getDraft(),
      scenes: await repository.listAllScenes(),
    });
    expect(archive.ok && archive.archive.draft?.payload.solutionProgress).toEqual(saved.solutionProgress);
  });

  it('uploads and reloads the same named and draft payload through existing cloud synchronization', async () => {
    const repository = new MemorySceneRepository().inScope('account:teacher');
    const account = emptyMemoryCloudAccount();
    const backend = new MemoryCloudBackend('teacher', account, new Map());
    const saved = document();
    await repository.saveDraft(saved);
    await repository.saveScene(saved, null);
    await new CloudSync(repository, backend, () => {}).run();
    expect(cloudDraft(account)?.payload.solutionProgress).toEqual(saved.solutionProgress);
    expect(cloudScenes(account)[0]?.payload.solutionProgress).toEqual(saved.solutionProgress);
    const otherDevice = new MemorySceneRepository().inScope('account:teacher');
    await new CloudSync(otherDevice, backend, () => {}).run();
    expect(readablePayload(await otherDevice.getScene(saved.documentId)).solutionProgress).toEqual(saved.solutionProgress);
  });
});
