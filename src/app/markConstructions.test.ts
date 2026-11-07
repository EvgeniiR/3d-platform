import { describe, expect, it } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { anglePointsOf, LINES_ARE_ONE, planAngleMark, planLinesMark } from './markConstructions';
import { createInitialState, reducer } from './store';

const state = createInitialState();
const resolved = resolveScene(state.scene);

describe('planning a mark', () => {
  it('finds the vertex of two lines and notices the same line', () => {
    expect(anglePointsOf(['A', 'B'], ['A', 'D'])).toEqual({ at: 'A', a: 'B', b: 'D' });
    expect(anglePointsOf(['B', 'A'], ['A', 'B'])).toBe('one-line');
    expect(anglePointsOf(['A', 'B'], ['C', 'D'])).toBeNull();
    expect(LINES_ARE_ONE.length).toBeGreaterThan(0);
  });

  it('plans a true claim and refuses a false one with a reason', () => {
    const right = planAngleMark(state.scene, resolved, 'right-angle', { at: 'A', a: 'B', b: 'D' });
    expect(right.ok).toBe(true);
    const wrong = planAngleMark(state.scene, resolved, 'right-angle', { at: 'A', a: 'B', b: 'C' });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.reason.length).toBeGreaterThan(0);
    expect(
      planLinesMark(state.scene, resolved, 'parallel', [
        ['A', 'B'],
        ['D', 'C'],
      ]).ok,
    ).toBe(true);
    expect(
      planLinesMark(state.scene, resolved, 'parallel', [
        ['A', 'B'],
        ['A', 'D'],
      ]).ok,
    ).toBe(false);
  });

  it('gives segments of the same length the same ticks, and takes the next count only for another length', () => {
    const first = planLinesMark(state.scene, resolved, 'equal', [
      ['A', 'B'],
      ['A', 'D'],
    ]);
    if (!first.ok) throw new Error(first.reason);
    expect(first.mark).toMatchObject({ ticks: 1 });
    const next = reducer(state, { type: 'add-mark', mark: first.mark });
    const again = planLinesMark(next.scene, resolveScene(next.scene), 'equal', [
      ['A', 'B'],
      ['A', 'D'],
    ]);
    expect(again).toMatchObject({ ok: true, existing: true });
    // The other two sides of the square are as long as the first two: the same ticks, as on a rhombus marked in pairs.
    const sameLength = planLinesMark(next.scene, resolveScene(next.scene), 'equal', [
      ['B', 'C'],
      ['C', 'D'],
    ]);
    expect(sameLength).toMatchObject({ ok: true, existing: false, mark: { ticks: 1 } });
    // The diagonals are another length.
    const other = planLinesMark(next.scene, resolveScene(next.scene), 'equal', [
      ['A', 'C'],
      ['B', 'D'],
    ]);
    expect(other).toMatchObject({ ok: true, existing: false, mark: { ticks: 2 } });
  });
});
