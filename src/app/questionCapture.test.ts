import { describe, expect, it } from 'vitest';
import { getTaskSpec } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { nextIncompleteQuestionField, questionFieldFilled } from './taskReadiness';
import { createInitialState, reducer, type AppState } from './store';
import { run } from '../test/storeHarness';

function twoSpheres(): AppState {
  const one = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
  const sphere = one.scene.bodies.find((body) => body.kind === 'sphere')!;
  if (sphere.kind !== 'sphere') throw new Error('A sphere fixture is required');
  return reducer(one, { type: 'add-body', body: { kind: 'sphere', center: sphere.center, radius: { kind: 'expr', value: '2' } } });
}

describe('one explicit remaining-question capture', () => {
  it('fills consecutive lines by uninterrupted drawing picks and then returns to neutral selection', () => {
    const state = run(
      createInitialState(),
      { type: 'set-active-slot', key: 'l1' },
      { type: 'pick-point', id: 'A' },
      { type: 'pick-point', id: 'B' },
    );
    expect(state.activeSlot).toBe('l2');
    const complete = run(state, { type: 'pick-segment', ids: ['C', 'D'] });
    expect(complete.slots).toEqual({ l1: ['A', 'B'], l2: ['C', 'D'] });
    expect(complete.activeSlot).toBeNull();
    expect(reducer(complete, { type: 'pick-point', id: 'A1' }).slots).toBe(complete.slots);
  });

  it('advances a point to a plane, retaining an exact refusal on an incompatible face pick', () => {
    const start = reducer(createInitialState(), { type: 'set-task-kind', kind: 'distance-point-plane' });
    const wrong = reducer(start, { type: 'pick-face', ids: ['A', 'B', 'C', 'D'] });
    expect(wrong.activeSlot).toBe('point');
    expect(wrong.slots.point).toEqual([]);
    expect(wrong.message?.text).toContain('Здесь нужно указывать точки');
    const point = reducer(wrong, { type: 'pick-point', id: 'A1' });
    expect(point.activeSlot).toBe('plane');
    const complete = reducer(point, { type: 'pick-face', ids: ['A', 'B', 'C', 'D'] });
    expect(complete.activeSlot).toBeNull();
    expect(complete.slots.plane).toHaveLength(3);
  });

  it('includes a missing required solid before its cutting plane and skips the whole-figure default', () => {
    const targetFirst = reducer(twoSpheres(), { type: 'set-task-kind', kind: 'section' });
    expect(targetFirst.activeSlot).toBe('target');
    const named = reducer(targetFirst, { type: 'set-slot-target', key: 'target', value: targetFirst.scene.bodies[1].id });
    expect(named.activeSlot).toBe('plane');
    const cube = reducer(createInitialState(), { type: 'set-task-kind', kind: 'section' });
    expect(cube.activeSlot).toBe('plane');
    expect(questionFieldFilled(cube, getTaskSpec('section').slots[0])).toBe(true);
  });

  it('keeps ordered volume targets and skips a semantically defaulted denominator', () => {
    const ratio = reducer(createInitialState(), { type: 'set-task-kind', kind: 'volume-ratio' });
    expect(ratio.activeSlot).toBe('numerator');
    expect(nextIncompleteQuestionField(ratio)).toBe('numerator');
    const complete = reducer(ratio, { type: 'set-slot-target', key: 'numerator', value: 'figure' });
    expect(complete.activeSlot).toBeNull();
    expect(complete.slots.numerator).toEqual(['figure']);
    expect(complete.slots.denominator).toEqual([]);
  });

  it('wraps after the current field without overwriting a completed field or its ordered partial predecessor', () => {
    const start = { ...createInitialState(), slots: { l1: ['A'], l2: [] }, activeSlot: 'l2' };
    const second = reducer(start, { type: 'pick-segment', ids: ['C', 'D'] });
    expect(second.activeSlot).toBe('l1');
    expect(second.slots.l1).toEqual(['A']);
    expect(second.slots.l2).toEqual(['C', 'D']);
    expect(reducer(second, { type: 'pick-point', id: 'B' }).activeSlot).toBeNull();
  });

  it('advances an explicitly active same-value target instead of leaving a stale request', () => {
    const state = run(
      createInitialState(),
      { type: 'set-task-kind', kind: 'section' },
      { type: 'set-slot-target', key: 'target', value: 'figure' },
      { type: 'set-active-slot', key: 'target' },
    );
    expect(reducer(state, { type: 'set-slot-target', key: 'target', value: 'figure' }).activeSlot).toBe('plane');
  });

  it('does not count an absent or inadmissible target as complete', () => {
    const ratio = { ...createInitialState(), taskKind: 'volume-ratio' as const, slots: { numerator: ['missing-solid'], denominator: [] } };
    expect(nextIncompleteQuestionField(ratio)).toBe('numerator');
  });

  it('cancels without erasing partial data and never restarts through undo or redo', () => {
    const partial = run(createInitialState(), { type: 'set-active-slot', key: 'l1' }, { type: 'pick-point', id: 'A' });
    const cancelled = reducer(partial, { type: 'set-active-slot', key: null });
    expect(cancelled.slots.l1).toEqual(['A']);
    const undone = reducer(partial, { type: 'undo' });
    expect(undone.activeSlot).toBeNull();
    expect(reducer(undone, { type: 'redo' }).activeSlot).toBeNull();
  });

  it('opens even an incomplete library task neutrally', () => {
    const task = LIBRARY.find((task) => task.kind === 'angle-lines')!;
    const loaded = reducer(createInitialState(), { type: 'load-library-task', task: { ...task, slots: { l1: ['A'] } } });
    expect(loaded.libraryTaskId).toBe(task.id);
    expect(loaded.slots.l1).toHaveLength(1);
    expect(loaded.activeSlot).toBeNull();
  });
});
