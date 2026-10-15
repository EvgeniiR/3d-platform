import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay } from '../model/sceneNames';
import { createInitialState, reducer, type Action, type AppState } from './store';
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

describe('an unfinished construction as a transaction', () => {
  it('a started segment can be cancelled', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, { type: 'pick-point', id: start.scene.points[0].id });
    expect(started.pendingSegmentStart).not.toBeNull();

    const cancelled = reducer(started, { type: 'cancel-segment' });
    expect(cancelled.pendingSegmentStart).toBeNull();
    expect(cancelled.scene.segments).toEqual(start.scene.segments);
  });

  it('cancelling a started segment removes the point it created', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    expect(started.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);

    const cancelled = reducer(started, { type: 'cancel-segment' });
    expect(cancelled.pendingSegmentStart).toBeNull();
    expect(cancelled.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
  });

  it('treats an auto-created first endpoint as a transient transaction across cancel, view switch and Undo', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const revision = start.revision;
    const history = start.history;
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    expect(started.pendingSegmentPointIds).toHaveLength(1);
    expect(started.revision).toBe(revision);
    expect(started.history.past).toHaveLength(history.past.length + 1);

    for (const action of [
      { type: 'cancel-segment' as const },
      { type: 'set-presentation' as const, key: 'centerView' as const, value: 'figure' as const },
      { type: 'undo' as const },
    ]) {
      const cancelled = reducer(started, action);
      expect(cancelled.pendingSegmentStart).toBeNull();
      expect(cancelled.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
      expect(cancelled.history).toEqual(history);
      expect(cancelled.revision).toBe(revision);
      expect(reducer(cancelled, { type: 'undo' })).toBe(cancelled);
    }

    const switched = reducer(started, { type: 'set-presentation', key: 'centerView', value: 'sketch' });
    expect(switched.presentation.centerView).toBe('sketch');
    expect(switched.pendingSegmentStart).toBeNull();
    expect(switched.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
    expect(switched.history).toEqual(history);
    expect(switched.revision).toBe(revision + 1);
  });

  it('keeps capped history and redo when a provisional exact endpoint is cancelled', () => {
    let capped = createInitialState();
    for (let index = 0; index < 35; index += 1) {
      capped = reducer(capped, { type: 'add-sketch-point', x: index, y: index });
    }
    capped = reducer(capped, { type: 'set-mode', mode: 'draw' });
    const future = capped.history.past[0];
    capped = { ...capped, history: { past: capped.history.past, future: [future] } };
    const history = capped.history;
    const scene = capped.scene;
    const started = reducer(capped, clickFace(capped, faceQuarterSpot(capped)));
    expect(started.history.past).toHaveLength(31);
    const cancelled = reducer(started, { type: 'cancel-segment' });
    expect(cancelled.scene).toBe(scene);
    expect(cancelled.history).toEqual(history);
  });

  function cappedProvisionalExact(): { base: AppState; started: AppState } {
    let base = createInitialState();
    for (let index = 0; index < 35; index += 1) {
      base = reducer(base, { type: 'add-sketch-point', x: index, y: index });
    }
    base = reducer(base, { type: 'set-mode', mode: 'draw' });
    base = {
      ...base,
      history: { past: base.history.past, future: [base.history.past[0]] },
    };
    return { base, started: reducer(base, clickFace(base, faceQuarterSpot(base))) };
  }

  function expectNoProvisionalExact(state: AppState): void {
    expect(state.pendingSegmentStart).toBeNull();
    expect(state.pendingSegmentPointIds).toEqual([]);
    expect(state.scene.points.some((point) => point.role === 'aux')).toBe(false);
    for (const entry of [...state.history.past, ...state.history.future]) {
      expect(entry.scene.points.some((point) => point.role === 'aux')).toBe(false);
    }
  }

  it('settles a capped provisional endpoint before a mode-only action without touching history or redo', () => {
    const { base, started } = cappedProvisionalExact();
    expect(started.history.past).toHaveLength(31);

    const switched = reducer(started, { type: 'set-mode', mode: 'select' });
    expectNoProvisionalExact(switched);
    expect(switched.history).toEqual(base.history);
    const redone = reducer(switched, { type: 'redo' });
    expectNoProvisionalExact(redone);
    expect(redone.history.past.length).toBeLessThanOrEqual(30);
  });

  it('keeps an unfinished endpoint through a transaction-neutral status timer update', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    const notified = reducer(started, { type: 'set-message', message: null });
    expect(notified.pendingSegmentStart).toBe(started.pendingSegmentStart);
    expect(notified.pendingSegmentPointIds).toEqual(started.pendingSegmentPointIds);
    expect(notified.scene).toBe(started.scene);
    expect(notified.history).toBe(started.history);
  });

  it('settles a capped provisional endpoint before a task action and keeps Undo/Redo orphan-free', () => {
    const { base, started } = cappedProvisionalExact();
    const tasked = reducer(started, { type: 'set-task-kind', kind: 'triangle-area' });
    expect(tasked.taskKind).toBe('triangle-area');
    expect(tasked.history.past).toHaveLength(30);
    expect(tasked.history.future).toEqual([]);
    expectNoProvisionalExact(tasked);

    const undone = reducer(tasked, { type: 'undo' });
    expect(undone.taskKind).toBe(base.taskKind);
    expectNoProvisionalExact(undone);
    const redone = reducer(undone, { type: 'redo' });
    expect(redone.taskKind).toBe('triangle-area');
    expectNoProvisionalExact(redone);
  });

  it('settles a capped provisional endpoint before a slot action and records only that edit', () => {
    const { base, started } = cappedProvisionalExact();
    const vertexId = base.scene.points[0].id;
    const slotted = reducer(started, { type: 'slot-add-point', key: 'l1', id: vertexId });
    expect(slotted.slots.l1).toEqual([vertexId]);
    expect(slotted.history.past).toHaveLength(30);
    expect(slotted.history.future).toEqual([]);
    expectNoProvisionalExact(slotted);

    const undone = reducer(slotted, { type: 'undo' });
    expect(undone.slots.l1).toEqual(base.slots.l1);
    expectNoProvisionalExact(undone);
    const redone = reducer(undone, { type: 'redo' });
    expect(redone.slots.l1).toEqual([vertexId]);
    expectNoProvisionalExact(redone);
  });

  it('commits a provisional exact endpoint and segment as one revision and one Undo step', () => {
    const start = run(createInitialState(), { type: 'set-mode', mode: 'draw' });
    const started = reducer(start, clickFace(start, faceQuarterSpot(start)));
    const finished = reducer(started, { type: 'finish-segment-at', x: '0', y: '0', z: '6' });
    expect(finished.revision).toBe(start.revision + 1);
    expect(finished.history.past).toHaveLength(start.history.past.length + 1);
    const undone = reducer(finished, { type: 'undo' });
    expect(undone.scene.points.filter((point) => point.role === 'aux')).toEqual([]);
    expect(undone.scene.segments.filter((segment) => segment.kind === 'drawn')).toEqual([]);
  });
});
