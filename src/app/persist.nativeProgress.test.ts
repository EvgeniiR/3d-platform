import { describe, expect, it } from 'vitest';
import { parseDocument } from './persist';
import { progressTask, initialProgress } from './solutionProgress.testSupport';
import { applyDocumentState, createInitialState, toDocumentState } from './store';

const native = {
  version: 'guided-solution-exploration-v1',
  profile: 'native-section-area-exploration-v1',
  actions: 'native-section-school-actions-v1',
  method: 'synthetic',
  history: [],
};

describe('retired native progress document migration', () => {
  it('keeps teacher geometry and text while reopening history-only native selections with hidden results', () => {
    const state = progressTask();
    const ordinary = initialProgress(state);
    const document = toDocumentState(state);
    const parsed = parseDocument({
      ...document,
      version: 35,
      solutionProgress: {
        ...ordinary,
        exploration: native,
        walkthrough: { ...ordinary.walkthrough, selection: { kind: 'exploration', exploration: native } },
      },
    });
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    expect(parsed.document.scene).toEqual(document.scene);
    expect(parsed.document.statement).toEqual(document.statement);
    expect(parsed.document.solutionProgress).toBeUndefined();
    expect(parsed.warnings.some(({ path }) => path === 'solutionProgress')).toBe(true);
    expect(applyDocumentState(createInitialState(), parsed.document)).toMatchObject({ solved: false, revealed: 0, hideAnswer: true });
  });

  it('keeps independently selected ordinary disclosure when removing the native active prefix', () => {
    const state = progressTask();
    const progress = initialProgress(state);
    const parsed = parseDocument({ ...toDocumentState(state), version: 35, solutionProgress: { ...progress, exploration: native } });
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    expect(parsed.document.solutionProgress).toEqual(progress);
    expect(parsed.document.solutionProgress).not.toHaveProperty('exploration');
  });
});
