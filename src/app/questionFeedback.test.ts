import { describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from './store';
import { captureRefusal, undoableAs } from './store/messages';
import { run } from '../test/storeHarness';

const wrongFace: Action = { type: 'pick-face', ids: ['A', 'B', 'C', 'D'] };
const firstLine = () => reducer(createInitialState(), { type: 'set-active-slot', key: 'l1' });

describe('capture-owned refusal lifetime', () => {
  it('keeps an exact invalid-pick refusal until valid partial progress and never carries it to the next line', () => {
    const refused = reducer(firstLine(), wrongFace);
    expect(refused.activeSlot).toBe('l1');
    expect(refused.slots.l1).toEqual([]);
    expect(refused.message).toEqual(captureRefusal('l1', 'Здесь нужно указывать точки: первая прямая'));
    expect(reducer(refused, { type: 'pick-point', id: 'missing' }).message).toBe(refused.message);
    const partial = reducer(refused, { type: 'pick-point', id: 'A' });
    expect(partial.slots.l1).toEqual(['A']);
    expect(partial.activeSlot).toBe('l1');
    expect(partial.message).toBeNull();
    const wrongAgain = reducer(partial, wrongFace);
    const cancelled = reducer(wrongAgain, { type: 'set-active-slot', key: null });
    expect(cancelled.message).toBeNull();
    expect(cancelled.slots.l1).toEqual(['A']);
    const next = run(cancelled, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-point', id: 'B' });
    expect(next.slots.l1).toEqual(['A', 'B']);
    expect(next.activeSlot).toBe('l2');
    expect(next.message).toBeNull();
  });

  it.each(['l1', 'l2', null])('clears only the owned refusal on an explicit %s request', (key) => {
    const refused = reducer(firstLine(), wrongFace);
    const next = reducer(refused, { type: 'set-active-slot', key });
    expect(next.message).toBeNull();
    expect(next.activeSlot).toBe(key);
    expect(next.slots).toBe(refused.slots);
  });

  const sectionBoard = () => reducer(createInitialState(), { type: 'add-section', plane: { refs: ['A', 'B', 'C1'] } });
  const cases: readonly [string, () => AppState, Action][] = [
    ['whole line', firstLine, { type: 'pick-segment', ids: ['A', 'B'] }],
    ['whole face', () => reducer(createInitialState(), { type: 'set-task-kind', kind: 'plane-equation' }), wrongFace],
    [
      'section plane',
      () => {
        const board = sectionBoard();
        return reducer(board, { type: 'set-task-kind', kind: 'plane-equation' });
      },
      { type: 'pick-section', id: sectionBoard().scene.sections[0].id },
    ],
    [
      'solid target',
      () => reducer(createInitialState(), { type: 'set-task-kind', kind: 'volume-ratio' }),
      { type: 'set-slot-target', key: 'numerator', value: 'figure' },
    ],
  ];
  it.each(cases)('clears the old refusal on accepted %s progress', (_label, fixture, action) => {
    const state = fixture();
    const next = reducer({ ...state, message: captureRefusal(state.activeSlot!, 'Previous attempt refused') }, action);
    expect(next.slots).not.toBe(state.slots);
    expect(next.message).toBeNull();
  });

  it.each(cases)('preserves an unrelated undo notice during accepted %s progress', (_label, fixture, action) => {
    const message = undoableAs('Undoable construction', 'Teacher can undo an earlier construction');
    const state = { ...fixture(), message };
    expect(reducer(state, action).message).toBe(message);
    expect(reducer(state, { type: 'set-active-slot', key: null }).message).toBe(message);
  });

  it('tags section capture refusals without tagging an ordinary section operation refusal', () => {
    const board = sectionBoard();
    const id = board.scene.sections[0].id;
    const waiting = reducer(board, { type: 'set-active-slot', key: 'l1' });
    const refused = reducer(waiting, { type: 'pick-section', id });
    expect(refused.message?.questionCapture).toBe('l1');
    const moved = reducer(board, { type: 'set-section-shift', id, shift: '1/6' });
    expect(reducer(moved, { type: 'set-task-from-section', id }).message?.questionCapture).toBeUndefined();
  });
});
