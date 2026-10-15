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
  const ends = solid.kind === 'cylinder' ? [solid.base, solid.top] : [solid.base, solid.apex];
  return ends.flatMap(([x, y, z]) => [[x - r, y - r, z - r] as Vec, [x + r, y + r, z + r] as Vec]);
}

/** The box of the points together with the round bodies, resolved (never empty, includes the origin). */
export function figureBox(points: readonly Vec[], solids: readonly Solid[]): Box3Like {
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
  return resolveFigureBox(min[0] === Infinity ? null : { min, max });
}

/** The radius of the sphere around a box: half its diagonal, never less than one. */
export function boxRadius(box: Box3Like): number {
  return Math.max(Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2, 1);
}
