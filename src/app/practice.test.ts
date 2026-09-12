import { describe, expect, it } from 'vitest';
import { practiceAllows, practiceDiagonal, practiceEndpointAllowed, practiceStep, PRACTICE_CLEAN, PRACTICE_DEFAULT, PRACTICE_WIREFRAME } from './practice';
import { createInitialState, reducer, type Action } from './store';

describe('fixed interface practice', () => {
  it('requires a real diagonal and observes wireframe before choosing the default display', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    expect(practiceStep(state, 0)).toBe(1);
    state = reducer(state, { type: 'set-mode', mode: 'draw' });
    expect(practiceStep(state, 0)).toBe(1);
    state = reducer(state, { type: 'pick-point', id: 'B1' });
    state = reducer(state, { type: 'pick-point', id: 'A' });
    expect(practiceDiagonal(state)).toBeDefined();
    expect(practiceStep(state, 0)).toBe(2);
    expect(practiceStep({ ...state, flags: PRACTICE_CLEAN }, 7)).toBe(7);
    expect(practiceStep({ ...state, flags: PRACTICE_WIREFRAME }, 7)).toBe(8);
    expect(practiceStep({ ...state, flags: PRACTICE_DEFAULT }, 7)).toBe(7);
    expect(practiceStep({ ...state, flags: PRACTICE_CLEAN }, 8)).toBe(8);
    expect(practiceStep({ ...state, flags: PRACTICE_DEFAULT }, 8)).toBe(9);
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
    for (let step = 0; step < 10; step++) for (const action of forbidden) expect(practiceAllows(state, step, action)).toBe(false);
    expect(practiceAllows(state, 1, { type: 'cancel-segment' })).toBe(true);
  });
});
