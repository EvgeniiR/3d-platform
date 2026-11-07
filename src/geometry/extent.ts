/**
 * How big a figure is: the box of its points and round bodies, and the radius of the sphere around it.
 *
 * The scene's camera and axes, and the size of the marks the cues draw (an angle arc is capped by
 * it), all measure the figure by this box. It lives in numbers, apart from three.js, so the
 * orthographic drawing asks the same question and gets the same answer.
 */

import type { Solid } from './quadric';
import type { Vec } from './vec';

/** A numeric box independent of three.js: minimum and maximum along the three axes. */
export interface Box3Like {
  min: [number, number, number];
  max: [number, number, number];
}

/**
 * The figure's box, ready for both the camera and the axes: it always includes the origin and is
 * never empty.
 *
 * A figure without points and bodies — the ordinary state of «Sketch» and the result of
 * «Empty scene» in the templates, not a rare edge case — has no box of its own. Previously the
 * camera and the axes had two different fallbacks for this case: an asymmetric box with its
 * centre shifted away from the origin for the camera (so the orbit did not rotate about zero) and
 * a box collapsed to a point for the axes (so their length degenerated to one cell). Here there
 * is one variant for both places — a box symmetric about the origin: then the centre coincides
 * with the origin, and the axes get their length the same way as for any other figure.
 */
export function resolveFigureBox(gathered: Box3Like | null): Box3Like {
  const base = gathered ?? { min: [-2, -2, -2], max: [2, 2, 2] };
  return {
    min: [Math.min(base.min[0], 0), Math.min(base.min[1], 0), Math.min(base.min[2], 0)],
    max: [Math.max(base.max[0], 0), Math.max(base.max[1], 0), Math.max(base.max[2], 0)],
  };
}

/**
 * The room a scene without a figure gives its coordinate axes, grid and camera: positive halves
 * reach 5 and negative ones 3 (a textbook task puts a point at x = 5 or at (−3; 4; −4)), so the
 * teacher can place points on the axes without the view growing under their hand.
 */
export const LESSON_EXTENT: Box3Like = { min: [-3, -3, -3], max: [5, 5, 5] };

/**
 * A scene without a figure: no polyhedron vertex and no round body. A rule over what the scene
 * holds, never over the template that made it (D-102).
 */
export function isFigureless(points: readonly { role: string }[], bodyCount: number): boolean {
  return bodyCount === 0 && !points.some((point) => point.role === 'vertex');
}

/** The points sufficient for a body to fit the frame entirely: two corners of the box around a sphere, around each end of an axis. */
export function solidExtent(solid: Solid): Vec[] {
  const r = solid.radius;
  if (solid.kind === 'sphere') {
    const [x, y, z] = solid.center;
    return [
      [x - r, y - r, z - r],
      [x + r, y + r, z + r],
    ];
  }
  const ends = solid.kind === 'cone' ? [solid.base, solid.apex] : [solid.base, solid.top];
  return ends.flatMap(([x, y, z]) => [[x - r, y - r, z - r] as Vec, [x + r, y + r, z + r] as Vec]);
}

/**
 * The box of the points together with the round bodies, resolved (never empty, includes the
 * origin). A scene without a figure (`figureless`) also holds `LESSON_EXTENT`: its points and its
 * axes then move the frame only when a point leaves that room.
 */
export function figureBox(points: readonly Vec[], solids: readonly Solid[], figureless = false): Box3Like {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const take = (at: Vec) => {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], at[axis]);
      max[axis] = Math.max(max[axis], at[axis]);
    }
  };
  for (const at of points) take(at);
  // A round body enters the frame whole, not by its one axis: a scene with a single sphere
  // would otherwise have no size at all, and the camera would stand right at its centre.
  for (const solid of solids) for (const at of solidExtent(solid)) take(at);
  if (figureless) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], LESSON_EXTENT.min[axis]);
      max[axis] = Math.max(max[axis], LESSON_EXTENT.max[axis]);
    }
  }
  return resolveFigureBox(min[0] === Infinity ? null : { min, max });
}

/**
 * The drawing's screen unit: tick spacing, label offsets and arrow sizes are measured from it.
 * It is the radius of the box, except in a scene without a figure, where it is the radius of the
 * lesson's room until a point leaves the room by more than half: then it follows the box at two
 * thirds, so that a point of the lesson built far from the origin is not a dot beside a room-sized
 * marker, and nothing jumps while the points stay inside.
 */
export function figureUnit(box: Box3Like, figureless: boolean): number {
  return figureless ? Math.max(boxRadius(LESSON_EXTENT), boxRadius(box) / 1.5) : boxRadius(box);
}

/**
 * The least radius a box has: a figure of a few hundredths is still a figure, and a box that is a single
 * point (every vertex at the origin) must not make every size derived from it zero.
 */
export const MIN_RADIUS = 0.01;

/** The radius of the sphere around a box: half its diagonal, never less than `MIN_RADIUS`. */
export function boxRadius(box: Box3Like): number {
  return Math.max(Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2, MIN_RADIUS);
}
