import { add, cross, dot, reject, scale, unit, type Vec } from '../geometry/vec';

/**
 * The school view of a face: the camera direction that shows one chosen face "in front",
 * with its top neighbour and one side neighbour visible too.
 *
 * It is the standard rectangular dimetric projection (GOST 2.317): the viewing direction
 * has the direction cosines (√7/3, 1/3, 1/3) with the face's normal, its "right" and its
 * "up". Drawn that way the face's own two axes keep 0.943 of their length, the receding
 * axis is drawn at 0.471 — the textbook's 1 : ½ — and the axes lie at 7°10′ (the front
 * horizontal) and 41°25′ (the receding one). It is a true orthogonal parallel projection,
 * so the camera can reach it, and it is the closest standard drawing to the cabinet
 * drawing a textbook shows.
 *
 * The face is deliberately not seen exactly face-on (that is «Смотреть на эту грань»):
 * a face-on view hides the neighbours and reads as a flat drawing, not as a solid.
 *
 * A lateral face is shown upright, independent of where the camera stood. A base or a top
 * has no upright of its own, and it is drawn from above, from the side the teacher already
 * looks from, so the flight never swings the figure half-way round. That holds for a face
 * within about 20 degrees of horizontal (|n.z| > `LATERAL_LIMIT`); a more tilted face is a
 * lateral one, because there the camera's own horizontal part can lose to the normal's tilt.
 *
 * «From above» is the rule for a bottom base as much as for a top: the body stands on its
 * base, and a camera under the floor shows the figure from a side nobody draws it from, with
 * the grid in front of it. The bottom base is then seen through the body, like every hidden
 * edge of the drawing, at the same dimetric angle as a top.
 */

/** Cosine between the viewing direction and the normal of the face put in front. */
export const DIMETRIC_NORMAL = Math.sqrt(7) / 3;
/** Cosine between the viewing direction and each of the face's two own axes. */
export const DIMETRIC_SIDE = 1 / 3;
/** The horizontal side of the standard isometric view — the fallback when the camera looks straight down or up. */
export const ISO_SIDE: Vec = unit([0.95, -1.35, 0]) as Vec;

const Z: Vec = [0, 0, 1];
/**
 * A face whose normal has |n.z| above this counts as a base rather than a lateral face.
 * The «base stays on the teacher's side» guarantee holds from exactly this tilt: nearer the
 * vertical the camera's own horizontal part wins over the normal's.
 */
export const LATERAL_LIMIT = 0.94;

function unitHorizontal(v: Vec): Vec | null {
  return unit([v[0], v[1], 0]);
}

/**
 * The unit offset of the camera from the orbit centre for a face with outward `normal`;
 * `current` is the camera's present offset (used only for a base). Null for a zero normal.
 */
export function frontViewOffset(normal: Vec, current: Vec): Vec | null {
  const unitNormal = unit(normal);
  if (!unitNormal) return null;
  const lateral = Math.abs(unitNormal[2]) <= LATERAL_LIMIT;
  // A base is seen from above whichever way its outward normal points.
  const n = lateral || unitNormal[2] > 0 ? unitNormal : scale(unitNormal, -1);
  const side = lateral ? unitHorizontal(n) : (unitHorizontal(current) ?? ISO_SIDE);
  if (!side) return null;
  const right = unit(reject(cross(Z, side), n));
  if (!right) return null;
  let up = unit(cross(n, right));
  if (!up) return null;
  if (lateral ? up[2] < 0 : dot(up, side) < 0) up = scale(up, -1);
  return add(add(scale(n, DIMETRIC_NORMAL), scale(right, DIMETRIC_SIDE)), scale(up, DIMETRIC_SIDE));
}
