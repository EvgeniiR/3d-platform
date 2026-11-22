import { tr } from '../i18n/messages';
/**
 * “Translation” of a plane section: where the slider stops, where a step goes,
 * and what the inspector says about the moved plane.
 *
 * The section stores its plane as three points and a rational share of the body's extent
 * across that plane (`SceneSection.shift`, D-092). The slider is the screen's view of that
 * share: its position is a `number`, but what it writes to the document is always one of
 * the exact stops below, so nothing approximate enters the model (D-003, D-069).
 *
 * The panel draws the row and the reducer applies the press, and both ask this module and
 * `sectionShiftRange`, so the stops, the refusal and the wording cannot drift apart (D-072).
 */

import type { MeasureScale } from '../math/dimension';
import { radAsRat, radCmp, radFromRat, radMul, radSign, radToNumber, RAD_ONE, RAD_ZERO, type Rad } from '../math/rad';
import { vCross, vIsZero } from '../math/vec3';
import { rat, ratAbs, ratCmp, ratEq, ratIsZero, ratMul, ratToNumber, type Rat } from '../math/rational';
import type { FigureFace } from '../model/figure';
import { approximateLengthText, lengthText } from '../model/measures';
import { planeShare } from '../model/definitions';
import { sectionPlaneName } from '../model/sceneWording';
import { sectionBasePlane, sectionShiftRange, type SectionShiftRange } from '../model/sections';
import type { ResolvedScene, Scene, SceneSection } from '../model/types';

/**
 * How many equal steps the slider takes across the whole body.
 *
 * Forty-eight divides by 2, 3, 4, 6, 8, 12, 16 and 24, so the planes a lesson talks about —
 * through the middle, through a third of a cube's diagonal — are stops rather than places
 * between two of them, and a step is small enough that a triangle turns into a hexagon
 * under the class's eyes rather than in one jump.
 */
const SHIFT_STEPS = 48;

/**
 * Every share the slider stops at, in increasing order.
 *
 * The multiples of 1/48 inside the range — 0 among them whenever the three points' own
 * plane cuts the body — and the two exact ends when they are rational, so the plane can be
 * brought to the very place where it only touches the figure. An irrational end (a figure
 * with radicals in its coordinates) is not a share the document can hold; the last stop
 * then lies just inside it.
 */
export function shiftStops(range: Pick<SectionShiftRange, 'min' | 'max'>, steps = SHIFT_STEPS): Rat[] {
  const size = BigInt(steps);
  const at = (k: bigint): Rat => rat(k, size);
  const compare = (k: bigint, bound: Rad): number => radCmp(radFromRat(at(k)), bound);
  const guess = (value: Rad, round: (x: number) => number): bigint => {
    const approx = round(radToNumber(value) * steps);
    return BigInt(Number.isFinite(approx) ? approx : 0);
  };

  // The guess comes from a float; the exact comparisons then settle it on the true bound.
  let first = guess(range.min, Math.ceil);
  while (compare(first - 1n, range.min) >= 0) first -= 1n;
  while (compare(first, range.min) < 0) first += 1n;
  let last = guess(range.max, Math.floor);
  while (compare(last + 1n, range.max) <= 0) last += 1n;
  while (compare(last, range.max) > 0) last -= 1n;

  const stops: Rat[] = [];
  const low = radAsRat(range.min);
  if (low && (first > last || compare(first, range.min) !== 0)) stops.push(low);
  for (let k = first; k <= last; k += 1n) stops.push(at(k));
  const high = radAsRat(range.max);
  if (high && (first > last || compare(last, range.max) !== 0) && !(low && ratEq(low, high))) stops.push(high);
  return stops;
}

/** The stop the slider shows for a share: the share itself, or the nearest one to it. */
export function nearestStop(stops: readonly Rat[], share: Rat): number {
  const exact = stops.findIndex((stop) => ratEq(stop, share));
  if (exact >= 0) return exact;
  const value = ratToNumber(share);
  let best = 0;
  for (let index = 1; index < stops.length; index += 1) {
    if (Math.abs(ratToNumber(stops[index]) - value) < Math.abs(ratToNumber(stops[best]) - value)) best = index;
  }
  return best;
}

