/**
 * The two axes of a coordinate plane as the flat drawing on that plane shows them: through the
 * origin, with an arrow, reaching past everything the drawing holds, and with the integers marked
 * on them so that a coordinate reads straight off the axis.
 *
 * Pure layout in the drawing's own units, like `project.ts`, whose frame it reads. The panel decides
 * which axes a base has (only a coordinate plane has any) and how thick the numbers can stand.
 */

import type { Projection } from './project';
import { spaceToFlat } from './project';
import { dot, type Pt2, type Vec } from './vec';

/** An axis of space to be drawn: its letter and its unit direction in space. */
export interface AxisOfSpace {
  name: string;
  direction: Vec;
}

/** How far past the last integer the line runs: the arrow stands in this room. */
const TIP_ROOM = 0.6;
const TAIL_ROOM = 0.4;
/** The line is never shorter than this many units on each side of the origin. */
const MIN_REACH = 1;
const EPS = 1e-9;

export interface DrawnAxis {
  name: string;
  /** The unit direction of the positive half on the drawing. */
  direction: Pt2;
  /** The origin on the drawing: the two axes cross there. */
  origin: Pt2;
  /** The end of the negative half, and the point the arrow stands at. */
  tail: Pt2;
  tip: Pt2;
  /** The integers the axis reaches: it is marked from `-low` to `high`. */
  low: number;
  high: number;
}

/** The point of the drawing at `value` along the axis. */
export function axisPoint(axis: DrawnAxis, value: number): Pt2 {
  return [axis.origin[0] + axis.direction[0] * value, axis.origin[1] + axis.direction[1] * value];
}

/**
 * The axes on the drawing, each reaching past the drawing's extent along it. An axis the drawing
 * looks along (a point on it) is not drawn: it has no direction on the paper.
 */
export function drawnAxes(projection: Projection, axes: readonly AxisOfSpace[]): DrawnAxis[] {
  const origin = spaceToFlat(projection, [0, 0, 0]);
  const { min, max } = projection.bounds;
  const corners: Pt2[] = [[min[0], min[1]], [min[0], max[1]], [max[0], min[1]], [max[0], max[1]], origin];
  return axes.flatMap((axis): DrawnAxis[] => {
    const direction: Pt2 = [dot(axis.direction, projection.frame.ex), dot(axis.direction, projection.frame.ey)];
    const size = Math.hypot(direction[0], direction[1]);
    if (size < EPS) return [];
    const unit: Pt2 = [direction[0] / size, direction[1] / size];
    const along = corners.map((corner) => (corner[0] - origin[0]) * unit[0] + (corner[1] - origin[1]) * unit[1]);
    const high = Math.max(MIN_REACH, Math.ceil(Math.max(...along) - EPS));
    const low = Math.max(MIN_REACH, Math.ceil(-Math.min(...along) - EPS));
    const at = (value: number): Pt2 => [origin[0] + unit[0] * value, origin[1] + unit[1] * value];
    return [{ name: axis.name, direction: unit, origin, tail: at(-(low + TAIL_ROOM)), tip: at(high + TIP_ROOM), low, high }];
  });
}

/** The extent of the axes as a box of the drawing, for the frame to hold them. */
export function axesBox(axes: readonly DrawnAxis[]): { min: Pt2; max: Pt2 } | null {
  const ends = axes.flatMap((axis) => [axis.tail, axis.tip]);
  if (ends.length === 0) return null;
  return {
    min: [Math.min(...ends.map((end) => end[0])), Math.min(...ends.map((end) => end[1]))],
    max: [Math.max(...ends.map((end) => end[0])), Math.max(...ends.map((end) => end[1]))],
  };
}

/**
 * The integers marked on an axis, every `step`-th one, counted from the origin so that the marks
 * stand on the multiples of the step; the origin itself is not marked (the drawing writes it once).
 */
export function tickValues(axis: Pick<DrawnAxis, 'low' | 'high'>, step: number): number[] {
  const values: number[] = [];
  for (let k = Math.ceil(-axis.low / step); k * step <= axis.high; k += 1) if (k !== 0) values.push(k * step);
  return values;
}
