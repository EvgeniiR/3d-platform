/**
 * The faces of a solve input in the order the figure itself lists them.
 *
 * A section is walked from the first crossing of the first face, so the order of `input.faces`
 * decided where the polygon began, how it was oriented, how its corners were numbered and where its
 * area was fanned from: the same task came out in 25 or in 28 steps by the order the caller happened
 * to hand the faces in. The figure's order is the convex hull of its vertices in scene order
 * (`computeFigure`), so it is rebuilt here from the scene and the faces are put into it. Every input
 * the application builds is already in that order and is returned as the same object, which keeps the
 * solve memo (`solveMemo.ts`) and every printed text as they were.
 *
 * An input without a scene, or whose faces are not the hull of its vertices (a hand-built figure in
 * a test), has no order to restore and is returned as it is.
 */

import { convexHullFaces } from '../geometry/hull';
import { type V3, vEq } from '../math/vec3';
import type { SolveInput } from './types';

const sameFace = (a: readonly V3[], b: readonly V3[]): boolean => a.length === b.length && a.every((at, index) => vEq(at, b[index]));
const sameCorners = (a: readonly V3[], b: readonly V3[]): boolean =>
  a.length === b.length && a.every((at) => b.some((other) => vEq(at, other)));

function hullFaces(input: SolveInput): V3[][] | null {
  const faces = input.faces;
  if (!faces || faces.length === 0 || !input.scene || !input.allPoints) return null;
  const vertexIds = new Set(input.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id));
  const vertices = input.allPoints.filter((point) => vertexIds.has(point.id));
  const hull = convexHullFaces(vertices.map((point) => ({ id: point.id, position: point.position })));
  if (hull.warning || hull.faces.length !== faces.length) return null;
  const position = new Map(vertices.map((point) => [point.id, point.position]));
  const ordered = hull.faces.map((ids) => ids.map((id) => position.get(id)!));
  // Only a reordering of these very faces: a figure the hull reads differently is not this input's.
  return ordered.every((face) => faces.some((other) => sameCorners(face, other))) ? ordered : null;
}

/** The input's faces by the order of the figure, kept for the faces array they were computed from. */
const cache = new WeakMap<V3[][], { scene: object | undefined; faces: V3[][] }>();

function canonicalOrder(input: SolveInput): V3[][] {
  const faces = input.faces!;
  const kept = cache.get(faces);
  if (kept && kept.scene === input.scene) return kept.faces;
  const ordered = hullFaces(input);
  const result =
    ordered && !(ordered.length === faces.length && ordered.every((face, index) => sameFace(face, faces[index]))) ? ordered : faces;
  cache.set(faces, { scene: input.scene, faces: result });
  return result;
}

/** The input with its faces in the order of the figure; the same object when they already are. */
export function canonicalFaces(input: SolveInput): SolveInput {
  if (!input.faces || input.faces.length === 0) return input;
  const faces = canonicalOrder(input);
  return faces === input.faces ? input : { ...input, faces };
}
