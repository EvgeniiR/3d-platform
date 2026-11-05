/**
 * Whether new points are already on the canvas: the question behind the camera following a
 * coordinate construction. Numbers only (normalised device coordinates), so the rule is checked
 * without a camera.
 */

export interface DeviceSpot {
  x: number;
  y: number;
  z: number;
}

/** How far from the centre of the canvas a point may stand and still count as in view: the rest is room for its label. */
export const VIEW_MARGIN = 0.92;

/** Some point is off the canvas, within a margin of its edge, or behind the camera. */
export function leavesView(spots: readonly DeviceSpot[], margin = VIEW_MARGIN): boolean {
  return spots.some(
    ({ x, y, z }) => !(Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= margin && Math.abs(y) <= margin && z >= -1 && z <= 1),
  );
}
