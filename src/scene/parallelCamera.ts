/**
 * The parallel camera of the 3D scene, derived from the orbit rig.
 *
 * `OrbitControls` keeps driving one `PerspectiveCamera` (the rig). In parallel projection an
 * `OrthographicCamera` is aimed the way the rig looks each time the scene is drawn or picked
 * with, so fitting, flights, resize and the orbit's own dolly and pan keep working on the
 * rig's distance and angle unchanged. The rules here are arithmetic over the camera objects:
 * three.js, but no WebGL context, so a test can sweep them over a grid of views.
 */

import { Vector3, type OrthographicCamera, type PerspectiveCamera } from 'three';
import type { Eye } from '../geometry/vec';
import { parallelHalfHeight } from './frame';
import type { Projection } from './view';

export interface ParallelDepth {
  back: number;
  near: number;
  far: number;
}

/**
 * How far behind the orbit centre the parallel camera stands, and its near and far planes.
 *
 * `reach` is the radius around the orbit centre that holds everything drawn (at least 1).
 * Orthographic depth is linear, so the wide range costs no precision, and a rig dollied into
 * the figure never clips the parallel drawing.
 */
export function parallelDepth(distance: number, reach: number): ParallelDepth {
  const back = distance + 10 * reach;
  return { back, near: reach / 100, far: back + 10 * reach };
}

const forward = new Vector3();

/**
 * Aim `parallel` the way `rig` looks: the same orientation and view offset, and the frame
 * the rig has at the orbit centre (`halfHeight = distance·tan(fov/2)`), standing behind the
 * centre along the view. The zoom stays 1 — the rig's distance is the only scale.
 *
 * Reads `rig.position` and `rig.quaternion`, not `matrixWorld`, which may be a frame old.
 */
export function syncParallelCamera(
  rig: PerspectiveCamera,
  target: Vector3,
  reach: number,
  parallel: OrthographicCamera,
): void {
  const distance = rig.position.distanceTo(target);
  const halfHeight = parallelHalfHeight(distance, rig.fov);
  const halfWidth = halfHeight * rig.aspect;
  const { back, near, far } = parallelDepth(distance, reach);
  forward.set(0, 0, -1).applyQuaternion(rig.quaternion);
  parallel.quaternion.copy(rig.quaternion);
  parallel.position.copy(target).addScaledVector(forward, -back);
  parallel.left = -halfWidth;
  parallel.right = halfWidth;
  parallel.top = halfHeight;
  parallel.bottom = -halfHeight;
  parallel.zoom = 1;
  parallel.near = near;
  parallel.far = far;
  if (rig.view?.enabled) {
    const { fullWidth, fullHeight, offsetX, offsetY, width, height } = rig.view;
    parallel.setViewOffset(fullWidth, fullHeight, offsetX, offsetY, width, height);
  } else {
    parallel.clearViewOffset();
  }
  parallel.updateProjectionMatrix();
  parallel.updateMatrixWorld(true);
}

/** The eye the shared visibility rule is asked with (D-005). */
export function eyeOf(projection: Projection, rig: PerspectiveCamera): Eye {
  if (projection === 'perspective') {
    return { kind: 'point', at: [rig.position.x, rig.position.y, rig.position.z] };
  }
  const direction = forward.set(0, 0, -1).applyQuaternion(rig.quaternion);
  return { kind: 'parallel', direction: [direction.x, direction.y, direction.z] };
}

/**
 * Whether the visibility worked out for `before` still holds for `now`, so dashing need not
 * be recomputed. A change of projection always counts. A point eye counts as moved past
 * `pointTolerance` world units — less is invisible in the split of a line. A parallel eye
 * depends on its direction alone: a pan or a dolly leaves every hidden line where it was,
 * and a turn by more than a millionth of a radian counts.
 */
export function sameEye(before: Eye | null, now: Eye, pointTolerance: number): boolean {
  if (!before || before.kind !== now.kind) return false;
  if (before.kind === 'point' && now.kind === 'point') {
    const [x, y, z] = before.at;
    const [u, v, w] = now.at;
    return (x - u) ** 2 + (y - v) ** 2 + (z - w) ** 2 < pointTolerance ** 2;
  }
  if (before.kind === 'parallel' && now.kind === 'parallel') {
    const [x, y, z] = before.direction;
    const [u, v, w] = now.direction;
    return x * u + y * v + z * w >= 1 - 1e-12;
  }
  return false;
}
