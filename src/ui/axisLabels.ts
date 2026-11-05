/**
 * The numbers on the axes of a flat drawing: which integers are written and where each stands.
 *
 * A number stands beside its tick, on the side away from the figure's usual reading (below a
 * horizontal axis, left of a vertical one), and on no other: it keeps one side of its axis, so that
 * the numbers of an axis read as one row. A number that finds its place taken is left out and its tick
 * stays: a number moved farther along would name a different tick. Everything else the drawing writes
 * keeps its place and the numbers yield to it, except the numbers at the coordinates of the drawing's
 * points: those are what the axes are drawn for, so they stand first and the rest yields to them.
 *
 * Pure layout in SVG units, like `projectionLabels.ts`, whose boxes it shares.
 */

import { axisPoint, tickValues, type DrawnAxis } from '../geometry/drawnAxes';
import { niceStep } from '../geometry/niceStep';
import type { Pt2 } from '../geometry/vec';
import type { Box } from '../scene/labelPlacement';
import type { FlatLabelMetrics } from './flatLabelMetrics';
import { boxAround, labelBox, type ProjectionLabel } from './projectionLabels';
import { CHARACTER_WIDTH } from './projectionCues';

/** The size of a number, as a share of the drawing's font: smaller than a name and than a length, so it reads as a scale. */
export const AXIS_NUMBER_SHARE = 0.6;
/** The head of an axis's arrow, in fonts: its length and its half-width. */
export const ARROW_LENGTH = 0.7;
export const ARROW_WING = 0.22;
/** The room between a tick's end and its number, in fonts. */
const GAP = 0.16;
/** How far from its axis the row of numbers reaches, in fonts: a tick, the gap, and the height or width of a number. */
const NUMBER_BAND = 1.5;
/** The length of a tick, in fonts. */
export const TICK_LENGTH = 0.3;

/** Which integers an axis writes: the step is the smallest of 1, 2, 5, 10, … that leaves the numbers room. */
export function axisNumberStep(axis: DrawnAxis, font: number): number {
  const size = font * AXIS_NUMBER_SHARE;
  const digits = String(Math.max(axis.low, axis.high)).length + 1;
  const width = digits * CHARACTER_WIDTH * size;
  // A number needs its own width along a horizontal axis and its own height along a vertical one.
  const room = Math.abs(axis.direction[0]) * (width + size * 0.7) + Math.abs(axis.direction[1]) * size * 1.7;
  return niceStep(room);
}

/** The side of an axis (a unit normal in SVG coordinates) the numbers prefer: below, or to the left. */
function preferredNormal(axis: DrawnAxis): Pt2 {
  // In SVG coordinates the axis runs (dx, -dy); the two normals are ±(dy, dx).
  const normal: Pt2 = [axis.direction[1], axis.direction[0]];
  const wanted = -0.3 * normal[0] + 1 * normal[1];
  return wanted >= 0 ? normal : [-normal[0], -normal[1]];
}

export interface AxisNumber {
  id: string;
  text: string;
  /** The tick the number belongs to, in SVG coordinates. */
  tick: Pt2;
  /** The side it prefers, a unit vector in SVG coordinates. */
  normal: Pt2;
  size: number;
  /** What this number alone must keep clear of: the other axis. */
  avoid: readonly Box[];
  /** A point of the drawing has this coordinate: the number is written whatever else stands there. */
  important: boolean;
}

/** The integers of an axis that a point of the drawing stands at (its coordinate along the axis), other than the origin. */
function pointValues(axis: DrawnAxis, points: readonly Pt2[]): number[] {
  const values = new Set<number>();
  for (const point of points) {
    const along = (point[0] - axis.origin[0]) * axis.direction[0] + (point[1] - axis.origin[1]) * axis.direction[1];
    const value = Math.round(along);
    if (value !== 0 && Math.abs(along - value) < 1e-6 && value >= -axis.low && value <= axis.high) values.add(value);
  }
  return [...values];
}

/**
 * One number for every ticked integer of every axis, and for every integer a point of the drawing
 * (`points`, in the drawing's own coordinates) has as a coordinate, ticked or not.
 */
export function axisNumbers(
  axes: readonly DrawnAxis[],
  font: number,
  lineBoxes: readonly (readonly Box[])[],
  points: readonly Pt2[] = [],
): AxisNumber[] {
  return axes.flatMap((axis, index) => {
    const step = axisNumberStep(axis, font);
    const avoid = lineBoxes.flatMap((boxes, other) => (other === index ? [] : boxes));
    const important = new Set(pointValues(axis, points));
    const values = [...new Set([...tickValues(axis, step), ...important])].sort((a, b) => a - b);
    return values.map((value): AxisNumber => {
      const at = axisPoint(axis, value);
      return {
        id: `axis-${axis.name}-${value}`,
        text: String(value),
        tick: [at[0], -at[1]],
        normal: preferredNormal(axis),
        size: font * AXIS_NUMBER_SHARE,
        avoid,
        important: important.has(value),
      };
    });
  });
}

