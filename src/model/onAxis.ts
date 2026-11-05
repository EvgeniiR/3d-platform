/**
 * Where a press on a coordinate axis puts a point: the coordinate of the press along the axis,
 * as an exact `on-line` definition. The Point and segment tools and their preview ask this one
 * function, so the ghost and the point cannot differ.
 */

import { COORDINATE_AXES, type CoordinateAxis } from './coordinateFrame';
import { coordStep, snapTo } from './drag';
import { decimalString, quarterString } from './onFace';
import type { PointDef } from './types';

/**
 * The point a press at `at` on the axis gives. With snapping on, the coordinate is the nearest
 * grid step (halves like a free point's, whole units in a scene without a figure); without, the press's own decimal.
 */
export function axisClickToDef(
  axis: CoordinateAxis,
  at: readonly [number, number, number],
  snap: { snap: boolean; whole?: boolean },
): PointDef {
  const coordinate = at[COORDINATE_AXES.indexOf(axis)];
  return { kind: 'on-line', axis, t: snap.snap ? quarterString(snapTo(coordinate, coordStep(snap.whole))) : decimalString(coordinate) };
}
