/**
 * The rectangular box on the coordinate frame, checked from the outside: a lesson scene with the
 * typed points, the corners the box has by arithmetic alone, and the invariants every press
 * must leave however the coordinates fall (zero, negative, equal, irrational).
 */

import { parseExact } from '../math/parse';
import type { Rad } from '../math/rad';
import { vEq, type V3 } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import type { Scene } from '../model/types';
import { run } from '../test/storeHarness';
import { planCoordinateBox, type CoordinateBoxRequest } from './coordinateConstructions';
import { computeFigure } from '../model/figure';
import { createInitialState, type Action, type AppState } from './store';

export type Triple = readonly [string, string, string];

/** The coordinate lesson with the named points typed in, in order. */
export function lesson(points: readonly (readonly [string, Triple])[], ...more: Action[]): AppState {
  return run(
    createInitialState(),
    { type: 'set-template', id: 'coordinate-system' },
    ...points.map(([name, [x, y, z]]): Action => ({ type: 'add-derived-point', def: { kind: 'coords', x, y, z }, name })),
    ...more,
  );
}

export const idOf = (state: AppState, name: string): string => {
  const point = state.scene.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`no point ${name}`);
  return point.id;
};

const exact = (text: string): Rad => parseExact(text);
const at = (triple: Triple): V3 => ({ x: exact(triple[0]), y: exact(triple[1]), z: exact(triple[2]) });
const zero = exact('0');

/** The eight corners of the box, indexed by the bits (x, y, z): a set bit takes the second corner's coordinate. */
export function boxCorners(first: V3 | null, second: V3): V3[] {
  const from = first ?? { x: zero, y: zero, z: zero };
  return [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
    x: (index & 1 ? second : from).x,
    y: (index & 2 ? second : from).y,
    z: (index & 4 ? second : from).z,
  }));
}

/** The corners of the box of M and the origin, or of the diagonal A, B, by arithmetic alone. */
export function expectedCorners(request: { kind: 'point'; at: Triple } | { kind: 'pair'; a: Triple; b: Triple }): V3[] {
  return request.kind === 'point' ? boxCorners(null, at(request.at)) : boxCorners(at(request.a), at(request.b));
}

const positionsOf = (scene: Scene): { id: string; at: V3 | null }[] => {
  const resolved = resolveScene(scene);
  return scene.points.map((point) => ({ id: point.id, at: resolved.byId.get(point.id)?.position ?? null }));
};

/** The edges of a box of corners, as pairs of different positions, each once. */
export function boxEdgePairs(corners: readonly V3[]): [V3, V3][] {
  const pairs: [V3, V3][] = [];
  for (let from = 0; from < 8; from += 1)
    for (const bit of [1, 2, 4]) {
      if (from & bit) continue;
      const a = corners[from];
      const b = corners[from | bit];
      if (vEq(a, b)) continue;
      if (pairs.some(([c, d]) => (vEq(c, a) && vEq(d, b)) || (vEq(c, b) && vEq(d, a)))) continue;
      pairs.push([a, b]);
    }
  return pairs;
}

/**
 * Everything a finished press must leave, as sentences naming what is wrong (empty: all hold):
 * every corner is occupied by exactly one point, no two points share a position, no segment has
 * coincident ends, every edge of the box with distinct ends is drawn and every segment the press
 * made is dashed, the press is one undo step, and a second press has nothing left to build.
 */
