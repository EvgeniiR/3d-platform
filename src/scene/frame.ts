/**
 * How far the camera stands from what it looks at.
 *
 * The rules live apart from `viewport.ts` for the same reason `axes.ts` and `dragGuard.ts`
 * do: they are arithmetic over the camera angle and the shape of the container, and a test
 * must be able to sweep them over a grid of sizes without a WebGL context.
 *
 * A perspective camera holds its vertical angle and derives the horizontal one from the
 * aspect ratio. So a container that grows narrower keeps the figure's height on screen and
 * loses it sideways: the drawing spills past the left and right edges without a single
 * number in the camera changing. Everything here answers that one question — which side of
 * the frame is the tighter one, and how far the camera has to stand for the figure to fit
 * inside it.
 *
 * The scene has two projections, and both are driven through one orbit rig: a perspective
 * camera that `OrbitControls` moves. In parallel projection a second, orthographic camera
 * is derived from the rig each time it is drawn (`parallelCamera.ts`), its frame being the
 * rig's frame at the orbit centre. So every rule here keeps talking about the rig's
 * distance and angle; the projection only changes how much of the frame one unit of
 * distance buys (`extent`).
 */

import type { Projection } from './view';

/** Room left around the figure so that vertex labels and axis arrows are not cut by the edge. */
export const FRAME_MARGIN = 1.25;

/**
 * The narrowest shape the frame still counts. A container thinner than one to five stops
 * being a drawing surface, and without the floor the distance would run away to infinity
 * and take the near/far planes with it.
 */
const NARROWEST_ASPECT = 0.2;

/**
 * Half-angle of the tighter side of the frame — the side that decides when a figure fits.
 *
 * Wide containers are limited by the camera's own vertical angle, tall ones by the
 * horizontal angle the aspect ratio leaves.
 */
export function limitingHalfAngle(fovDegrees: number, aspect: number): number {
  const vertical = (fovDegrees * Math.PI) / 360;
  const horizontal = Math.atan(Math.tan(vertical) * Math.max(aspect, NARROWEST_ASPECT));
  return Math.min(vertical, horizontal);
}

/**
 * How much of the frame's reach one unit of distance buys: the sine for a perspective
 * camera (a sphere touching the frame's edge rays), the tangent for the parallel camera,
 * whose frame is the rig's frame at the orbit centre.
 */
function extent(half: number, projection: Projection): number {
  return projection === 'parallel' ? Math.tan(half) : Math.sin(half);
}

/**
 * How far a sphere of that radius has to stand to sit inside the frame with the margin
 * around it.
 */
export function fitDistance(
  radius: number,
  fovDegrees: number,
  aspect: number,
  projection: Projection = 'perspective',
): number {
  return (Math.max(radius, 1) * FRAME_MARGIN) / extent(limitingHalfAngle(fovDegrees, aspect), projection);
}

/**
 * The reach of the frame: the radius of the largest sphere around the orbit target that
 * still fits, margin included. This is the number a resize has to preserve — it is what
 * «the figure is visible whole» means, and it says nothing about the direction the camera
 * looks from or about how close the teacher has zoomed in.
 */
export function frameReach(
  distance: number,
  fovDegrees: number,
  aspect: number,
  projection: Projection = 'perspective',
): number {
  return (distance * extent(limitingHalfAngle(fovDegrees, aspect), projection)) / FRAME_MARGIN;
}

/**
 * How the distance must change when the container reshapes, so that the frame keeps its
 * reach.
 *
 * Scaling the distance the camera already stands at, rather than fitting the figure anew,
 * is what keeps the teacher's own work: a scene turned by hand keeps its direction, and a
 * scene zoomed in by hand keeps the same share of the figure in view. A container that
 * only grows wider gives back exactly `1`, because the vertical angle was already the
 * tighter one and nothing about the frame changed.
 */
