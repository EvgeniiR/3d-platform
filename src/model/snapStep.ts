/**
 * The steps a point snaps to in this scene: the cell of the drawn grid and the step of free coordinates.
 *
 * Both follow the size of the figure by the one rule of `geometry/gridScale.ts` that draws the grid, so
 * "on the grid" means the same on the screen and in the definition: half a unit and one unit in the
 * ordinary scenes, tens in a figure of hundreds, a fraction in a figure of a tenth. Every step is a
 * rational number, so a snapped coordinate stays exact (D-003).
 */

import { boxRadius, figureBox, isFigureless } from '../geometry/extent';
import { gridStep, snapStep } from '../geometry/gridScale';
import type { Vec } from '../geometry/vec';
import { radToNumber } from '../math/rad';
import { vApprox } from '../math/vec3';
import { resolveBodies, solidOfBody } from './bodies';
import { resolveScene } from './resolveScene';
import type { ResolvedScene, Scene } from './types';

export interface SnapSteps {
  /** The cell of the grid: the step a point snaps to on a plane or a coordinate plane's grid. */
  cell: number;
  /** The step of free coordinates and of a point on an axis. */
  free: number;
}

/** The steps for the figure this scene draws: its points that are not hidden and its round bodies. */
export function sceneSnapSteps(scene: Scene, resolved: ResolvedScene = resolveScene(scene)): SnapSteps {
  const figureless = isFigureless(scene.points, scene.bodies.length);
  const points = scene.points.flatMap((point): Vec[] => {
    const position = point.hidden ? undefined : resolved.byId.get(point.id)?.position;
    return position ? [vApprox(position)] : [];
  });
  const solids = resolveBodies(scene, resolved).flatMap((body) =>
    body.geometry && !scene.bodies.find((item) => item.id === body.id)?.hidden
      ? [solidOfBody(body.geometry, radToNumber(body.geometry.radiusSq))]
      : [],
  );
  const cell = gridStep(boxRadius(figureBox(points, solids, figureless)), figureless);
  return { cell, free: snapStep(cell, figureless) };
}
