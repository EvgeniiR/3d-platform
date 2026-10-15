/**
 * The marks a step's cues are drawn with, in space and in numbers.
 *
 * The 3D scene draws these marks and the orthographic drawing draws their parallel projection
 * (D-060), so the geometry of a mark is decided once, here: no Three.js, nothing flat. A
 * consumer places the points where it draws.
 */

import { radIsZero } from '../math/rad';
import { vApprox, vDot, vSub } from '../math/vec3';
import type { Cue } from '../solve/types';
import { add, dot, length, scale, sub, unit, type Vec } from '../geometry/vec';

/** Links in an angle arc. */
export const ARC_STEPS = 40;
/** How far along its arms the angle mark stands, as a share of the shorter arm. */
const ARC_SHARE = 0.32;
/** The side of a right angle's corner, as a share of the mark's radius. */
const CORNER_SHARE = 0.75;

/** The mark of an angle: an arc with a light sector under it, or a square corner for a right angle. */
export interface AngleMark {
  vertex: Vec;
  /** The stroke: the arc from the first arm to the second, or the three corners of the square. */
  stroke: Vec[];
  /** The arc the light sector is a fan of, about the vertex; `null` under a right-angle corner, which is not filled. */
  sector: Vec[] | null;
  /**
   * Where the angle's letter belongs: the middle of the arc, or the far corner of the square. The
   * letter steps off the anchor away from the vertex by `offset` in space; a flat drawing steps by
   * its own measure along the projected direction.
   */
  label: { anchor: Vec; offset: number };
}

/**
 * The mark of an angle cue, or `null` when the arms are degenerate (a zero arm, or arms along one line).
 *
 * The mark's size follows the shorter arm and never exceeds the figure's own size, `sceneRadius`,
 * so a long arm does not throw the arc far off the figure. A right angle is decided exactly, on the
 * cue's own coordinates.
 */
export function angleMark(cue: Extract<Cue, { kind: 'angle' }>, sceneRadius: number): AngleMark | null {
  const vertex = vApprox(cue.at);
  const first = vApprox(vSub(cue.toward1, cue.at));
  const second = vApprox(vSub(cue.toward2, cue.at));
  const l1 = length(first);
  const l2 = length(second);
  if (!(l1 > 1e-6) || !(l2 > 1e-6)) return null;
  const d1 = scale(first, 1 / l1);
  const d2 = scale(second, 1 / l2);
  const radius = Math.min(l1, l2, sceneRadius) * ARC_SHARE;
  const alongArms = (a: number, b: number): Vec => add(add(vertex, scale(d1, a)), scale(d2, b));

  if (radIsZero(vDot(vSub(cue.toward1, cue.at), vSub(cue.toward2, cue.at)))) {
    // A right angle is customarily marked with a square corner, not an arc.
    const size = radius * CORNER_SHARE;
    const far = alongArms(size, size);
    return { vertex, stroke: [alongArms(size, 0), far, alongArms(0, size)], sector: null, label: { anchor: far, offset: 0 } };
  }

  const cos = Math.min(1, Math.max(-1, dot(d1, d2)));
  const angle = Math.acos(cos);
  // The unit vector across d1 towards d2, in the plane of the angle.
  const e = unit(sub(d2, scale(d1, cos)));
  if (!e) return null;
  const point = (t: number): Vec => add(add(vertex, scale(d1, radius * Math.cos(t))), scale(e, radius * Math.sin(t)));
  const arc: Vec[] = [];
  for (let step = 0; step <= ARC_STEPS; step += 1) arc.push(point((angle * step) / ARC_STEPS));
  return { vertex, stroke: arc, sector: arc, label: { anchor: point(angle / 2), offset: radius * 0.5 } };
}
