/**
 * The strokes a teacher's mark is drawn with, in space and in numbers.
 *
 * The 3D scene draws these strokes and the orthographic drawing draws their parallel projection (as for
 * the marks of a solution step, `cueShapes.ts`), so the shape of a mark is decided once, here: no Three.js,
 * nothing flat. A mark is a few short polylines beside the lines it speaks of: arcs inside an angle, a square corner for a
 * right one, ticks across equal segments, chevrons along parallel lines.
 */

import { add, cross, dot, length, scale, sub, unit, type Vec } from '../geometry/vec';

/** Links in an angle arc. */
const ARC_STEPS = 24;
/** How far an angle's first arc stands from its vertex, as a share of the figure's size, at most a share of the shorter arm. */
const ARC_SIZE = 0.09;
const ARC_ARM_SHARE = 0.32;
/** The side of a right angle's corner, as a share of the same radius. */
const CORNER_SHARE = 0.75;
/** The gap between the arcs of one angle, as a share of the first radius. */
const ARC_GAP = 0.3;
/** A tick across a segment: its half-length and the distance between ticks, as shares of the figure's size. */
const TICK_HALF = 0.04;
const TICK_STEP = 0.03;
/** A chevron on a parallel line: half its width, its depth and the distance between chevrons, as shares of the figure's size. */
const CHEVRON_HALF = 0.035;
const CHEVRON_DEPTH = 0.045;
const CHEVRON_STEP = 0.035;
/** No mark is wider than this share of the segment it stands on. */
const SEGMENT_SHARE = 0.4;

export type MarkStroke = Vec[];

/** A line that is not horizontal has a horizontal normal; a vertical one gets the x axis. */
function acrossLine(direction: Vec, planeNormal?: Vec): Vec | null {
  if (planeNormal) return unit(cross(direction, planeNormal));
  const reference: Vec = Math.abs(unit(direction)?.[2] ?? 1) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  return unit(cross(direction, reference));
}

/** An angle: `arcs` concentric arcs between its arms, or the square corner of a right angle. */
export function angleStrokes(at: Vec, a: Vec, b: Vec, arcs: number | 'right', size: number): MarkStroke[] {
  const first = sub(a, at);
  const second = sub(b, at);
  const l1 = length(first);
  const l2 = length(second);
  if (!(l1 > 1e-9) || !(l2 > 1e-9)) return [];
  const d1 = scale(first, 1 / l1);
  const d2 = scale(second, 1 / l2);
  const radius = Math.min(l1, l2, size) * Math.min(ARC_SIZE * 2, ARC_ARM_SHARE);
  const alongArms = (x: number, y: number): Vec => add(add(at, scale(d1, x)), scale(d2, y));
  if (arcs === 'right') {
    const side = radius * CORNER_SHARE;
    return [[alongArms(side, 0), alongArms(side, side), alongArms(0, side)]];
  }
  const cos = Math.min(1, Math.max(-1, dot(d1, d2)));
  const angle = Math.acos(cos);
  const across = unit(sub(d2, scale(d1, cos)));
  if (!across) return [];
  const strokes: MarkStroke[] = [];
  for (let index = 0; index < arcs; index += 1) {
    const r = radius * (1 + ARC_GAP * index);
    const arc: Vec[] = [];
    for (let step = 0; step <= ARC_STEPS; step += 1) {
      const t = (angle * step) / ARC_STEPS;
      arc.push(add(at, add(scale(d1, r * Math.cos(t)), scale(across, r * Math.sin(t)))));
    }
    strokes.push(arc);
  }
  return strokes;
}

/**
 * Where on a segment a mark stands when several marks share it: the `index`-th of `of` marks stands at
 * the share `(index + 1) / (of + 1)` of the way, so two marks never merge at the midpoint, and each is
 * given its share of the segment.
 */
export interface MarkSlot {
  index: number;
  of: number;
}

