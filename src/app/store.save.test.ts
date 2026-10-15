import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { copyDocument, type DocumentState } from './document';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';
import { run } from '../test/storeHarness';

const stepIds = ['coordinates', 'distance', 'answer'];

function preparedLesson(): AppState {
  return run(
    createInitialState(),
    { type: 'load-library-task', task: LIBRARY[0] },
    { type: 'solve' },
    { type: 'reveal-next', stepIds },
    { type: 'toggle-hide-answer' },
    { type: 'remember-construction', kind: 'midpoint' },
    { type: 'refit' },
  );
}

function savedVersion(state: AppState, copy = false): DocumentState {
  const captured = toDocumentState(state);
  const document = copy ? copyDocument(captured) : captured;
  return {
    ...document,
    revision: document.revision + 1,
    scene: { ...document.scene, title: 'Saved lesson' },
    provenance: { ...document.provenance, source: 'user' },
  };
}

function beginExactLine(state: AppState): AppState {
  return run(
    state,
    { type: 'set-mode', mode: 'draw' },
    {
      type: 'pick-face',
      ids: ['A', 'B', 'C', 'D'],
      hit: {
        corners: [
          [0, 0, 0],
          [4, 0, 0],
          [4, 4, 0],
          [0, 4, 0],
        ],
        at: [1, 1, 0],
      },
    },
  );
}

