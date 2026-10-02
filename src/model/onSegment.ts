/**
 * Translating a click on a segment into a point definition — a mirror of `onFace.ts`, only
 * along one line rather than in two directions.
 *
 * A segment here means both an edge of the polyhedron and any drawn segment, including one
 * running inside the figure: a face diagonal, a cube diagonal, a segment between two
 * auxiliary points. If a segment has its continuation switched on, one may also click
 * beyond its ends — this gives a point on the line with a coefficient greater than one.
 *
 * Ready intersection points arrive from outside already computed: their computation is exact
 * and expensive, so it is done once per scene change, not on every click.
 *
 * The module deliberately depends on neither three.js nor React — only numbers.
 */

import { decimalString, niceRatio, quarterString, ratioParts, type Vec } from './onFace';
import type { PointDef } from './types';

/** A candidate intersection lying on this line: the place and the ready definition. */
export interface SegmentCrossing {
  at: Vec;
  def: PointDef;
}

export interface SegmentHit {
  /** The identifiers of the segment's ends. */
  a: string;
  b: string;
  from: Vec;
  to: Vec;
  /** Where the ray hit. */
  at: Vec;
  crossings?: readonly SegmentCrossing[];
}

export type SegmentSpot = { kind: 'existing'; id: string } | { kind: 'new'; def: PointDef };

export interface SegmentPlacement {
  spot: SegmentSpot;
  at: Vec;
}

export interface SegmentSnapOptions {
  snap: boolean;
}

/** How close to a node one has to click, in fractions of the segment's length. */
const NODE_TOLERANCE = 0.12;

/**
 * The tolerance for intersection points — wider than the node one. Intersections are aimed
 * at deliberately, and hitting a point on a line in space with the mouse is hard: a miss by
 * a tenth of the length is common. If the person did not mean the intersection, they will
 * see it: the ghost is labelled.
 */
const CROSSING_TOLERANCE = 0.2;

/** The snapping step beyond the segment: halves and quarters of the length. */
const OUTSIDE_STEP = 1 / 4;

function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function dist(a: Vec, b: Vec): number {
  return Math.sqrt(dot(sub(a, b), sub(a, b)));
}

/** A point of the line by fraction: P = A + t·(B − A). */
function at(from: Vec, to: Vec, t: number): Vec {
  return [0, 1, 2].map((axis) => from[axis] + t * (to[axis] - from[axis])) as unknown as Vec;
}

function snapTo(value: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return Object.is(snapped, -0) ? 0 : snapped;
}

/**
 * The main function: a click on a segment → a point.
 *
 * The cascade: an end → an intersection with another line → the midpoint → a nice fraction.
 * The order is exactly this because each next step is coarser than the previous one:
 * having hit near an end, the person meant the end, not "0.03 from the start".
 */
export function segmentClickToPlacement(
  hit: SegmentHit,
  options: SegmentSnapOptions,
): SegmentPlacement | null {
  const { a, b, from, to } = hit;
  const leg = sub(to, from);
  const lengthSq = dot(leg, leg);
  if (lengthSq < 1e-18) return null;

  const raw = dot(sub(hit.at, from), leg) / lengthSq;
  const length = Math.sqrt(lengthSq);
  const tolerance = NODE_TOLERANCE * length;

  if (!options.snap) {
    return { spot: { kind: 'new', def: onLine(a, b, decimalString(raw)) }, at: at(from, to, raw) };
  }

  // The ends of the segment.
  if (Math.abs(raw) * length <= tolerance) return { spot: { kind: 'existing', id: a }, at: from };
  if (Math.abs(raw - 1) * length <= tolerance) return { spot: { kind: 'existing', id: b }, at: to };

  // Intersections with other lines — before the midpoint: the intersection point of the
  // diagonals of a face is its midpoint, but calling it an intersection is more honest.
  const crossing = nearestCrossing(hit, CROSSING_TOLERANCE * length);
  if (crossing) return { spot: { kind: 'new', def: crossing.def }, at: crossing.at };

  // The midpoint.
  if (Math.abs(raw - 0.5) * length <= tolerance) {
    return { spot: { kind: 'new', def: { kind: 'midpoint', a, b } }, at: at(from, to, 0.5) };
  }

  // Inside the segment — a school ratio, beyond it — a fraction along the line.
  if (raw > 0 && raw < 1) {
    const t = niceRatio(raw);
    if (t === 0) return { spot: { kind: 'existing', id: a }, at: from };
    if (t === 1) return { spot: { kind: 'existing', id: b }, at: to };
    const { m, n } = ratioParts(t);
    return { spot: { kind: 'new', def: { kind: 'ratio', a, b, m, n } }, at: at(from, to, t) };
  }

  const t = snapTo(raw, OUTSIDE_STEP);
  return { spot: { kind: 'new', def: onLine(a, b, quarterString(t)) }, at: at(from, to, t) };
}

function onLine(a: string, b: string, t: string): PointDef {
  return { kind: 'on-line', a, b, t };
}

function nearestCrossing(hit: SegmentHit, tolerance: number): SegmentCrossing | null {
  let best: { crossing: SegmentCrossing; distance: number } | null = null;
  for (const crossing of hit.crossings ?? []) {
    const distance = dist(hit.at, crossing.at);
    if (distance > tolerance) continue;
    if (!best || distance < best.distance) best = { crossing, distance };
  }
  return best ? best.crossing : null;
}
