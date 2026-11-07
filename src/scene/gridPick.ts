/**
 * The drawn grid as a target: the plane z = 0 inside the square the grid is drawn over. Numbers
 * only, so the rule is swept over pointer rays without a camera or a scene.
 */

/** A pointer ray: where it starts and where it goes. */
export interface PickRay {
  origin: readonly [number, number, number];
  direction: readonly [number, number, number];
}

/** A ray this close to horizontal meets the plane too far away to mean anything. */
const MIN_SLOPE = 1e-6;

/**
 * Where the ray meets the grid, or null: it runs parallel to the plane, meets it behind the
 * pointer, or meets it outside the rectangle the grid is drawn over (a hit
 * beyond the drawn grid would put a point where no line of it stands). The grid is a rectangle, `half`
 * its two half-sides.
 */
export function gridHit(ray: PickRay, half: { x: number; y: number }): [number, number, number] | null {
  const length = Math.hypot(...ray.direction);
  if (!(length > 0) || !(Math.abs(ray.direction[2]) / length > MIN_SLOPE)) return null;
  const t = -ray.origin[2] / ray.direction[2];
  if (!Number.isFinite(t) || t <= 0) return null;
  const x = ray.origin[0] + t * ray.direction[0];
  const y = ray.origin[1] + t * ray.direction[1];
  if (!(Math.abs(x) <= half.x && Math.abs(y) <= half.y)) return null;
  return [x, y, 0];
}
