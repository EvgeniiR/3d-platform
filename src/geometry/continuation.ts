/**
 * How far past its ends a continued line has to run.
 *
 * Two demands meet here. The first is the one “Extend the line” was made for: the line
 * must leave the figure, because the place a teacher continues it to — “let us extend AB until they meet” — lies outside. That demand each drawing states in its own scale, and it
 * knows nothing about what stands on the line.
 *
 * The second is this module's. A point may be built *on* the continuation: the trace of a
 * cutting plane is exactly such a point, and the school construction of a section starts
 * by building it. A dash that stops short of that point says the opposite of the truth —
 * that the point is not on the line — and no explanation in the panel can undo what the
 * drawing shows. So a continued line reaches everything that stands on it, and a little
 * further, so that it reads as a line going on rather than as one ending at a dot.
 *
 * The answer is a share of the line's own length, past each end, which is what both
 * drawings need: a parallel projection is affine, so the share is the same on the plane as
 * it is in space (`projectContinuations`), and the spatial scene multiplies it back by the
 * length it already has in hand.
 */

import type { Vec } from '../model/onFace';

/** How much further than the farthest point, so the dashes do not simply end on it. */
const OVERSHOOT = 0.08;
/** How far off the line a point may sit and still count as standing on it. */
const OFF_LINE = 1e-6;

const sub = (to: Vec, from: Vec): Vec => [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
const dot = (one: Vec, two: Vec): number => one[0] * two[0] + one[1] * two[1] + one[2] * two[2];

/**
 * The share past the ends that the points standing on this line ask for; zero when none
 * of them stands outside the segment itself.
 */
export function standingReach(a: Vec, b: Vec, points: Iterable<Vec>): number {
  const leg = sub(b, a);
  const lengthSq = dot(leg, leg);
  if (lengthSq <= 0) return 0;
  const tolerance = lengthSq * OFF_LINE * OFF_LINE;
  let share = 0;
  for (const point of points) {
    const from = sub(point, a);
    const along = dot(from, leg) / lengthSq;
    // The distance to the line, squared, without a square root: |from|² − (along·|leg|)².
    const gap = dot(from, from) - along * along * lengthSq;
    if (gap > tolerance) continue;
    const past = along > 1 ? along - 1 : along < 0 ? -along : 0;
    if (past > share) share = past;
  }
  return share > 0 ? share + OVERSHOOT : 0;
}