function overlap(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}

/** Where a number stands beside its tick, and the box it occupies there. */
function standing(number: AxisNumber, font: number, metrics?: FlatLabelMetrics): { at: Pt2; box: Box } {
  const label = (at: Pt2): ProjectionLabel => ({ id: number.id, text: number.text, at, size: number.size, anchor: 'middle' });
  // The box is measured at the tick, then pushed out along the normal by its own extent.
  const here = labelBox(label(number.tick), metrics);
  const reach = (Math.abs(number.normal[0]) * here.width + Math.abs(number.normal[1]) * here.height) / 2 + font * (TICK_LENGTH / 2 + GAP);
  const at: Pt2 = [number.tick[0] + number.normal[0] * reach, number.tick[1] + number.normal[1] * reach];
  return { at, box: labelBox(label(at), metrics) };
}

/**
 * The numbers at the coordinates of the drawing's points, placed before anything else: they stand
 * beside their ticks whatever is there, and only give way to another such number (two of them closer
 * than a number is wide, which happens only where the step has thinned the rest).
 */
export function placeImportantNumbers(
  numbers: readonly AxisNumber[],
  font: number,
  metrics?: FlatLabelMetrics,
): Map<string, { at: Pt2; box: Box }> {
  const placed = new Map<string, { at: Pt2; box: Box }>();
  for (const number of numbers) {
    if (!number.important) continue;
    const here = standing(number, font, metrics);
    if ([...placed.values()].some((other) => overlap(here.box, other.box))) continue;
    placed.set(number.id, here);
  }
  return placed;
}

/**
 * The centre of every number that found room, by id. `blockers` are the boxes everything else
 * occupies (points, names, lengths, the letters of the axes); the numbers placed first are blockers
 * of the later ones. The numbers of `fixed` (the drawing's points' coordinates) are placed already.
 */
export function placeAxisNumbers(
  numbers: readonly AxisNumber[],
  blockers: readonly Box[],
  font: number,
  metrics?: FlatLabelMetrics,
  fixed: ReadonlyMap<string, { at: Pt2; box: Box }> = placeImportantNumbers(numbers, font, metrics),
): Map<string, Pt2> {
  const placed = new Map<string, Pt2>([...fixed].map(([id, here]) => [id, here.at]));
  const taken: Box[] = [...blockers, ...[...fixed.values()].map((here) => here.box)];
  for (const number of numbers) {
    if (number.important) continue;
    const here = standing(number, font, metrics);
    if ([...taken, ...number.avoid].some((blocker) => overlap(here.box, blocker))) continue;
    placed.set(number.id, here.at);
    taken.push(here.box);
  }
  return placed;
}

/** The boxes along an axis line and over its arrowhead, so that nothing is written across them. */
export function axisLineBoxes(axis: DrawnAxis, font: number): Box[] {
  const step = font * 0.25;
  const length = Math.hypot(axis.tip[0] - axis.tail[0], axis.tip[1] - axis.tail[1]);
  const parts = Math.max(1, Math.ceil(length / step));
  const at = (along: number): Pt2 => [
    axis.tail[0] + (axis.tip[0] - axis.tail[0]) * along,
    -(axis.tail[1] + (axis.tip[1] - axis.tail[1]) * along),
  ];
  const line = Array.from({ length: parts + 1 }, (_, part): Box => boxAround([at(part / parts)], step / 2));
  // The head is wider than the line: a few boxes across it.
  const headParts = 3;
  const head = Array.from({ length: headParts + 1 }, (_, part): Box => {
    const back = (ARROW_LENGTH * font * (1 - part / headParts)) / length;
    return boxAround([at(1 - back)], font * ARROW_WING);
  });
  return [...line, ...head];
}

/**
 * The row of numbers along an axis, as boxes from its line out to the far side of the numbers on the side they stand:
 * a length or a plane's letter written there would read as the number of a tick.
 */
export function axisNumberBand(axis: DrawnAxis, font: number): Box[] {
  const normal = preferredNormal(axis);
  const step = font * 0.25;
  const length = Math.hypot(axis.tip[0] - axis.tail[0], axis.tip[1] - axis.tail[1]);
  const parts = Math.max(1, Math.ceil(length / step));
  return Array.from({ length: parts + 1 }, (_, part): Box => {
    const along = part / parts;
    const at: Pt2 = [axis.tail[0] + (axis.tip[0] - axis.tail[0]) * along, -(axis.tail[1] + (axis.tip[1] - axis.tail[1]) * along)];
    const reach = font * NUMBER_BAND;
    return boxAround(
      [
        [at[0], at[1]],
        [at[0] + normal[0] * reach, at[1] + normal[1] * reach],
      ],
      step / 2,
    );
  });
}
