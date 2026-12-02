import { describe, expect, it } from 'vitest';
import { boxRadius, LESSON_EXTENT, type Box3Like } from './extent';
import { CELLS_ACROSS, gridLinePositions, gridPlan, gridStep, ladderStep, snapStep, tickMarks } from './gridScale';

const cube = (edge: number): Box3Like => ({ min: [0, 0, 0], max: [edge, edge, edge] });
/** Edges from 0.1 to 1e5, a few per decade. */
const SIZES = Array.from({ length: 31 }, (_, index) => Number((0.1 * 10 ** (index / 6)).toPrecision(3)));

describe('the ladder of cells', () => {
  it('is 1, 2, 5 times a power of ten, above one and below it', () => {
    expect([0.03, 0.12, 0.3, 0.7, 1, 1.01, 2.2, 5.1, 9.9, 12, 300, 4.5e4].map(ladderStep)).toEqual([
      0.05, 0.2, 0.5, 1, 1, 2, 5, 10, 10, 20, 500, 5e4,
    ]);
    for (const least of [0, -3, NaN, Infinity]) expect(ladderStep(least)).toBe(1);
  });
});

describe('the grid of a figure of any size', () => {
  it('holds the same number of lines, ticks and cells at every size from 0.1 to 1e5', () => {
    for (const edge of SIZES) {
      const box = cube(edge);
      const step = gridStep(boxRadius(box), false);
      const plan = gridPlan(box, step);
      const lines = gridLinePositions(plan.halfX, step).length + gridLinePositions(plan.halfY, step).length;
      expect(lines, `edge ${edge}`).toBeLessThanOrEqual(2 * (2 * (CELLS_ACROSS + 3) + 1));
      expect(plan.halfX).toBeGreaterThanOrEqual(edge);
      const ticks = tickMarks(edge * 0.3, edge * 1.4, step).length;
      expect(ticks, `edge ${edge}`).toBeLessThanOrEqual(3 * CELLS_ACROSS);
      // A cell on the screen at the fit: the figure's diameter is about 2.5 across the frame.
      const across = (2 * boxRadius(box)) / step;
      expect(across, `edge ${edge}`).toBeGreaterThanOrEqual(CELLS_ACROSS / 2.5);
      expect(across, `edge ${edge}`).toBeLessThanOrEqual(CELLS_ACROSS);
    }
  });

  it('keeps the cell of the ordinary scenes: one unit for a cube of 4, one for the lesson room, a snap of a half and of a whole', () => {
    expect(gridStep(boxRadius(cube(4)), false)).toBe(1);
    expect(snapStep(1, false)).toBe(0.5);
    expect(gridStep(boxRadius(LESSON_EXTENT), true)).toBe(1);
    expect(snapStep(1, true)).toBe(1);
    // Today's square of max(4, ceil(size) + 2) cells.
    expect(gridPlan(cube(4), 1)).toEqual({ step: 1, halfX: 6, halfY: 6 });
    expect(gridPlan(LESSON_EXTENT, 1)).toEqual({ step: 1, halfX: 10, halfY: 10 });
    for (const edge of [3, 4, 5, 6, 7]) expect(gridStep(boxRadius(cube(edge)), false)).toBe(1);
  });

  it('is a rectangle that follows a long figure, not a square of its longest side', () => {
    const plan = gridPlan({ min: [0, 0, 0], max: [120, 40, 30] }, 20);
    expect(plan.halfX).toBe(160);
    expect(plan.halfY).toBe(80);
  });

  it('marks the axis at the multiples of the step, never at the origin', () => {
    expect(tickMarks(1.25, 6.25, 1)).toEqual([-1, 1, 2, 3, 4, 5, 6]);
    expect(tickMarks(0.2, 0.9, 0.1)).toEqual([-0.2, -0.1, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]);
    expect(tickMarks(0, 0, 5)).toEqual([]);
  });

  it('gives every size a step whose half is an exact rational for snapping', () => {
    for (const edge of SIZES) {
      const snap = snapStep(gridStep(boxRadius(cube(edge)), false), false);
      expect(Number.isFinite(snap) && snap > 0).toBe(true);
      expect(Math.abs(snap * 10 ** 6 - Math.round(snap * 10 ** 6))).toBeLessThan(1e-6);
    }
  });
});
