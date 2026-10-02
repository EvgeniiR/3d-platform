/**
 * Picking a point by screen position, not by volume.
 *
 * The invisible sphere around a vertex grows with the figure, so at a distance the hit zone
 * shrank to a dozen or so pixels: at the board a finger did not hit it, and instead of moving the
 * point the scene rotated. The screen radius does not depend on the figure's scale and is set by
 * the pointer kind — 10 px for a mouse, 20 px for a finger.
 */

export interface ScreenCandidate {
  id: string;
  /** The point's position on screen in CSS pixels relative to the canvas. */
  x: number;
  y: number;
  /** Depth in the camera frame: the smaller, the closer to the viewer. */
  depth: number;
  /** Whether the point is hidden by the figure's body — by an ordinary raycast. */
  occluded: boolean;
}

/**
 * Whom to choose among overlapping zones.
 *
 * Order: first those not hidden by the body, then the closer ones, then those closer to the
 * pointer. A tie is broken by identifier so that the choice does not flicker between coinciding
 * points from frame to frame.
 */
export function choosePoint(
  candidates: readonly ScreenCandidate[],
  at: readonly [number, number],
  radius: number,
): string | null {
  let best: { candidate: ScreenCandidate; distance: number } | null = null;

  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.x - at[0], candidate.y - at[1]);
    if (distance > radius) continue;
    if (!best || better(candidate, distance, best.candidate, best.distance)) {
      best = { candidate, distance };
    }
  }

  return best?.candidate.id ?? null;
}

/** Depths are considered equal within this fraction: otherwise the choice jitters for no reason. */
const DEPTH_EPSILON = 1e-3;

function better(
  candidate: ScreenCandidate,
  distance: number,
  current: ScreenCandidate,
  currentDistance: number,
): boolean {
  if (candidate.occluded !== current.occluded) return !candidate.occluded;

  const depthGap = Math.abs(candidate.depth - current.depth);
  const scale = Math.max(Math.abs(candidate.depth), Math.abs(current.depth), 1);
  if (depthGap > scale * DEPTH_EPSILON) return candidate.depth < current.depth;

  if (Math.abs(distance - currentDistance) > 1e-9) return distance < currentDistance;
  return candidate.id < current.id;
}
