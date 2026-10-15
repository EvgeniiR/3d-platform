import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import type { Sketch } from '../model/types';
import { createInitialState, reducer, type AppState } from './store';

function sketch(): Sketch {
  return {
    ...emptySketch(),
    points: [
      { id: 'a', name: 'A', x: 0, y: 0 },
      { id: 'b', name: 'B', x: 2, y: 0 },
      { id: 'c', name: 'C', x: 0, y: 2 },
    ],
    lines: [{ id: 'line', a: 'a', b: 'b', dashed: false, equalMarks: 0, parallelMarks: 0, caption: 'a' }],
    blobs: [
      {
        id: 'blob',
        label: 'α',
        path: [
          [-1, -1],
          [1, -1],
          [1, 1],
        ],
      },
    ],
    angles: [{ id: 'angle', vertex: 'a', a: 'b', b: 'c', label: 'β', square: false, arcs: 1 }],
  };
}

function initial(): AppState {
  const state = createInitialState();
  return {
    ...state,
    scene: { ...state.scene, sketch: sketch() },
    solved: true,
    revealed: 2,
    activeStepId: 'step-2',
  };
}

describe('store: anchored label placement', () => {
  it('coalesces consecutive edits per axis, keeps axes separate and undoes them', () => {
    const state = initial();
    const x1 = reducer(state, { type: 'set-sketch-label-offset', kind: 'point', id: 'a', offset: [1, 0], axis: 'x' });
    const x2 = reducer(x1, { type: 'set-sketch-label-offset', kind: 'point', id: 'a', offset: [2, 0], axis: 'x' });
    expect(x2.history.past).toHaveLength(state.history.past.length + 1);

    const y = reducer(x2, { type: 'set-sketch-label-offset', kind: 'point', id: 'a', offset: [2, 3], axis: 'y' });
    expect(y.history.past).toHaveLength(state.history.past.length + 2);
    expect(y.scene.sketch.points[0].labelPlacement).toEqual({ offset: [2, 3] });

    const undoY = reducer(y, { type: 'undo' });
    expect(undoY.scene.sketch.points[0].labelPlacement).toEqual({ offset: [2, 0] });
    const undoX = reducer(undoY, { type: 'undo' });
    expect(undoX.scene.sketch.points[0]).not.toHaveProperty('labelPlacement');
  });

  it('starts a new Undo step when the same offset field receives focus again', () => {
    const state = initial();
    const firstVisit = reducer(state, {
      type: 'set-sketch-label-offset',
      kind: 'point',
      id: 'a',
      offset: [1, 0],
      axis: 'x',
      editKey: '1',
    });
    const secondVisit = reducer(firstVisit, {
      type: 'set-sketch-label-offset',
      kind: 'point',
      id: 'a',
      offset: [2, 0],
      axis: 'x',
      editKey: '2',
    });

    expect(secondVisit.history.past).toHaveLength(state.history.past.length + 2);
    expect(reducer(secondVisit, { type: 'undo' }).scene.sketch.points[0].labelPlacement?.offset).toEqual([1, 0]);
  });

  it('keeps a refocus no-op after a longer decimal was normalized for display', () => {
    const state = initial();
    const normalized = 1.235;
    const entered = reducer(state, {
      type: 'set-sketch-label-offset',
      kind: 'point',
      id: 'a',
      offset: [1.23456, 0],
      axis: 'x',
      editKey: '1',
    });
    const refocused = reducer(entered, {
      type: 'set-sketch-label-offset',
      kind: 'point',
      id: 'a',
      offset: [normalized, 0],
      axis: 'x',
      editKey: '2',
    });

    expect(refocused).toBe(entered);
    expect(refocused.scene.sketch.points[0].labelPlacement?.offset).toEqual([1.235, 0]);
  });

  it('makes visibility and reset ordinary single-step edits while no-ops stay identity', () => {
    const state = initial();
    const hidden = reducer(state, { type: 'set-sketch-label-hidden', kind: 'line', id: 'line', value: true });
    expect(hidden.scene.sketch.lines[0].labelPlacement).toEqual({ hidden: true });
    expect(hidden.history.past).toHaveLength(state.history.past.length + 1);
    expect(reducer(hidden, { type: 'set-sketch-label-hidden', kind: 'line', id: 'line', value: true })).toBe(hidden);

    const offset = reducer(hidden, {
      type: 'set-sketch-label-offset',
      kind: 'line',
      id: 'line',
      offset: [4, -2],
      axis: 'x',
    });
    const reset = reducer(offset, {
      type: 'set-sketch-label-offset',
      kind: 'line',
      id: 'line',
      offset: [0, 0],
      axis: 'both',
    });
    expect(reset.scene.sketch.lines[0].labelPlacement).toEqual({ hidden: true });
    expect(reducer(reset, { type: 'undo' }).scene.sketch.lines[0].labelPlacement).toEqual({ offset: [4, -2], hidden: true });
  });

  it('preserves a prepared solution and handles every anchored-label owner', () => {
    let state: AppState = initial();
    for (const [kind, id] of [
      ['point', 'a'],
      ['line', 'line'],
      ['blob', 'blob'],
      ['angle', 'angle'],
    ] as const) {
      state = reducer(state, { type: 'set-sketch-label-offset', kind, id, offset: [1, 2], axis: 'x' });
      expect(state.solved).toBe(true);
      expect(state.revealed).toBe(2);
      expect(state.activeStepId).toBe('step-2');
    }
    expect(state.scene.sketch.points[0].labelPlacement?.offset).toEqual([1, 2]);
    expect(state.scene.sketch.lines[0].labelPlacement?.offset).toEqual([1, 2]);
    expect(state.scene.sketch.blobs[0].labelPlacement?.offset).toEqual([1, 2]);
    expect(state.scene.sketch.angles[0].labelPlacement?.offset).toEqual([1, 2]);
  });
});
