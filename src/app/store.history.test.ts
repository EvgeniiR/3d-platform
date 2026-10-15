import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { LIBRARY } from '../tasks/library';
import { createInitialState, reducer, restoreDraftHistory, toDocumentState, toDraftHistoryRecord, type AppState } from './store';
import { run } from '../test/storeHarness';

/** The figure's faces are derived from the vertices — the scene no longer holds them. */
function faceIdsOf(state: AppState): string[][] {
  return computeFigure(state.scene, resolveScene(state.scene)).faces.map((face) => face.ids);
}

describe('undoing an action', () => {
  it('undoes and redoes a coordinate edit', () => {
    const start = createInitialState();
    const id = start.scene.points[0].id;
    const before = start.scene;

    const edited = run(start, { type: 'set-point-coord', id, axis: 'x', value: '7' });
    const undone = reducer(edited, { type: 'undo' });
    expect(undone.scene).toBe(before);

    const redone = reducer(undone, { type: 'redo' });
    expect(redone.scene).toBe(edited.scene);
  });

  it('a whole drag is undone in one step', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'move' });
    const point = start.scene.points[0];
    const before = start.scene;

    let state = reducer(start, { type: 'drag-start', id: point.id });
    for (const dx of [1, 2, 3, 4]) {
      state = reducer(state, { type: 'drag-move', id: point.id, at: [dx, 0, 0] });
    }
    state = reducer(state, { type: 'drag-end' });

    expect(state.history.past).toHaveLength(1);
    expect(reducer(state, { type: 'undo' }).scene).toBe(before);
  });

  it('an interrupted gesture returns the point and leaves no undo step', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'move' });
    const point = start.scene.points[0];
    const before = start.scene;

    let state = reducer(start, { type: 'drag-start', id: point.id });
    for (const dx of [1, 2, 3]) {
      state = reducer(state, { type: 'drag-move', id: point.id, at: [dx, 0, 0] });
    }
    expect(state.scene).not.toBe(before);

    state = reducer(state, { type: 'drag-cancel' });
    expect(state.scene).toBe(before);
    expect(state.dragging).toBe(false);
    expect(state.history.past).toHaveLength(0);
  });

  it('a drag without displacement leaves no trace in the history', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'move' });
    const point = start.scene.points[0];
    const state = run(start, { type: 'drag-start', id: point.id }, { type: 'drag-end' });
    expect(state.history.past).toHaveLength(0);
  });

  it('character-by-character typing in one field is one step, different fields are different steps', () => {
    const start = createInitialState();
    const id = start.scene.points[0].id;
    const typed = run(
      start,
      { type: 'set-point-coord', id, axis: 'x', value: '1' },
      { type: 'set-point-coord', id, axis: 'x', value: '12' },
      { type: 'set-point-coord', id, axis: 'x', value: '123' },
    );
    expect(typed.history.past).toHaveLength(1);

    const twoFields = run(typed, { type: 'set-point-coord', id, axis: 'y', value: '5' });
    expect(twoFields.history.past).toHaveLength(2);
  });

  it('choosing task data belongs to the coherent history, while a temporary mode does not', () => {
    const start = createInitialState();
    const state = run(
      start,
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: start.scene.points[0].id },
      { type: 'pick-point', id: start.scene.points[1].id },
      { type: 'set-mode', mode: 'move' },
    );
    expect(state.history.past).toHaveLength(2);
    const undone = reducer(state, { type: 'undo' });
    expect(undone.slots.l1).toEqual([start.scene.points[0].id]);
  });

  it('the history depth is limited', () => {
    let state: AppState = createInitialState();
    const id = state.scene.points[0].id;
    for (let i = 0; i < 40; i += 1) {
      state = reducer(state, { type: 'rename-point', id, name: `V${i}` });
      state = reducer(state, { type: 'add-vertex' });
    }
    expect(state.history.past.length).toBeLessThanOrEqual(30);
  });

  it('does not evict the oldest history entry for a cancelled or net-zero drag at the cap', () => {
    let capped = createInitialState();
    for (let index = 0; index < 35; index += 1) capped = reducer(capped, { type: 'add-vertex' });
    expect(capped.history.past).toHaveLength(30);
    const future = capped.history.past[0];
    capped = { ...capped, history: { past: capped.history.past, future: [future] } };
    const history = capped.history;
    const point = capped.scene.points[0];

    const started = reducer(capped, { type: 'drag-start', id: point.id });
    expect(started.history.past).toHaveLength(31);
    expect(reducer(started, { type: 'drag-cancel' }).history).toEqual(history);
    expect(reducer(started, { type: 'drag-end' }).history).toEqual(history);
  });

  it('an opened task starts the history afresh', () => {
    const start = createInitialState();
    const edited = run(start, { type: 'set-point-coord', id: start.scene.points[0].id, axis: 'x', value: '7' });
    expect(edited.history.past).toHaveLength(1);

    const loaded = reducer(edited, { type: 'load-library-task', task: LIBRARY[0] });
    expect(loaded.history.past).toHaveLength(0);
    expect(reducer(loaded, { type: 'undo' })).toBe(loaded);
  });

  it('restores the bounded local undo stack only beside the matching draft revision', () => {
    const start = createInitialState();
    const edited = reducer(start, { type: 'rename-point', id: start.scene.points[0].id, name: 'X' });
    const document = toDocumentState(edited);
    const record = toDraftHistoryRecord(edited);
    const restored = reducer(createInitialState(), {
      type: 'apply-document',
      document,
      history: restoreDraftHistory(document, record),
    });

    expect(restored.history.past).toHaveLength(1);
    expect(reducer(restored, { type: 'undo' }).scene.points[0].name).toBe(start.scene.points[0].name);
    expect(restoreDraftHistory({ ...document, revision: document.revision + 1 }, record).past).toEqual([]);
  });

  it('keeps both restored history stacks bounded while Undo and Redo alternate', () => {
    const start = createInitialState();
    const edited = reducer(start, { type: 'rename-point', id: start.scene.points[0].id, name: 'X' });
    const document = toDocumentState(edited);
    const origin = toDraftHistoryRecord(edited).history.past[0];
    const restored = restoreDraftHistory(document, {
      version: 1,
      documentId: document.documentId,
      revision: document.revision,
      history: {
        past: Array.from({ length: 30 }, () => origin),
        future: Array.from({ length: 30 }, () => origin),
      },
    });
    let state: AppState = { ...edited, history: restored };

    expect(reducer(state, { type: 'undo' }).history.future).toHaveLength(30);
    expect(reducer(state, { type: 'redo' }).history.past).toHaveLength(30);
    for (let index = 0; index < 20; index += 1) {
      state = reducer(state, { type: index % 2 === 0 ? 'undo' : 'redo' });
      expect(state.history.past.length).toBeLessThanOrEqual(30);
      expect(state.history.future.length).toBeLessThanOrEqual(30);
    }
  });

  it('preserves solution progress through restored presentation history with cloned slots', () => {
    const start = createInitialState();
    const titled = reducer(start, { type: 'set-scene-title', title: 'Для показа' });
    const document = toDocumentState(titled);
    const serializedRecord = JSON.parse(JSON.stringify(toDraftHistoryRecord(titled)));
    const restored = reducer(createInitialState(), {
      type: 'apply-document',
      document,
      history: restoreDraftHistory(document, serializedRecord),
    });
    const prepared: AppState = {
      ...restored,
      solved: true,
      solutionStale: false,
      revealed: 2,
      activeStepId: 'prepared-step',
    };

    const undone = reducer(prepared, { type: 'undo' });
    expect(undone).toMatchObject({ solved: true, solutionStale: false, revealed: 2, activeStepId: 'prepared-step' });
    const redone = reducer(undone, { type: 'redo' });
    expect(redone).toMatchObject({ solved: true, solutionStale: false, revealed: 2, activeStepId: 'prepared-step' });
  });

  it('undo also restores the slots lost together with a point', () => {
    const start = createInitialState();
    const chosen = run(start, { type: 'pick-point', id: start.scene.points[0].id }, { type: 'pick-point', id: start.scene.points[1].id });
    const removed = reducer(chosen, { type: 'remove-point', id: start.scene.points[0].id });
    expect(removed.slots.l1).not.toContain(start.scene.points[0].id);

    const undone = reducer(removed, { type: 'undo' });
    expect(undone.slots.l1).toEqual(chosen.slots.l1);
    expect(undone.scene.points).toHaveLength(8);
  });
});