export function boxViolations(before: AppState, after: AppState, corners: readonly V3[], request: CoordinateBoxRequest): string[] {
  const found: string[] = [];
  const points = positionsOf(after.scene);
  const where = (position: V3) => points.filter((point) => point.at && vEq(point.at, position));
  corners.forEach((corner, index) => {
    if (where(corner).length !== 1) found.push(`corner ${index} is occupied by ${where(corner).length} points`);
  });
  for (const [index, point] of points.entries())
    for (const other of points.slice(index + 1)) {
      if (point.at && other.at && vEq(point.at, other.at)) found.push(`points ${point.id} and ${other.id} share a position`);
    }
  const positionOfId = (id: string) => points.find((point) => point.id === id)?.at ?? null;
  for (const segment of after.scene.segments) {
    const a = positionOfId(segment.a);
    const b = positionOfId(segment.b);
    if (segment.a === segment.b || (a && b && vEq(a, b))) found.push(`segment ${segment.id} has coincident ends`);
  }
  const drawnBetween = (p: V3, q: V3) =>
    after.scene.segments.find((segment) => {
      const a = positionOfId(segment.a);
      const b = positionOfId(segment.b);
      return a && b && ((vEq(a, p) && vEq(b, q)) || (vEq(a, q) && vEq(b, p)));
    });
  for (const [p, q] of boxEdgePairs(corners)) {
    const segment = drawnBetween(p, q);
    if (!segment) found.push('a box edge is not drawn');
    else if (segment.dashed !== true) found.push(`box edge ${segment.id} is not dashed`);
  }
  const known = new Set(before.scene.segments.map((segment) => segment.id));
  for (const segment of after.scene.segments)
    if (!known.has(segment.id) && segment.dashed !== true) found.push(`new segment ${segment.id} is not dashed`);
  if (run(after, { type: 'undo' }).scene !== before.scene) found.push('Undo does not restore the scene');
  const again = planCoordinateBox(
    after.scene,
    resolveScene(after.scene),
    computeFigure(after.scene, resolveScene(after.scene)).faces,
    request,
  );
  if (!again.ok || !again.done) found.push('a second press is not done');
  return found;
}

/**
 * What the decomposition of OM must leave: the path O → (x; 0; 0) → (x; y; 0) → M as vectors in
 * the direction of travel, legs of no length left out, and OM itself; nothing else is a vector,
 * no vector is dashed or has coincident ends, Undo is one step, and a second press has nothing to do.
 */
export function radiusViolations(before: AppState, after: AppState, m: Triple): string[] {
  const found: string[] = [];
  const target = at(m);
  const origin = at(['0', '0', '0']);
  const corner = [origin, { x: target.x, y: zero, z: zero }, { x: target.x, y: target.y, z: zero }, target];
  const legs: [V3, V3][] = [];
  for (const [from, to] of [
    ...corner.slice(0, -1).map((position, index): [V3, V3] => [position, corner[index + 1]]),
    [origin, target] as [V3, V3],
  ]) {
    if (!vEq(from, to) && !legs.some(([a, b]) => vEq(a, from) && vEq(b, to))) legs.push([from, to]);
  }
  const points = positionsOf(after.scene);
  const positionOfId = (id: string) => points.find((point) => point.id === id)?.at ?? null;
  const vectors = after.scene.segments.filter((segment) => segment.arrow);
  for (const [from, to] of legs) {
    const found1 = vectors.some((segment) => {
      const a = positionOfId(segment.a);
      const b = positionOfId(segment.b);
      return a && b && vEq(a, from) && vEq(b, to);
    });
    if (!found1) found.push('a leg of the decomposition is not a vector in the direction of travel');
  }
  if (vectors.length !== legs.length) found.push(`${vectors.length} vectors for ${legs.length} legs`);
  for (const segment of vectors) {
    const a = positionOfId(segment.a);
    const b = positionOfId(segment.b);
    if (segment.a === segment.b || (a && b && vEq(a, b))) found.push(`vector ${segment.id} has no length`);
    if (segment.dashed) found.push(`vector ${segment.id} is dashed`);
  }
  for (const [index, point] of points.entries())
    for (const other of points.slice(index + 1))
      if (point.at && other.at && vEq(point.at, other.at)) found.push('two points share a position');
  if (run(after, { type: 'undo' }).scene !== before.scene) found.push('Undo does not restore the scene');
  const again = run(after, { type: 'decompose-radius-vector', point: after.scene.points.find((point) => point.name === 'M')!.id });
  if (again.scene !== after.scene) found.push('a second press changes the scene');
  return found;
}
