/**
 * Where a press on a plane in space puts a point. The plane fixes one coordinate: the one along which
 * the plane stands most squarely, so the other two are read from the press and snap to whole units.
 */

import { COORDINATE_AXES, type CoordinateAxis } from './coordinateFrame';
import { LESSON_STEP, snappedCoordinate } from './drag';
import { decimalString } from './onFace';
import type { PointPlaneForm } from './planeRef';
import type { PointDef } from './types';

export function planeClickToDef(
  plane: { refs: readonly string[]; form?: PointPlaneForm },
  normal: readonly [number, number, number],
  at: readonly [number, number, number],
  snap: { snap: boolean; step?: number },
): Extract<PointDef, { kind: 'on-plane' }> {
  const steepest = [0, 1, 2].reduce((best, index) => (Math.abs(normal[index]) > Math.abs(normal[best]) ? index : best), 2);
  const solve: CoordinateAxis = COORDINATE_AXES[steepest];
  const write = (value: number): string => (snap.snap ? snappedCoordinate(value, snap.step ?? LESSON_STEP) : decimalString(value));
  const [first, second] = [0, 1, 2].filter((index) => index !== steepest).map((index) => write(at[index]));
  return { kind: 'on-plane', refs: [...plane.refs], ...(plane.form === undefined ? {} : { form: plane.form }), solve, first, second };
}
