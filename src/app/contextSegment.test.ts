import { describe, expect, it } from 'vitest';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';

function begin(persistent: boolean): AppState {
  let state = createInitialState();
  if (persistent) state = reducer(state, { type: 'set-mode', mode: 'draw' });
  return reducer(state, { type: 'begin-segment-from-point', id: 'A' });
}

describe('contextual and persistent segment construction', () => {
  for (const persistent of [false, true]) for (const ending of ['cancel', 'finish', 'coordinates', 'same-point'] as const) {
    it(`${ending} preserves the intended tool choice (persistent: ${persistent})`, () => {
      const state = begin(persistent);
      const after = reducer(state, ending === 'cancel' ? { type: 'cancel-segment' }
        : ending === 'coordinates' ? { type: 'finish-segment-at', x: '1', y: '2', z: '3' }
          : { type: 'pick-point', id: ending === 'same-point' ? 'A' : 'C' });
      expect(after.mode).toBe(persistent ? 'draw' : 'select');
      expect(after.pendingSegmentStart).toBeNull();
      expect(after.segmentFromContext).toBeUndefined();
      const next = reducer(after, { type: 'pick-point', id: 'B' });
      expect(next.pendingSegmentStart).toBe(persistent ? 'B' : null);
      if (ending === 'cancel' || ending === 'same-point') expect(after.scene.segments).toEqual(state.scene.segments);
    });
  }

  it('does not store contextual tool ownership or carry it into another document', () => {
    const state = begin(false);
    const stored = toDocumentState(state);
    expect(stored).not.toHaveProperty('segmentFromContext');
    const opened = reducer(state, { type: 'apply-document', document: toDocumentState(createInitialState()) });
    expect(opened.mode).toBe('select');
    expect(opened.pendingSegmentStart).toBeNull();
    expect(opened.segmentFromContext).toBeUndefined();
    const draw = reducer(opened, { type: 'set-mode', mode: 'draw' });
    const started = reducer(draw, { type: 'pick-point', id: 'A' });
    expect(reducer(started, { type: 'cancel-segment' }).mode).toBe('draw');
  });

  it('does not arm drawing for an unavailable contextual endpoint', () => {
    const state = createInitialState();
    expect(reducer(state, { type: 'begin-segment-from-point', id: 'absent' })).toBe(state);
  });
});
