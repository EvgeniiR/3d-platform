import { describe, expect, it } from 'vitest';
import { practiceAllows, practiceDiagonal, practiceEndpointAllowed, practiceStep, PRACTICE_CLEAN, PRACTICE_DEFAULT, PRACTICE_STEPS, PRACTICE_WIREFRAME } from './practice';
import { createInitialState, reducer, type Action } from './store';
import { LIBRARY } from '../tasks/library';

describe('fixed interface practice', () => {
  it('requires a real diagonal and observes wireframe before choosing the default display', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    expect(practiceStep(state, 0, false)).toBe(1);
    state = reducer(state, { type: 'set-mode', mode: 'draw' });
    expect(practiceStep(state, 0, false)).toBe(1);
    state = reducer(state, { type: 'pick-point', id: 'B1' });
    state = reducer(state, { type: 'pick-point', id: 'A' });
    expect(practiceDiagonal(state)).toBeDefined();
    expect(practiceStep(state, 0, false)).toBe(2);
    expect(practiceStep({ ...state, flags: PRACTICE_CLEAN }, 7, false)).toBe(7);
    expect(practiceStep({ ...state, flags: PRACTICE_WIREFRAME }, 7, false)).toBe(8);
    expect(practiceStep({ ...state, flags: PRACTICE_DEFAULT }, 7, false)).toBe(7);
    expect(practiceStep({ ...state, flags: PRACTICE_CLEAN }, 8, false)).toBe(8);
    expect(practiceStep({ ...state, flags: PRACTICE_DEFAULT }, 8, false)).toBe(9);
    expect(practiceAllows(state, 8, { type: 'set-flags', flags: PRACTICE_DEFAULT })).toBe(true);
    expect(practiceAllows(state, 8, { type: 'set-flags', flags: PRACTICE_CLEAN })).toBe(false);
  });
  it('shares endpoint restrictions for every vertex and rejects off-step mutations', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    state = reducer(state, { type: 'set-mode', mode: 'draw' });
    for (const pending of [null, 'A', 'B1']) {
      const current = { ...state, pendingSegmentStart: pending };
      for (const point of current.scene.points) {
        const allowed = ['A', 'B1'].includes(point.id) && point.id !== pending;
        expect(practiceEndpointAllowed(current, 1, point.id)).toBe(allowed);
        expect(practiceAllows(current, 1, { type: 'pick-point', id: point.id })).toBe(allowed);
        expect(practiceEndpointAllowed(current, 3, point.id)).toBe(false);
      }
    }
    const forbidden: Action[] = [{ type: 'undo' }, { type: 'redo' }, { type: 'set-template', id: 'cube' }, { type: 'set-task-kind', kind: 'angle-lines' }, { type: 'finish-segment-at', x: '1', y: '2', z: '3' }];
    for (let step = 0; step <= PRACTICE_STEPS; step++) for (const action of forbidden) expect(practiceAllows(state, step, action)).toBe(false);
    expect(practiceAllows(state, 1, { type: 'cancel-segment' })).toBe(true);
  });
  it('closes with the taskbook: an opened window, then any ready exercise on the board', () => {
    const task = LIBRARY[0];
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    state = reducer(state, { type: 'set-mode', mode: 'draw' });
    state = reducer(state, { type: 'pick-point', id: 'A' });
    state = reducer(state, { type: 'pick-point', id: 'B1' });
    const viewed = { ...reducer(state, { type: 'set-mode', mode: 'select' }), flags: PRACTICE_DEFAULT };
    expect(practiceStep(viewed, 9, false)).toBe(9);
    expect(practiceStep(viewed, 9, true)).toBe(10);
    // A window closed without a choice returns the chapter to its opening action, not further.
    expect(practiceStep(viewed, 10, false)).toBe(10);
    expect(practiceAllows(viewed, 9, { type: 'load-library-task', task })).toBe(false);
    expect(practiceAllows(viewed, 10, { type: 'load-library-task', task })).toBe(true);
    const opened = reducer(viewed, { type: 'load-library-task', task });
    expect(opened.libraryTaskId).toBe(task.id);
    expect(opened.provenance.source).toBe('library');
    expect(practiceStep(opened, 10, false)).toBe(PRACTICE_STEPS);
    expect(practiceAllows(opened, PRACTICE_STEPS, { type: 'load-library-task', task: LIBRARY[1] })).toBe(false);
  });
});
