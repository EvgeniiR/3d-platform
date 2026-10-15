import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE, SYMBOL_SCALE } from '../math/dimension';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay } from '../model/sceneNames';
import { LIBRARY } from '../tasks/library';
import { validateDocumentState } from './persist';
import { createInitialState, reducer, toDocumentState, toDraftHistoryRecord, type Action, type AppState } from './store';
import { run } from '../test/storeHarness';

/** A cube face and the coordinates of its vertices — what the scene hands over on a click. */
function firstFace(state: AppState): { ids: string[]; corners: [number, number, number][] } {
  const raw = faceIdsOf(state)[0];
  if (!raw) throw new Error('у куба должны быть грани');
  const face = faceRefsForDisplay(state.scene, raw);
  const resolved = resolveScene(state.scene);
  const corners = face.map((id) => {
    const position = resolved.byId.get(id)?.position;
    if (!position) throw new Error('вершина грани не вычислилась');
    return vApprox(position);
  });
  return { ids: face, corners };
}

/** The figure's faces are derived from the vertices — the scene no longer holds them. */
function faceIdsOf(state: AppState): string[][] {
  return computeFigure(state.scene, resolveScene(state.scene)).faces.map((face) => face.ids);
}

/** A click on a face at the given point (in world coordinates). */
function clickFace(state: AppState, at: [number, number, number]): Action {
  const { ids, corners } = firstFace(state);
  return { type: 'pick-face', ids, hit: { corners, at } };
}

/** A point on a face that is clearly far from the vertices, the edge midpoints and the centre. */
function faceQuarterSpot(state: AppState): [number, number, number] {
  const { corners } = firstFace(state);
  const origin = corners[0];
  const legA = corners[1];
  const legB = corners[corners.length - 1];
  const u = 0.27;
  const v = 0.72;
  return [0, 1, 2].map((axis) => origin[axis] + u * (legA[axis] - origin[axis]) + v * (legB[axis] - origin[axis])) as [
    number,
    number,
    number,
  ];
}

describe('a loaded document', () => {
  it('loads a task from the taskbook together with its statement', () => {
    const task = LIBRARY.find((t) => t.id === 'cube-section-hexagon');
    expect(task).toBeDefined();
    const state = reducer(createInitialState(), { type: 'load-library-task', task: task! });
    expect(state.statement).toMatchObject({ mode: 'scene', edited: false });
    expect(state.taskKind).toBe('section');
    expect(state.slots.plane).toHaveLength(3);
    expect(state.scene.points.filter((p) => p.role === 'aux')).toHaveLength(3);
  });

  it('the unit of length recomputes the solution instead of destroying it', () => {
    const initial = createInitialState();
    const [a, b, c] = initial.scene.points;
    const solved = run(
      initial,
      { type: 'pick-point', id: a.id },
      { type: 'pick-point', id: b.id },
      { type: 'pick-point', id: c.id },
      { type: 'solve' },
      { type: 'reveal-next', stepIds: ['coords', 'direction-vectors'] },
    );
    expect(solved.solved).toBe(true);
    expect(solved.revealed).toBe(1);
    expect(solved.activeStepId).toBe('coords');

    const scaled = reducer(solved, { type: 'set-scale', scale: SYMBOL_SCALE });
    expect(scaled.scale).toEqual(SYMBOL_SCALE);
    expect(scaled.solved).toBe(true);
    expect(scaled.solutionStale).toBe(false);
    expect(scaled.revealed).toBe(1);
    expect(scaled.activeStepId).toBe('coords');
    expect(scaled.hideAnswer).toBe(solved.hideAnswer);
    // A document edit: the revision grows, and there is exactly one undo step.
    expect(scaled.revision).toBe(solved.revision + 1);
    expect(scaled.history.past).toHaveLength(solved.history.past.length + 1);

    // Undo restores the previous units and does not blank the solution: the task is the same one.
    const undone = reducer(scaled, { type: 'undo' });
    expect(undone.scale).toEqual(PLAIN_SCALE);
    expect(undone.solved).toBe(true);
    expect(undone.revealed).toBe(1);
  });
});

