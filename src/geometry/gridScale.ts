/**
 * The cell of the drawing's grid, the spacing of the marks on the axes and the step free points
 * snap to — one rule, so they never disagree, whatever the size of the figure.
 *
 * A cell is a stop of the ladder 1, 2, 5, 10, … (and 0.5, 0.2, 0.1, … below one), chosen from the
 * radius of the figure so that about a dozen cells span it. The line count, the tick count and the
 * number of labels therefore do not grow with the size: a cube of edge 4 and a cube of edge 40000
 * draw the same grid. Every stop is a rational number, so a snapped coordinate stays exact (D-003).
 *
 * Numbers only, no three.js, so the rule is swept over sizes without a scene (`gridScale.test.ts`).
 */

import type { Box3Like } from './extent';

/** How many cells span the diameter of a figure at most (the cell is the least stop that gives so few). */
export const CELLS_ACROSS = 13;
/** The same in a scene without a figure, where every whole number is a point a lesson may name. */
export const LESSON_CELLS_ACROSS = 20;
/** From this radius on a cell is never finer than one unit: an ordinary figure keeps the whole-unit grid. */
const WHOLE_UNIT_RADIUS = 2;

/** A number without the noise of its binary form: 0.30000000000000004 is 0.3. */
export function cleanNumber(value: number): number {
  return Number(value.toPrecision(12));
}

/** The smallest of …, 0.1, 0.2, 0.5, 1, 2, 5, 10, … that is at least `least`; 1 for a number that is not positive. */
export function ladderStep(least: number): number {
  if (!(least > 0) || !Number.isFinite(least)) return 1;
  const power = 10 ** Math.floor(Math.log10(least));
  for (const factor of [1, 2, 5, 10]) if (factor * power >= least * (1 - 1e-9)) return cleanNumber(factor * power);
  return cleanNumber(10 * power);
}

/** Whether `value` is a multiple of `every`, as far as the noise of a decimal goes. */
export function isMultipleOf(value: number, every: number): boolean {
  const ratio = value / every;
  return Math.abs(ratio - Math.round(ratio)) < 1e-6;
}

/** The cell of the grid for a figure of this radius (`boxRadius`) — also the step of the marks on the axes. */
export function gridStep(radius: number, figureless: boolean): number {
  const step = ladderStep((2 * radius) / (figureless ? LESSON_CELLS_ACROSS : CELLS_ACROSS));
  return figureless || radius >= WHOLE_UNIT_RADIUS ? Math.max(step, 1) : step;
}

/**
 * The step a free point snaps to: halves of a cell in a scene with a figure (halves of a unit for the
 * ordinary figure), the whole cell in a scene without one, where a lesson's coordinates are whole numbers.
 */
export function snapStep(cell: number, figureless: boolean): number {
  return cleanNumber(figureless ? cell : cell / 2);
}

/** The grid as lines of the plane z = 0: the cell and the half-sides, each a whole number of cells. */
export interface GridPlan {
  step: number;
  halfX: number;
  halfY: number;
}

const LEAST_CELLS = 4;
/** Cells beyond the figure's own reach on each side, so the plane visibly goes past it. */
const MARGIN_CELLS = 2;

/** The grid under a figure: a rectangle around the origin that holds the box, two cells wider on each side. */
export function gridPlan(box: Box3Like, step: number): GridPlan {
  const half = (axis: 0 | 1): number => {
    const size = box.max[axis] - box.min[axis];
    return cleanNumber(Math.max(LEAST_CELLS, Math.ceil(size / step - 1e-9) + MARGIN_CELLS) * step);
  };
  return { step, halfX: half(0), halfY: half(1) };
}

/** The positions of the lines of one direction: every multiple of the step from `-half` to `half`. */
export function gridLinePositions(half: number, step: number): number[] {
  const cells = Math.round(half / step);
  return Array.from({ length: 2 * cells + 1 }, (_, index) => cleanNumber((index - cells) * step));
}

/** The values marked on an axis that runs `backward` behind the origin and `forward` past it: multiples of the step, but not the origin. */
export function tickMarks(backward: number, forward: number, step: number): number[] {
  const values: number[] = [];
  for (let k = Math.ceil(-backward / step - 1e-9); k * step <= forward + step * 1e-9; k += 1) if (k !== 0) values.push(cleanNumber(k * step));
  return values;
}