describe('the way back stands beside the loss', () => {
  /** A face diagonal: a segment that can be deleted, unlike an edge. */
  function withDrawnSegment(): { state: AppState; id: string } {
    const start = createInitialState();
    const face = faceIdsOf(start)[0];
    const state = reducer(start, { type: 'add-segment', a: face[0], b: face[2] });
    return { state, id: state.scene.segments[0].id };
  }

  it('names the deleted segment and offers it back', () => {
    const { state, id } = withDrawnSegment();
    const removed = reducer(state, { type: 'remove-segment', id });
    expect(removed.scene.segments).toHaveLength(0);
    expect(removed.message?.text).toContain('Отрезок');
    expect(removed.message?.undo).toBe(true);

    // One step: what the line spoke about is exactly what comes back.
    expect(reducer(removed, { type: 'undo' }).scene.segments).toHaveLength(1);
  });

  it('calls a deleted point by its kind: a vertex is a vertex', () => {
    const start = createInitialState();
    const vertex = faceIdsOf(start)[0][0];
    const removed = reducer(start, { type: 'remove-point', id: vertex });
    expect(removed.message?.text).toMatch(/^Вершина \S+ удалена/);
    expect(removed.message?.undo).toBe(true);

    const aux = reducer(start, {
      type: 'add-derived-point',
      name: 'M',
      def: { kind: 'coords', x: '1', y: '1', z: '1' },
    });
    const gone = reducer(aux, { type: 'remove-point', id: aux.scene.points.find((p) => p.name === 'M')!.id });
    expect(gone.message?.text).toBe('Точка M удалена');
  });

  it('a deleted circle and a deleted solid name themselves too', () => {
    const start = createInitialState();
    const withCircle = reducer(start, {
      type: 'add-face-circle',
      kind: 'face-incircle',
      refs: faceIdsOf(start)[0],
    });
    const noCircle = reducer(withCircle, { type: 'remove-circle', id: withCircle.scene.circles[0].id });
    expect(noCircle.message?.text).toContain('окружность');
    expect(noCircle.message?.text).toContain('удалена');
    expect(noCircle.message?.undo).toBe(true);

    const axis = run(
      start,
      { type: 'add-derived-point', name: 'O', def: { kind: 'coords', x: '2', y: '2', z: '0' } },
      { type: 'add-derived-point', name: 'S', def: { kind: 'coords', x: '2', y: '2', z: '6' } },
      { type: 'add-body', body: { kind: 'cone', base: 'O', apex: 'S', radius: { kind: 'expr', value: '2' } } },
    );
    const noBody = reducer(axis, { type: 'remove-body', id: axis.scene.bodies[0].id });
    expect(noBody.message?.text).toContain('Конус удалён');
    expect(noBody.message?.undo).toBe(true);
  });

  it('a refusal does not pretend to be undoable', () => {
    const start = createInitialState();
    const again = reducer(start, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: faceIdsOf(start)[0][0], b: faceIdsOf(start)[0][1] },
    });
    const twin = reducer(again, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: faceIdsOf(start)[0][0], b: faceIdsOf(start)[0][1] },
    });
    expect(twin.message?.undo).toBeUndefined();
  });

  it('removing an object that is not there reports no loss', () => {
    const start = createInitialState();
    expect(reducer(start, { type: 'remove-point', id: 'нет-такой' })).toBe(start);
    expect(reducer(start, { type: 'remove-circle', id: 'нет-такой' })).toBe(start);
    expect(reducer(start, { type: 'remove-body', id: 'нет-такой' })).toBe(start);
  });

  it('keeps the line out of the document and out of undo history', () => {
    const { state, id } = withDrawnSegment();
    const removed = reducer(state, { type: 'remove-segment', id });
    const document = toDocumentState(removed);
    expect(JSON.stringify(document)).not.toContain('удалён');
    // An undo snapshot holds mathematics, not the line under the drawing.
    expect(removed.history.past.at(-1)).not.toHaveProperty('message');
  });
});