describe('saving and restoring', () => {
  it('survives the «save — read» round trip', () => {
    const loaded = run(createInitialState(), { type: 'load-library-task', task: LIBRARY[0] });
    const state = reducer(loaded, { type: 'set-scale', scale: SYMBOL_SCALE });
    const saved = toDocumentState(state);
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(saved)));
    expect(parsed).not.toBeNull();
    const restored = reducer(createInitialState(), { type: 'apply-document', document: parsed! });
    expect(restored.scene.points).toHaveLength(state.scene.points.length);
    expect(restored.taskKind).toBe(state.taskKind);
    expect(restored.slots.l1).toEqual(state.slots.l1);
    expect(restored.scale).toEqual(SYMBOL_SCALE);
    expect(resolveScene(restored.scene).errors).toEqual([]);
  });

  it('keeps on screen an edit typed while saving was in progress', () => {
    const state = reducer(createInitialState(), { type: 'set-scene-title', title: 'Урок о кубе' });
    // Saving started from this version, and while it ran the title was typed further.
    const saving = toDocumentState(state);
    const edited = reducer(state, { type: 'set-scene-title', title: 'Урок о кубе — правка' });
    expect(edited.revision).not.toBe(state.revision);

    // Saving adds one to its revision exactly as an edit does — the number on screen must
    // end up greater than both, or it will coincide with the saved one.
    const savedRevision = state.revision + 1;
    const after = reducer(edited, {
      type: 'apply-saved',
      document: { ...saving, revision: savedRevision },
      base: state.revision,
      sourceDocumentId: state.documentId,
    });
    expect(after.scene.title).toBe('Урок о кубе — правка');
    expect(after.revision).toBeGreaterThan(savedRevision);
    // The edit history stays too: there is still something to undo of what was typed.
    expect(after.history.past.length).toBe(edited.history.past.length);
  });

  it('accepts the saved version when nothing was typed since the write began', () => {
    const state = reducer(createInitialState(), { type: 'set-scene-title', title: 'Урок о кубе' });
    const saved = { ...toDocumentState(state), revision: state.revision + 1 };
    const after = reducer(state, { type: 'apply-saved', document: saved, base: state.revision, sourceDocumentId: state.documentId });
    expect(after.revision).toBe(saved.revision);
    expect(after.scene.title).toBe('Урок о кубе');
  });

  it('does not create a new revision merely by acknowledging the current saved one', () => {
    const state = reducer(createInitialState(), { type: 'set-scene-title', title: 'Saved lesson' });
    const saved = toDocumentState(state);
    const after = reducer(state, { type: 'apply-saved', document: saved, base: state.revision, sourceDocumentId: state.documentId });

    expect(after.revision).toBe(saved.revision);
    expect(after.history).toBe(state.history);
  });

  it('saves and returns points on faces', () => {
    const placed = run(createInitialState(), { type: 'set-mode', mode: 'points' });
    const state = reducer(placed, clickFace(placed, faceQuarterSpot(placed)));
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(state))));
    expect(parsed).not.toBeNull();

    const restored = reducer(createInitialState(), { type: 'apply-document', document: parsed! });
    expect(restored.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-face', u: '1/4', v: '3/4' });
    expect(resolveScene(restored.scene).errors).toEqual([]);
  });

  it('serializes a stale provisional exact endpoint as its settled origin', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    expect(started.scene.points.length).toBe(start.scene.points.length + 1);

    // This is the state an already scheduled autosave closure may still hold after the
    // UI cancels the construction. Neither half of local persistence may keep the point.
    expect(toDocumentState(started).scene).toEqual(start.scene);
    expect(toDraftHistoryRecord(started).history).toEqual(start.history);
  });

  it('serializes an active exact drag from its pre-gesture origin', () => {
    const start = createInitialState();
    const point = start.scene.points[0];
    const moved = run(start, { type: 'drag-start', id: point.id }, { type: 'drag-move', id: point.id, at: [4, 0, 0] });
    expect(moved.scene).not.toBe(start.scene);

    expect(toDocumentState(moved).scene).toEqual(start.scene);
    expect(toDraftHistoryRecord(moved).history).toEqual(start.history);
  });

  it('rejects garbage instead of a saved task', () => {
    expect(validateDocumentState(null)).toBeNull();
    expect(validateDocumentState({ scene: { points: 'нет' } })).toBeNull();
    expect(validateDocumentState({ scene: { points: [{ id: 1 }], segments: [] } })).toBeNull();
  });

  it('explicitly rejects the earlier JSON and a v2 document', () => {
    expect(validateDocumentState({ version: 1, scene: createInitialState().scene })).toBeNull();
    expect(validateDocumentState({ ...toDocumentState(createInitialState()), version: 2 })).toBeNull();
  });
});

describe('a document whose scene has no template', () => {
  it('names the empty template, not the figure that was open before it', () => {
    const task = LIBRARY.find((entry) => entry.vertices)!;
    const cubeBoard = createInitialState();
    expect(cubeBoard.templateId).toBe('cube');
    const opened = reducer(cubeBoard, { type: 'load-library-task', task });
    const reopened = reducer(cubeBoard, { type: 'apply-document', document: toDocumentState(opened) });
    expect(reopened.scene.template).toBeNull();
    expect(reopened.templateId).toBe('empty');
    expect(reopened.templateParams).toEqual({});
  });
});
