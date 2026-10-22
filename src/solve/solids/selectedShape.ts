/**
 * Recognition of a selected convex body that is a right prism or a pyramid.
 *
 * The exact hull only guides discovery: it names the candidate base, top and apex. The displayed argument
 * never relies on it; the volume and surface rules require their own checked premises (D-091).
 */
import { convexHullFaces } from '../../geometry/hull';
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../../math/vec3';
import type { Cycle } from '../claim/types';

export type SelectedShape =
  | { readonly family: 'prism'; readonly base: Cycle; readonly top: Cycle }
  | { readonly family: 'pyramid'; readonly base: Cycle; readonly apex: string };

/** Polygon faces of the exact hull, or null when some vertex is not a corner or the body is flat. */
export function selectedHullFaces(vertices: readonly string[], position: (id: string) => V3 | null): string[][] | null {
  if (vertices.length < 4 || vertices.length > 40 || new Set(vertices).size !== vertices.length) return null;
  const points = vertices.map((id) => ({ id, position: position(id) }));
  if (points.some((point) => !point.position)) return null;
  const hull = convexHullFaces(points.map((point) => ({ id: point.id, position: point.position! })));
  if (hull.warning || hull.coincident.length || hull.onFace.length || new Set(hull.faces.flat()).size !== vertices.length) return null;
  return hull.faces;
}

/** The base followed by the translate of its vertices along a normal, or null when the faces do not match. */
function translatedTop(base: Cycle, other: Cycle, at: (id: string) => V3): Cycle | null {
  const n = base.length;
  const origin = at(base[0]);
  const edges = [vSub(at(base[1]), origin), vSub(at(base[2]), origin)];
  for (const order of [other, [...other].reverse()])
    for (let shift = 0; shift < n; shift++) {
      const top = Array.from({ length: n }, (_, i) => order[(i + shift) % n]);
      const offset = vSub(at(top[0]), origin);
      if (vIsZero(offset) || !edges.every((edge) => radIsZero(vDot(offset, edge)))) continue;
      if (base.every((id, i) => vEq(vSub(at(top[i]), at(id)), offset))) return top;
    }
  return null;
}

/** Prisms first, then pyramids; every candidate is a distinct way to read the same body. Empty when the body is not a convex polyhedron. */
export function selectedShapes(vertices: readonly string[], position: (id: string) => V3 | null): SelectedShape[] {
  const faces = selectedHullFaces(vertices, position);
  if (!faces) return [];
  const at = (id: string) => position(id)!;
  const shapes: SelectedShape[] = [];
  if (vertices.length % 2 === 0) {
    const n = vertices.length / 2;
    const candidates = faces.filter((face) => face.length === n);
    for (const base of candidates)
      for (const other of candidates) {
        if (base === other || base.some((id) => other.includes(id))) continue;
        const top = translatedTop(base, other, at);
        if (
          top &&
          vertices.every((id) => base.includes(id) || top.includes(id)) &&
          !vIsZero(vCross(vSub(at(base[1]), at(base[0])), vSub(at(base[2]), at(base[0]))))
        )
          shapes.push({ family: 'prism', base, top });
      }
  }
  for (const base of faces) {
    if (base.length !== vertices.length - 1) continue;
    const apex = vertices.find((id) => !base.includes(id));
    if (apex) shapes.push({ family: 'pyramid', base, apex });
  }
  return shapes;
}
