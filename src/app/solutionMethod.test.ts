import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import type { SolutionMethod } from '../solve/types';
import { DOCUMENT_VERSION } from './document';
import { parseDocument } from './persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from './store';

const methods: SolutionMethod[] = ['coordinate', 'synthetic', 'volume'];

function shownLesson() {
  let state = reducer(createInitialState(), { type: 'solve' });
  state = reducer(state, { type: 'reveal-all', stepIds: ['given', 'construction', 'answer'] });
  return reducer(state, { type: 'toggle-hide-answer' });
}

describe('the prepared solution method', () => {
  it.each(methods)('round-trips the %s code without importing classroom reveal state', (method) => {
    const state = reducer(shownLesson(), { type: 'set-solution-method', method });
    const document = toDocumentState(state);
    expect(document.solutionMethod).toBe(method);
    expect(document).not.toHaveProperty('revealed');
    expect(document).not.toHaveProperty('hideAnswer');
    const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const opened = applyDocumentState(shownLesson(), parsed.document);
    expect(opened.solutionMethod).toBe(method);
    expect(opened.scene).toEqual(state.scene);
    expect(opened.solved).toBe(false);
    expect(opened.solutionStale).toBe(false);
    expect(opened.revealed).toBe(0);
    expect(opened.activeStepId).toBeNull();
    expect(opened.activeSlot).toBeNull();
    expect(opened.hideAnswer).toBe(true);
  });

  it.each(methods.flatMap((from) => methods.filter((to) => to !== from).map((to) => [from, to] as const)))(
    'switches %s to %s without changing the question, camera or undo history',
    (from, to) => {
      let state = reducer(createInitialState(), { type: 'set-solution-method', method: from });
      state = reducer(state, { type: 'solve' });
      state = reducer(state, { type: 'reveal-all', stepIds: ['given', 'answer'] });
      state = reducer(state, { type: 'toggle-hide-answer' });
      const changed = reducer(state, { type: 'set-solution-method', method: to });
      expect(changed.solutionMethod).toBe(to);
      expect(changed.scene).toBe(state.scene);
      expect(changed.slots).toBe(state.slots);
      expect(changed.statement).toBe(state.statement);
      expect(changed.refitToken).toBe(state.refitToken);
      expect(changed.history).toBe(state.history);
      expect(changed.revision).toBe(state.revision + 1);
      expect(changed.solved).toBe(true);
      expect(changed.solutionStale).toBe(false);
      expect(changed.revealed).toBe(0);
      expect(changed.activeStepId).toBeNull();
      expect(changed.hideAnswer).toBe(true);
      expect(reducer(changed, { type: 'set-solution-method', method: to })).toBe(changed);
    },
  );

  it('retains the chosen method after changes that require a new proof', () => {
    let state = reducer(shownLesson(), { type: 'set-solution-method', method: 'volume' });
    state = reducer(state, { type: 'set-template-param', key: 'a', value: '7' });
    expect(state.solutionMethod).toBe('volume');
    expect(state.solved).toBe(false);
    expect(state.solutionStale).toBe(true);
    const scaled = reducer(state, { type: 'set-scale', scale: SYMBOL_SCALE });
    expect(scaled.solutionMethod).toBe('volume');
    expect(scaled.solved).toBe(false);
  });

  it('preserves a newer method when an earlier save acknowledges the document', () => {
    const state = shownLesson();
    const saved = toDocumentState(state);
    const changed = reducer(state, { type: 'set-solution-method', method: 'coordinate' });
    const acknowledged = reducer(changed, {
      type: 'apply-saved',
      document: saved,
      base: state.revision,
      sourceDocumentId: state.documentId,
    });
    expect(acknowledged.solutionMethod).toBe('coordinate');
    expect(acknowledged.revision).toBeGreaterThan(saved.revision);
    expect(acknowledged.hideAnswer).toBe(true);
  });

  it.each(Array.from({ length: 11 }, (_, index) => index + 6))('keeps the coordinate explanation when migrating version %s', (version) => {
    const current = toDocumentState(createInitialState());
    const { solutionMethod: _method, ...legacy } = current;
    const parsed = parseDocument({ ...legacy, version });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.solutionMethod).toBe('coordinate');
    expect(parsed.document.slots).toEqual(current.slots);
  });

  it.each(['Геометрический', 'unknown', '', null, false, 2, {}])(
    'refuses an unrecognised saved method instead of silently changing the explanation: %j',
    (solutionMethod) => {
      const parsed = parseDocument({ ...toDocumentState(createInitialState()), solutionMethod });
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.errors.map((error) => error.path)).toContain('solutionMethod');
    },
  );

  it('opens a fresh task with the geometric method where its kind has one, and the first method otherwise', () => {
    let state = createInitialState();
    expect(state).toMatchObject({ solutionMethod: 'synthetic', methodDefaulted: true });
    state = reducer(state, { type: 'set-task-kind', kind: 'plane-equation' });
    expect(state.solutionMethod).toBe('coordinate');
    state = reducer(state, { type: 'set-task-kind', kind: 'segment-length' });
    expect(state.solutionMethod).toBe('synthetic');
  });

  it('keeps a replacement of the default a default and a teacher choice a choice', () => {
    const replaced = reducer(createInitialState(), { type: 'set-solution-method', method: 'coordinate', fallback: true });
    expect(replaced).toMatchObject({ solutionMethod: 'coordinate', methodDefaulted: true });
    expect(reducer(replaced, { type: 'set-task-kind', kind: 'segment-length' }).solutionMethod).toBe('synthetic');
    const chosen = reducer(createInitialState(), { type: 'set-solution-method', method: 'coordinate' });
    expect(chosen.methodDefaulted).toBe(false);
    expect(reducer(chosen, { type: 'set-task-kind', kind: 'segment-length' }).solutionMethod).toBe('coordinate');
  });

  it('opens a saved document with the method it stores, never as a default', () => {
    const stored = toDocumentState(reducer(createInitialState(), { type: 'set-solution-method', method: 'coordinate' }));
    const opened = applyDocumentState(createInitialState(), stored);
    expect(opened).toMatchObject({ solutionMethod: 'coordinate', methodDefaulted: false });
  });
});
