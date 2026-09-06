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
 */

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
 * How far a sphere of that radius has to stand to sit inside the frame with the margin
 * around it.
 */
export function fitDistance(radius: number, fovDegrees: number, aspect: number): number {
  return (Math.max(radius, 1) * FRAME_MARGIN) / Math.sin(limitingHalfAngle(fovDegrees, aspect));
}

/**
 * The reach of the frame: the radius of the largest sphere around the orbit target that
 * still fits, margin included. This is the number a resize has to preserve — it is what
 * «the figure is visible whole» means, and it says nothing about the direction the camera
 * looks from or about how close the teacher has zoomed in.
 */
export function frameReach(distance: number, fovDegrees: number, aspect: number): number {
  return (distance * Math.sin(limitingHalfAngle(fovDegrees, aspect))) / FRAME_MARGIN;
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
export function reframeScale(fovDegrees: number, before: number, after: number): number {
  return Math.sin(limitingHalfAngle(fovDegrees, before)) / Math.sin(limitingHalfAngle(fovDegrees, after));
}
