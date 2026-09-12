/** A displayed segment's numeric location, before the shared exact placement policy. */
import type { Pt2, Vec } from '../geometry/vec';

export function segmentScreenHit(pointer: Pt2, from: Pt2, to: Pt2, a: Vec, b: Vec): { at: Vec; distance: number } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const lengthSq = dx * dx + dy * dy;
  const share = lengthSq > 1e-12 ? Math.max(0, Math.min(1, ((pointer[0] - from[0]) * dx + (pointer[1] - from[1]) * dy) / lengthSq)) : 0;
  return {
    at: a.map((value, axis) => value + (b[axis] - value) * share) as unknown as Vec,
    distance: Math.hypot(from[0] + share * dx - pointer[0], from[1] + share * dy - pointer[1]),
  };
}