const slotAlong = (slot?: MarkSlot): number => (slot ? (slot.index + 1) / (slot.of + 1) : 0.5);
const slotShare = (slot?: MarkSlot): number => (slot ? Math.min(SEGMENT_SHARE, 0.8 / (slot.of + 1)) : SEGMENT_SHARE);

/** Ticks across a segment, `ticks` of them in a row about its middle, or about its `slot` when marks share it. */
export function tickStrokes(from: Vec, to: Vec, ticks: number, size: number, slot?: MarkSlot, planeNormal?: Vec): MarkStroke[] {
  const along = sub(to, from);
  const long = length(along);
  const direction = unit(along);
  const across = direction ? acrossLine(along, planeNormal) : null;
  if (!direction || !across || !(long > 1e-9)) return [];
  const fit = Math.min(1, (long * slotShare(slot)) / (size * (TICK_HALF + (TICK_STEP * (ticks - 1)) / 2) || 1));
  const half = size * TICK_HALF * fit;
  const step = size * TICK_STEP * fit;
  const middle = add(from, scale(along, slotAlong(slot)));
  const strokes: MarkStroke[] = [];
  for (let index = 0; index < ticks; index += 1) {
    const centre = add(middle, scale(direction, (index - (ticks - 1) / 2) * step));
    strokes.push([add(centre, scale(across, half)), sub(centre, scale(across, half))]);
  }
  return strokes;
}

/** Chevrons along a line, `arrows` of them in a row about its middle, pointing the way of `heading`. */
export function chevronStrokes(
  from: Vec,
  to: Vec,
  arrows: number,
  size: number,
  heading: Vec,
  slot?: MarkSlot,
  planeNormal?: Vec,
): MarkStroke[] {
  const along = sub(to, from);
  const long = length(along);
  const direction = unit(along);
  const across = direction ? acrossLine(along, planeNormal) : null;
  if (!direction || !across || !(long > 1e-9)) return [];
  const forward = dot(direction, heading) < 0 ? scale(direction, -1) : direction;
  const fit = Math.min(1, (long * slotShare(slot)) / (size * (CHEVRON_DEPTH + (CHEVRON_STEP * (arrows - 1)) / 2) || 1));
  const half = size * CHEVRON_HALF * fit;
  const depth = size * CHEVRON_DEPTH * fit;
  const step = size * CHEVRON_STEP * fit;
  const middle = add(from, scale(along, slotAlong(slot)));
  const strokes: MarkStroke[] = [];
  for (let index = 0; index < arrows; index += 1) {
    const tip = add(middle, scale(forward, (index - (arrows - 1) / 2) * step + depth / 2));
    const back = sub(tip, scale(forward, depth));
    strokes.push([add(back, scale(across, half)), tip, sub(back, scale(across, half))]);
  }
  return strokes;
}

/**
 * One piece of a mark, standing on its own points: an angle on its three, a line's ticks or chevrons on its two.
 * A flat drawing that cannot show the whole mark shows the pieces that stand on what it shows.
 */
export type MarkPart =
  | { kind: 'angle'; points: [Vec, Vec, Vec]; arcs: number | 'right' }
  | { kind: 'ticks'; points: [Vec, Vec]; count: number; slot?: MarkSlot }
  | { kind: 'chevrons'; points: [Vec, Vec]; count: number; heading: Vec; slot?: MarkSlot };

/** The strokes of a piece, scaled by the figure's `size`. */
export function partStrokes(part: MarkPart, size: number, planeNormal?: Vec): MarkStroke[] {
  switch (part.kind) {
    case 'angle':
      return angleStrokes(part.points[0], part.points[1], part.points[2], part.arcs, size);
    case 'ticks':
      return tickStrokes(part.points[0], part.points[1], part.count, size, part.slot, planeNormal);
    case 'chevrons':
      return chevronStrokes(part.points[0], part.points[1], part.count, size, part.heading, part.slot, planeNormal);
  }
}
