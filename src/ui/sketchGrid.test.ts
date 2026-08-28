import { describe, expect, it } from 'vitest';
import { COORD_STEP } from '../model/drag';
import {
  gridLines,
  gridStepFor,
  gridStepLabel,
  MAJOR_EVERY,
  MAX_GRID_STEP,
  MIN_GRID_STEP,
  TARGET_CELL_PX,
} from './sketchGrid';

describe('gridStepFor', () => {
  it('keeps the on-screen cell within one rung of the target across five decades of zoom', () => {
    for (let exponent = -6; exponent <= 6; exponent += 0.25) {
      const unitsPerPixel = 2 ** exponent / 100;
      const step = gridStepFor(unitsPerPixel);
      const cellPx = step / unitsPerPixel;
      if (step > MIN_GRID_STEP && step < MAX_GRID_STEP) {
        // Rounding on a power-of-two ladder can never be more than half a rung out.
        expect(cellPx).toBeGreaterThanOrEqual(TARGET_CELL_PX / Math.SQRT2 - 1e-9);
        expect(cellPx).toBeLessThanOrEqual(TARGET_CELL_PX * Math.SQRT2 + 1e-9);
      }
    }
  });

  it('is always a power-of-two multiple of the scene drag step, so coarser lines are also finer ones', () => {
    for (let exponent = -8; exponent <= 8; exponent += 0.1) {
      const step = gridStepFor(2 ** exponent / 100);
      const rungs = Math.log2(step / COORD_STEP);
      expect(rungs).toBeCloseTo(Math.round(rungs), 9);
    }
  });

  it('nests: every line of a coarser step is a line of every finer one', () => {
    const coarse = gridStepFor(0.4);
    const fine = gridStepFor(0.01);
    expect(coarse).toBeGreaterThan(fine);
    for (let k = -20; k <= 20; k += 1) {
      const onCoarse = k * coarse;
      expect(onCoarse / fine).toBeCloseTo(Math.round(onCoarse / fine), 9);
    }
  });

  it('uses exactly the scene drag step at the zoom the page opens at, with room either side', () => {
    // The sketch opens at a frame of roughly 46 screen pixels to the unit. There the two
    // pages of one document have to agree on their step — the point of anchoring the ladder
    // at `COORD_STEP` at all — and an ordinary difference in canvas size must not tip the
    // page onto a neighbouring rung, so the whole band around that zoom is checked.
    for (const pixelsPerUnit of [34, 40, 46, 55, 63]) expect(gridStepFor(1 / pixelsPerUnit)).toBe(COORD_STEP);
  });

  it('clamps at both ends and never returns something undrawable', () => {
    expect(gridStepFor(1e-9)).toBe(MIN_GRID_STEP);
    expect(gridStepFor(1e9)).toBe(MAX_GRID_STEP);
    expect(gridStepFor(0)).toBe(COORD_STEP);
    expect(gridStepFor(Number.NaN)).toBe(COORD_STEP);
    expect(gridStepFor(-1)).toBe(COORD_STEP);
  });
});

describe('gridLines', () => {
  it('covers the frame and nothing beyond it', () => {
    const { verticals, horizontals } = gridLines({ x: -3.2, y: 1.1, w: 6, h: 4 }, 0.5);
    expect(verticals[0].at).toBeCloseTo(-3, 9);
    expect(verticals[verticals.length - 1].at).toBeCloseTo(2.5, 9);
    expect(horizontals[0].at).toBeCloseTo(1.5, 9);
    expect(horizontals[horizontals.length - 1].at).toBeCloseTo(5, 9);
    for (const line of verticals) expect(line.at).toBeGreaterThanOrEqual(-3.2);
    for (const line of verticals) expect(line.at).toBeLessThanOrEqual(2.8);
  });

  it('counts its heavier lines from the origin, so panning never shifts them', () => {
    const one = gridLines({ x: 0, y: 0, w: 8, h: 8 }, 0.5);
    const two = gridLines({ x: 1.75, y: 0, w: 6, h: 8 }, 0.5);
    const majors = (lines: { at: number; major: boolean }[]): number[] => lines.filter((l) => l.major).map((l) => l.at);
    for (const at of majors(two.verticals)) {
      expect(at / (0.5 * MAJOR_EVERY)).toBeCloseTo(Math.round(at / (0.5 * MAJOR_EVERY)), 9);
    }
    expect(majors(one.verticals)).toContain(2);
    expect(majors(two.verticals)).toContain(2);
  });

  it('draws nothing rather than a grey wash when the lines would be beyond counting', () => {
    expect(gridLines({ x: 0, y: 0, w: 100000, h: 100000 }, 0.5).verticals).toEqual([]);
    expect(gridLines({ x: 0, y: 0, w: 0, h: 0 }, 0.5).verticals).toEqual([]);
    expect(gridLines({ x: 0, y: 0, w: 10, h: 10 }, 0).verticals).toEqual([]);
  });
});

describe('gridStepLabel', () => {
  it('reads as a Russian decimal, without trailing zeros', () => {
    expect(gridStepLabel(0.5)).toBe('0,5');
    expect(gridStepLabel(0.25)).toBe('0,25');
    expect(gridStepLabel(1)).toBe('1');
    expect(gridStepLabel(16)).toBe('16');
  });
});
