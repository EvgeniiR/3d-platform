import { describe, expect, it } from 'vitest';
import { argumentProgressTask } from './solutionProgress.argument.testSupport';
import { reconstructArgument, createArgumentOperation } from '../solve/argumentSelection';
import { MemorySceneRepository } from './memoryRepository';
import { readablePayload } from '../test/documentPayload';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { parseDocument, readDocumentFile } from './persist';
import { DOCUMENT_VERSION } from './document';
import { restoreWalkthroughProgress } from './solutionProgress';
import { applyDocumentState, createInitialState, toDocumentState } from './store';

const school = {
  version: 'guided-solution-exploration-v1',
  profile: 'checked-school-proof-v1',
  actions: 'school-proof-moves-v2',
  method: 'synthetic',
};

function legacySelection(alias: boolean) {
  const { state } = argumentProgressTask();
  const document = toDocumentState(state);
  const progress = document.solutionProgress!;
  const selected = progress.walkthrough!.selection;
  if (selected.kind !== 'argument') throw Error('Missing complete selected proof');
  return {
    ...document,
    version: 35,
    solutionProgress: {
      ...progress,
      exploration: { ...school, history: [], argument: selected.argument },
      walkthrough: {
        ...progress.walkthrough!,
        selection: {
          kind: 'exploration',
          exploration: {
            ...school,
            history: [],
            ...(alias ? { argumentFromActive: true } : { argument: selected.argument }),
          },
        },
      },
    },
  };
}

describe('migrated complete argument selection', () => {
  it.each([false, true])('retains a real selected proof with sibling alias %s and restores only fresh checked disclosure', (alias) => {
    const raw = legacySelection(alias);
    const parsed = parseDocument(JSON.parse(JSON.stringify(raw)));
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene).toEqual(raw.scene);
    expect(parsed.document.statement).toEqual(raw.statement);
    expect(parsed.document.solutionProgress).not.toHaveProperty('exploration');
    const state = applyDocumentState(createInitialState(), parsed.document);
    expect(state).toMatchObject({ solved: false, hideAnswer: true, revealed: 0 });
    const saved = parsed.document.solutionProgress!.walkthrough!;
    if (saved.selection.kind !== 'argument') throw Error('Lost complete selection');
    const published = reconstructArgument(
      saved.selection.argument.kind,
      { ...assembleSolveInput(state), method: state.solutionMethod, route: state.solutionRoute, scale: state.scale },
      saved.selection.argument,
      createArgumentOperation(),
    );
    if (published.status !== 'published') throw Error(published.reason);
    expect(restoreWalkthroughProgress(saved, published.solution, published.diagnostics).status).toBe('ready');
  });

  it('keeps the migrated whole argument through files and ordinary repository saves', async () => {
    const raw = legacySelection(true);
    const file = await readDocumentFile(new File([JSON.stringify(raw)], 'lesson.json', { type: 'application/json' }));
    if (file.kind !== 'document') throw Error(JSON.stringify(file));
    const repository = new MemorySceneRepository();
    await repository.saveDraft(file.document);
    expect(readablePayload(await repository.getDraft()).solutionProgress).toEqual(file.document.solutionProgress);
    expect(file.document.scene).toEqual(raw.scene);
  });

  it('rejects a malformed complete selector rather than treating it as proof authority', () => {
    const raw = legacySelection(false);
    Object.assign(raw.solutionProgress.walkthrough.selection.exploration, { argument: { invalid: true } });
    const parsed = parseDocument(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.some(({ path }) => path === 'solutionProgress')).toBe(true);
  });

  it('keeps future documents incompatible instead of guessing at proof intent', () => {
    expect(parseDocument({ ...legacySelection(true), version: DOCUMENT_VERSION + 1 }).ok).toBe(false);
  });
});
