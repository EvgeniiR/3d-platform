import { readablePayload } from '../test/documentPayload';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { DOCUMENT_VERSION, publicationPayload } from './document';
import { parseArchive, parseDocument, readDocumentFile } from './persist';
import { MemorySceneRepository } from './memoryRepository';
import { MemoryCloudBackend, cloudDraft, emptyMemoryCloudAccount } from '../testing/memoryCloud';
import { CloudSync } from './cloud';
import { shareRecord } from './share';
import { applyDocumentState, createInitialState, toDocumentState } from './store';
import { nativeIntent, nativeProgress, nativeProgressState } from './solutionProgress.native.testSupport';
import { completedProgress, progressTask, replayIntent, value } from './solutionProgress.testSupport';
import { restoreWalkthroughProgress, solutionProgressCompatibility, solutionSourceFingerprint } from './solutionProgress';
import type { StoredSolutionProgress } from './solutionProgress';

afterEach(() => setAppLocale('ru'));
function preparedNative() {
  const state = nativeProgressState(),
    progress = nativeProgress(state);
  const selected = nativeIntent('fan');
  const withSelection: StoredSolutionProgress = {
    ...progress,
    walkthrough: {
      selection: { kind: 'exploration', exploration: selected },
      proof: `sp1:${'0'.repeat(32)}`,
      stepIds: ['a-stored-stage'],
      revealed: 1,
      stage: 'full',
      activeStepId: 'a-stored-stage',
      stepPlaneId: null,
      hideAnswer: false,
      view: 'card',
    },
  };
  return toDocumentState({ ...state, solutionProgress: withSelection });
}

describe('native progress uses one forward-compatible durable document boundary', () => {
  it('retains independent active and selected intents through JSON, files, archive and explicit shares, while load trusts neither', async () => {
    const saved = preparedNative(),
      progress = saved.solutionProgress!;
    expect(saved.version).toBe(DOCUMENT_VERSION);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const parsed = parseDocument(JSON.parse(JSON.stringify(saved)));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.warnings).toEqual([]);
      expect(parsed.document.solutionProgress).toEqual(progress);
      const restored = applyDocumentState(createInitialState(), parsed.document);
      expect(solutionProgressCompatibility(progress, restored)).toBe('ready');
      expect(restored).toMatchObject({ solved: false, revealed: 0, hideAnswer: true, walkthrough: null });
      const stored = parsed.document.solutionProgress!;
      const selected = JSON.stringify(stored.walkthrough!.selection);
      stored.exploration!.history.length = 0;
      expect(JSON.stringify(stored.walkthrough!.selection)).toBe(selected);
    }
    const file = await readDocumentFile(new File([JSON.stringify(saved)], 'native-lesson.json', { type: 'application/json' }));
    expect(file.kind === 'document' && file.document.solutionProgress).toEqual(progress);
    const repository = new MemorySceneRepository();
    await repository.saveDraft(saved);
    await repository.saveScene(saved, null);
    const archived = parseArchive({
      format: 'stereometry-archive',
      version: 1,
      exportedAt: '2026-10-23T12:00:00Z',
      draft: await repository.getDraft(),
      scenes: await repository.listAllScenes(),
    });
    expect(archived.ok && archived.archive.draft?.payload.solutionProgress).toEqual(progress);
    expect(archived.ok && archived.archive.scenes[0].payload.solutionProgress).toEqual(progress);
    expect(shareRecord(saved, saved.scene.title).payload.solutionProgress).toEqual(progress);
    expect(publicationPayload(saved).solutionProgress).toBeUndefined();
    const selectedOnly = { ...saved, solutionProgress: { ...progress, exploration: undefined, surface: 'walkthrough' as const } };
    const parsedSelected = parseDocument(selectedOnly);
    expect(parsedSelected.ok && parsedSelected.document.solutionProgress?.walkthrough).toEqual(progress.walkthrough);
  });

  it('retains the native profile in ordinary local and cloud named/draft round trips', async () => {
    const saved = preparedNative(),
      first = new MemorySceneRepository().inScope('account:teacher');
    const account = emptyMemoryCloudAccount();
    const backend = new MemoryCloudBackend('teacher', account, new Map());
    await first.saveDraft(saved);
    await first.saveScene(saved, null);
    await new CloudSync(first, backend, () => {}).run();
    const second = new MemorySceneRepository().inScope('account:teacher');
    await new CloudSync(second, backend, () => {}).run();
    expect(readablePayload(await second.getScene(saved.documentId)).solutionProgress).toEqual(saved.solutionProgress);
    expect(readablePayload(await first.getDraft()).solutionProgress).toEqual(saved.solutionProgress);
    expect(cloudDraft(account)?.payload.solutionProgress).toEqual(saved.solutionProgress);
  });

  it('migrates an actual version26 school-proof argument without changing its intent bytes, source basis or fresh restoration', () => {
    const original = progressTask('2,5'),
      completed = completedProgress(original);
    const saved = toDocumentState({ ...original, solutionProgress: completed.progress });
    const progressBytes = JSON.stringify(saved.solutionProgress);
    const parsed = parseDocument({ ...saved, version: 26 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(JSON.stringify(parsed.document.solutionProgress)).toBe(progressBytes);
    expect(parsed.warnings).toEqual([]);
    const current = applyDocumentState(createInitialState(), parsed.document),
      walked = parsed.document.solutionProgress!.walkthrough!;
    expect(solutionSourceFingerprint(current)).toBe(completed.progress.basis);
    expect(solutionProgressCompatibility(parsed.document.solutionProgress, current)).toBe('ready');
    if (walked.selection.kind !== 'exploration') throw new Error('Expected the saved school-proof selection');
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fresh = replayIntent(current, walked.selection.exploration);
      const published = value(fresh.session.complete(fresh.view.state));
      expect(restoreWalkthroughProgress(walked, published.solution, published.evidence).status).toBe('ready');
      fresh.session.cancel();
    }
  });

  it('keeps a lesson and explicitly warns about unsupported native intent without restoring its disclosure', () => {
    const saved = preparedNative();
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const parsed = parseDocument({
        ...saved,
        solutionProgress: { ...saved.solutionProgress!, exploration: { ...nativeIntent(), actions: 'future-native-actions' } },
      });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.scene).toEqual(saved.scene);
      expect(parsed.document.solutionProgress).toBeUndefined();
      expect(parsed.warnings.map(({ path }) => path)).toEqual(['solutionProgress']);
      expect(parsed.warnings[0].message.length).toBeGreaterThan(0);
      expect(applyDocumentState(createInitialState(), parsed.document)).toMatchObject({ solved: false, revealed: 0, hideAnswer: true });
    }
  });
});
