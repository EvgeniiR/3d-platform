/**
 * The window a plane in space is drawn as: the school parallelogram.
 *
 * A plane has no edge, so the square is a drawing convention (D-003, D-103): a screen number
 * derived from the points of the scene, never stored and never measured. One side is horizontal
 * where the plane allows it, so a slanted plane still reads the way a textbook draws it.
 */

import { dot, sub, type Vec } from './vec';

const MARGIN = 1.25;
/**
 * The half-side no window is narrower than while the scene reaches a unit or more; a scene smaller than that
 * (a figure of a tenth) gets a window of the same proportion, so the plane does not dwarf it.
 */
const LEAST_HALF_SIDE = 3;
/** Scenes that reach less than this have no room at all: the window is then the least side. */
const NO_REACH = 1e-9;

function unit(v: Vec): Vec {
  const length = Math.sqrt(dot(v, v));
  return [v[0] / length, v[1] / length, v[2] / length];
}

const crossOf = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Is `at` on the plane, as far as a screen number can tell. */
export function liesOnPlane(at: Vec, point: Vec, normal: Vec): boolean {
  const n = unit(normal);
  return Math.abs(dot(sub(at, point), n)) < 1e-9;
}

/**
 * The four corners of the window through `point` with this normal: a square around the scene.
 *
 * Its centre is the centre of `scene` carried onto the plane and its half-side comes from the same
 * points, so every plane of one scene is drawn at one size, whichever points stand on it, and
 * reaches past all of them.
 */
export function planeWindow(point: Vec, normal: Vec, scene: readonly Vec[]): Vec[] {
  const n = unit(normal);
  const level = crossOf(n, [0, 0, 1]);
  const u = dot(level, level) < 1e-12 ? ([1, 0, 0] as Vec) : unit(level);
  const raised = unit(crossOf(n, u));
  const v: Vec = raised[2] < 0 ? [-raised[0], -raised[1], -raised[2]] : raised;
  const spots = [point, ...scene];
  const middle = (axis: 0 | 1 | 2): number => {
    const values = spots.map((at) => at[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  const centre: Vec = [middle(0), middle(1), middle(2)];
  const reach = Math.max(...spots.map((at) => Math.sqrt(dot(sub(at, centre), sub(at, centre)))));
  const least = reach < NO_REACH ? LEAST_HALF_SIDE : Math.min(LEAST_HALF_SIDE, LEAST_HALF_SIDE * reach);
  const half = Math.max(least, reach * MARGIN);
  const from = sub(centre, point);
  const [s, t] = [dot(from, u), dot(from, v)];
  const at = (a: number, b: number): Vec => [
    point[0] + a * u[0] + b * v[0],
    point[1] + a * u[1] + b * v[1],
    point[2] + a * u[2] + b * v[2],
  ];
  return [at(s - half, t - half), at(s + half, t - half), at(s + half, t + half), at(s - half, t + half)];
}