/**
 * The share one step up or down from this one — the next stop past it, so a share written
 * by hand between two stops still moves to a stop rather than by a fixed amount off-grid.
 * `null` at the end of the range.
 */
export function stepShift(stops: readonly Rat[], share: Rat, direction: 1 | -1): Rat | null {
  if (direction > 0) return stops.find((stop) => ratCmp(stop, share) > 0) ?? null;
  for (let index = stops.length - 1; index >= 0; index -= 1) {
    if (ratCmp(stops[index], share) < 0) return stops[index];
  }
  return null;
}

/**
 * How far the plane has been moved, as a length: |s|·(hi − lo)/|n|.
 *
 * Squared first, as every length is, and written by the one formatter every length uses —
 * the exact root, and the decimal behind «≈» when it is irrational (D-003). `null` at 0.
 */
function shiftDistance(range: SectionShiftRange, share: Rat, scale: MeasureScale): string | null {
  if (ratIsZero(share)) return null;
  if (range.extentSq !== null) return lengthText(radMul(radFromRat(ratMul(share, share)), range.extentSq), scale);
  return approximateLengthText(ratToNumber(ratAbs(share)) * range.extent, scale);
}

/** What the inspector row offers for one section. */
export type SectionShiftPlan =
  | {
      offered: false;
      /** Why the plane cannot be moved — said in one line where it is not already said. */
      reason: string;
      /** The plane stands moved all the same: “Reset” must stay reachable. */
      shifted: boolean;
    }
  | {
      offered: true;
      shifted: boolean;
      share: Rat;
      stops: Rat[];
      /** The slider goes opposite the plane's normal so that horizontal sections rise to the right. */
      reversed: boolean;
      /** The stop the slider stands at. */
      index: number;
      /** Where «−» and «+» go; `null` at the end of the range. */
      lower: Rat | null;
      higher: Rat | null;
      /** How far the plane has moved, with the document's unit; `null` while it has not. */
      distance: string | null;
      /** The plane it stays parallel to, in the letters the teacher named it by. */
      planeName: string;
    };

/** A horizontal plane whose normal, and so whose shares, point down. */
function pointsDown(scene: Scene, resolved: ResolvedScene, section: SceneSection): boolean {
  const plane = sectionBasePlane(scene, resolved, section);
  if (typeof plane === 'string') return false;
  const up = { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ONE };
  return vIsZero(vCross(plane.normal, up)) && radSign(plane.normal.z) < 0;
}

export function planSectionShift(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  section: SceneSection,
  scale: MeasureScale,
): SectionShiftPlan {
  const share = planeShare(section.shift);
  const shifted = share === null || !ratIsZero(share);
  if (share === null) return { offered: false, reason: tr('Перенос плоскости записан неверно'), shifted };
  const range = sectionShiftRange(scene, resolved, faces, section);
  if (typeof range === 'string') return { offered: false, reason: range, shifted };
  const increasing = shiftStops(range);
  if (increasing.length === 0) return { offered: false, reason: tr('Плоскость не удаётся перенести по шагам'), shifted };
  // A horizontal plane named so that its normal points down has its shares running downward: the slider is drawn
  // the other way round, so that to the right is always higher.
  const flipped = pointsDown(scene, resolved, section);
  const stops = flipped ? [...increasing].reverse() : increasing;
  return {
    offered: true,
    shifted,
    share,
    stops,
    reversed: flipped,
    index: nearestStop(stops, share),
    lower: stepShift(increasing, share, flipped ? 1 : -1),
    higher: stepShift(increasing, share, flipped ? -1 : 1),
    distance: shiftDistance(range, share, scale),
    planeName: sectionPlaneName(scene, section),
  };
}

/**
 * May the plane stand at this share? The reducer's question, answered by the range the
 * slider is drawn from: 0 always — “Reset” must work whatever became of the figure —
 * and any other share only where the plane can be moved at all.
 */
export function shiftAllowed(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  section: SceneSection,
  share: Rat,
): boolean {
  if (ratIsZero(share)) return true;
  return typeof sectionShiftRange(scene, resolved, faces, section) !== 'string';
}
