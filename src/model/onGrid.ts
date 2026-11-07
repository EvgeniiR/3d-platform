/**
 * Where a press on the drawn grid puts a point: the plane Oxy (z = 0) at the coordinates of the
 * press, on whole units (the grid is drawn in whole cells and a lesson's coordinates are whole
 * numbers). The Point and segment tools and their preview ask this one function, so the ghost
 * and the point cannot differ.
 */

import { LESSON_STEP, snappedCoordinate } from './drag';
import { decimalString } from './onFace';
import type { PointDef } from './types';

/**
 * The point a press at `at` on the plane Oxy gives. With snapping on, x and y are whole; without,
 * the press's own decimals. A press whose snapped point lies on an axis gives a point of that
 * axis (`on-line`), which drags along it, not a free point; the height is 0.
 */
export function gridClickToDef(at: readonly [number, number, number], snap: { snap: boolean; step?: number }): PointDef {
  const write = (value: number): string => (snap.snap ? snappedCoordinate(value, snap.step ?? LESSON_STEP) : decimalString(value));
  const x = write(at[0]);
  const y = write(at[1]);
  if (x === '0' && y !== '0') return { kind: 'on-line', axis: 'y', t: y };
  if (y === '0' && x !== '0') return { kind: 'on-line', axis: 'x', t: x };
  return { kind: 'coords', x, y, z: '0' };
}