export function reframeScale(
  fovDegrees: number,
  before: number,
  after: number,
  projection: Projection = 'perspective',
): number {
  return (
    extent(limitingHalfAngle(fovDegrees, before), projection)
    / extent(limitingHalfAngle(fovDegrees, after), projection)
  );
}

/**
 * The factor the rig's distance is multiplied by when the projection changes, so that the
 * frame keeps its reach — a fitted figure stays fitted in both directions. From perspective
 * to parallel it is the cosine of the limiting half-angle: below one, the rig comes nearer.
 */
export function projectionSwitchScale(
  fovDegrees: number,
  aspect: number,
  from: Projection,
  to: Projection,
): number {
  const half = limitingHalfAngle(fovDegrees, aspect);
  return extent(half, from) / extent(half, to);
}

/**
 * Half the height of the parallel camera's frame: the rig's frame at the orbit centre,
 * `distance` away from the rig.
 */
export function parallelHalfHeight(distance: number, fovDegrees: number): number {
  return distance * Math.tan((fovDegrees * Math.PI) / 360);
}

/**
 * CSS pixels of a canvas's width covered from its left and its right edge by an overlay
 * drawer (`src/ui/drawerCover.ts` reads them off the page).
 */
export interface SideCover {
  left: number;
  right: number;
  /**
   * CSS pixels of the canvas's height covered from its bottom edge by an overlay that stands
   * over the drawing — the step caption of the folded walkthrough. Absent means none. A band that
   * would leave less than `LEAST_VISIBLE_SHARE` of the height is ignored, like a strip that
   * narrow.
   */
  bottom?: number;
}

/**
 * The share of a canvas an open drawer must leave for a flight to aim into it. Below it the
 * strip is a sliver beside the drawer: the flight aims at the whole canvas as before, and
 * the class sees the figure the moment the drawer closes.
 */
export const LEAST_VISIBLE_SHARE = 0.25;

/**
 * Where a flight aims when an overlay drawer covers part of the canvas, or a caption stands
 * over its bottom edge.
 *
 * `cover` is how many CSS pixels of the canvas's width the drawers take from its left and
 * right edges, and of its height the caption takes from the bottom. The orbit centre is drawn
 * at the middle of what they leave — `shift` pixels right and `shiftY` pixels below the
 * canvas middle (negative: left and above), which the camera reaches by moving its principal
 * point, not by moving: a line seen end-on stays end-on only from a point of that line. And
 * the camera draws back by `scale` where what is left is smaller than the frame, so the
 * figure keeps inside it the reach it had inside the whole frame. The part left is a
 * sub-window of the canvas: its half-angles are those of the whole frame cut down to it
 * (never nearer).
 *
 * `null` when nothing is covered, or when the strip is too narrow to aim into.
 */
export function stripFrame(
  fovDegrees: number,
  width: number,
  height: number,
  cover: SideCover,
  projection: Projection = 'perspective',
): { shift: number; shiftY: number; scale: number } | null {
  const left = Math.max(0, cover.left);
  const right = Math.max(0, cover.right);
  if (width <= 0 || height <= 0) return null;
  // A band that leaves too little height is not aimed into: the caption then lies over the
  // drawing as it did before, and the class sees the figure the moment it goes.
  const band = Math.max(0, cover.bottom ?? 0);
  const bottom = height - band >= height * LEAST_VISIBLE_SHARE ? band : 0;
  if (left + right < 0.5 && bottom < 0.5) return null;
  const strip = width - left - right;
  if (strip < width * LEAST_VISIBLE_SHARE) return null;
  const vertical = (fovDegrees * Math.PI) / 360;
  const reach = (w: number, h: number): number => extent(Math.min(
    Math.atan(Math.tan(vertical) * h / height),
    limitingHalfAngle(fovDegrees, w / height),
  ), projection);
  return {
    shift: (left - right) / 2,
    shiftY: -bottom / 2,
    scale: Math.max(1, reach(width, height) / reach(strip, height - bottom)),
  };
}
