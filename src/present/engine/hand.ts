/**
 * How a held thing follows the hand. The disc of the sun is a short lever on a long shadow: one
 * pixel of the hand moves the shadow by several, and a pixel is the finest step a hand can make, so
 * followed exactly the shadow would jump. Eased over a few frames the same step is a glide, and a
 * tremor of the hand on a board stays out of the picture. The leash holds it under the hand: however
 * fast the hand goes, the thing is never further behind than a small part of its own size.
 */

export type Point = readonly [number, number];

const LAG_SECONDS = 0.09;
/** Of the height of the stage: under the disc, whose radius is about three times this. */
const LEASH = 16 / 1080;
/** Closer than this it has arrived, which ends the frames it costs. */
const ARRIVED = 0.5;

const arrived = (at: Point, target: Point): boolean => Math.hypot(target[0] - at[0], target[1] - at[1]) < ARRIVED;

/** Where it stands after `seconds`, on a stage `height` pixels high. */
export function follow(at: Point, target: Point, seconds: number, height: number): Point {
  if (arrived(at, target)) return target;
  const k = 1 - Math.exp(-seconds / LAG_SECONDS);
  const x = target[0] - (target[0] - at[0]) * (1 - k);
  const y = target[1] - (target[1] - at[1]) * (1 - k);
  const gap = Math.hypot(target[0] - x, target[1] - y);
  const leash = LEASH * height;
  if (gap <= leash) return [x, y];
  return [target[0] - ((target[0] - x) * leash) / gap, target[1] - ((target[1] - y) * leash) / gap];
}