describe('save acknowledgment preserves the live lesson', () => {
  it.each([false, true])('adopts saved metadata without resetting prepared work (copy: %s)', (copy) => {
    const state = preparedLesson();
    const saved = savedVersion(state, copy);
    const after = reducer(state, { type: 'apply-saved', document: saved, base: state.revision, sourceDocumentId: state.documentId });
    expect(after.documentId).toBe(saved.documentId);
    expect(after.revision).toBe(saved.revision);
    expect(after.scene.title).toBe('Saved lesson');
    expect(after.provenance).toEqual(saved.provenance);
    expect(after.libraryTaskId).toBe(saved.provenance.libraryTaskId);
    expect(after.solved).toBe(true);
    expect(after.revealed).toBe(1);
    expect(after.hideAnswer).toBe(false);
    expect(after.activeStepId).toBe(stepIds[0]);
    expect(after.refitToken).toBe(state.refitToken);
    expect(after.scene.points).toBe(state.scene.points);
    expect(after.slots).toBe(state.slots);
    expect(after.history).toBe(state.history);
    expect(after.lastConstruction).toBe('midpoint');
  });

  it('retains workspace actions performed while the save is in flight', () => {
    const start = preparedLesson();
    const saved = savedVersion(start);
    const current = run(
      start,
      { type: 'reveal-next', stepIds },
      { type: 'set-active-slot', key: 'l1' },
      { type: 'refit' },
      { type: 'set-message', message: 'Continue selecting' },
    );
    expect(current.revision).toBe(start.revision);
    const after = reducer(current, { type: 'apply-saved', document: saved, base: start.revision, sourceDocumentId: start.documentId });
    expect(after.solved).toBe(true);
    expect(after.revealed).toBe(2);
    expect(after.activeStepId).toBe(stepIds[1]);
    expect(after.activeSlot).toBe('l1');
    expect(after.mode).toBe(current.mode);
    expect(after.refitToken).toBe(current.refitToken);
    expect(after.message).toBe(current.message);
  });

  it('preserves typed expressions instead of replacing them with their canonical storage form', () => {
    const state = reducer(createInitialState(), { type: 'set-template-param', key: 'a', value: '2,5' });
    const saved = savedVersion(state);
    expect(saved.scene.template?.params.a).toBe('2.5');
    const after = reducer(state, { type: 'apply-saved', document: saved, base: state.revision, sourceDocumentId: state.documentId });
    expect(after.templateParams.a).toBe('2,5');
    expect(after.scene.template).toBe(state.scene.template);
  });

  it.each(['cancel', 'finish'] as const)('keeps a provisional exact endpoint usable through %s', (ending) => {
    const start = createInitialState();
    const live = beginExactLine(start);
    const endpoint = live.pendingSegmentStart;
    expect(endpoint).not.toBeNull();
    expect(live.pendingSegmentPointIds).toEqual([endpoint]);
    expect(live.revision).toBe(start.revision);
    const saved = savedVersion(live);
    expect(saved.scene.points.some((point) => point.id === endpoint)).toBe(false);
    const after = reducer(live, { type: 'apply-saved', document: saved, base: live.revision, sourceDocumentId: live.documentId });
    expect(after.pendingSegmentStart).toBe(endpoint);
    expect(after.scene.points).toBe(live.scene.points);
    expect(after.pendingSegmentPointIds).toBe(live.pendingSegmentPointIds);
    const ended = reducer(after, ending === 'cancel' ? { type: 'cancel-segment' } : { type: 'pick-point', id: 'C' });
    expect(ended.pendingSegmentStart).toBeNull();
    expect(ended.scene.title).toBe('Saved lesson');
    if (ending === 'cancel') {
      expect(ended.scene.points).toEqual(start.scene.points);
      expect(ended.revision).toBe(saved.revision);
      expect(ended.history.past).toHaveLength(start.history.past.length);
    } else {
      expect(ended.scene.segments.some((segment) => segment.a === endpoint || segment.b === endpoint)).toBe(true);
      expect(reducer(ended, { type: 'undo' }).scene.title).toBe('Saved lesson');
    }
  });

  it('keeps a provisional sketch line and its chosen tools through save and completion', () => {
    const start = run(
      createInitialState(),
      { type: 'set-presentation', key: 'centerView', value: 'sketch' },
      { type: 'set-mode', mode: 'draw' },
    );
    const live = reducer(start, { type: 'sketch-draw-at', x: 1, y: 2 });
    const endpoint = live.pendingSketchLineStart;
    expect(endpoint).not.toBeNull();
    const saved = savedVersion(live);
    expect(saved.scene.sketch.points).toHaveLength(0);
    const after = reducer(live, { type: 'apply-saved', document: saved, base: live.revision, sourceDocumentId: live.documentId });
    expect(after.pendingSketchLineStart).toBe(endpoint);
    expect(after.scene.sketch).toBe(live.scene.sketch);
    expect(after.mode).toBe('draw');
    const finished = reducer(after, { type: 'sketch-draw-at', x: 5, y: 6 });
    expect(finished.scene.sketch.lines).toHaveLength(1);
    expect(finished.scene.title).toBe('Saved lesson');
  });

  it.each([
    { move: false, finish: 'drag-end' },
    { move: false, finish: 'drag-cancel' },
    { move: true, finish: 'drag-end' },
    { move: true, finish: 'drag-cancel' },
  ] as const)('preserves a drag and its saved title on $finish (moved: $move)', ({ move, finish }) => {
    const start = createInitialState();
    let live = run(start, { type: 'set-mode', mode: 'move' }, { type: 'drag-start', id: 'A' });
    if (move) live = reducer(live, { type: 'drag-move', id: 'A', at: [1, 1, 0] });
    const saved = savedVersion(live);
    expect(saved.scene.points).toEqual(start.scene.points);
    const after = reducer(live, { type: 'apply-saved', document: saved, base: live.revision, sourceDocumentId: live.documentId });
    expect(after.dragging).toBe(true);
    expect(after.dragTransaction).toBe(live.dragTransaction);
    expect(after.scene.points).toBe(live.scene.points);
    expect(after.refitToken).toBe(live.refitToken);
    const ended = reducer(after, { type: finish });
    expect(ended.dragging).toBe(false);
    expect(ended.scene.title).toBe('Saved lesson');
    if (!move || finish === 'drag-cancel') {
      expect(ended.scene.points).toEqual(start.scene.points);
      expect(ended.history.past).toHaveLength(start.history.past.length);
      expect(ended.revision).toBe(saved.revision);
    } else {
      expect(ended.scene.points).toBe(live.scene.points);
      expect(ended.revision).toBe(saved.revision + 1);
      expect(reducer(ended, { type: 'undo' }).scene.title).toBe('Saved lesson');
    }
  });

  it('keeps newer durable work and a pending construction when a stale save completes', () => {
    const start = createInitialState();
    const saved = savedVersion(start, true);
    const current = beginExactLine(reducer(start, { type: 'set-scene-title', title: 'Newer draft' }));
    expect(current.revision).toBeGreaterThan(start.revision);
    const after = reducer(current, { type: 'apply-saved', document: saved, base: start.revision, sourceDocumentId: start.documentId });
    expect(after.documentId).toBe(current.documentId);
    expect(after.scene).toBe(current.scene);
    expect(after.scene.title).toBe('Newer draft');
    expect(after.pendingSegmentStart).toBe(current.pendingSegmentStart);
    expect(after.history).toBe(current.history);
    expect(after.revision).toBeGreaterThan(Math.max(current.revision, saved.revision));
  });

  it.each([false, true])('ignores another document’s late save even with pending work (same revision: %s)', (sameRevision) => {
    const source = createInitialState();
    const saved = savedVersion(source, true);
    const otherDocument = copyDocument(toDocumentState(source));
    otherDocument.revision = sameRevision ? source.revision : source.revision + 5;
    const current = beginExactLine(reducer(source, { type: 'apply-document', document: otherDocument }));
    expect(current.documentId).not.toBe(source.documentId);
    expect(current.pendingSegmentStart).not.toBeNull();
    const after = reducer(current, { type: 'apply-saved', document: saved, base: source.revision, sourceDocumentId: source.documentId });
    expect(after).toBe(current);
  });

  it('still resets reveal, capture and camera fitting when the saved document is actually reopened', () => {
    const state = run(preparedLesson(), { type: 'set-active-slot', key: 'l1' });
    const saved = savedVersion(state);
    const reopened = reducer(state, { type: 'apply-document', document: saved });
    expect(reopened.solved).toBe(false);
    expect(reopened.revealed).toBe(0);
    expect(reopened.activeStepId).toBeNull();
    expect(reopened.hideAnswer).toBe(true);
    expect(reopened.activeSlot).toBeNull();
    expect(reopened.refitToken).toBe(state.refitToken + 1);
  });
});
