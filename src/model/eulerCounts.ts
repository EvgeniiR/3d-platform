/**
 * The counts of a convex polyhedron and Euler's relation V − E + F = 2.
 *
 * Read from the faces of the hull — each a true face, coplanar triangles already merged
 * (`computeFigure`) — so a count never depends on how a face was triangulated. A vertex is a
 * position, an edge a pair of consecutive corners of a face; in a closed convex polyhedron every
 * edge belongs to two faces and V − E + F is 2.
 */

import { radToPlain } from '../math/format';
import type { V3 } from '../math/vec3';

export interface EulerCounts {
  vertices: number;
  edges: number;
  faces: number;
  /** V − E + F; 2 for every closed convex polyhedron. */
  characteristic: number;
}

const key = (p: V3): string => `${radToPlain(p.x)}|${radToPlain(p.y)}|${radToPlain(p.z)}`;

/** `null` when there is no face to count. */
export function eulerCounts(faces: readonly (readonly V3[])[]): EulerCounts | null {
  const usable = faces.filter((face) => face.length >= 3);
  if (usable.length === 0) return null;
  const vertices = new Set<string>();
  const edges = new Set<string>();
  for (const face of usable) {
    const keys = face.map(key);
    for (const [index, corner] of keys.entries()) {
      vertices.add(corner);
      const next = keys[(index + 1) % keys.length];
      edges.add(corner < next ? `${corner}~${next}` : `${next}~${corner}`);
    }
  }
  return {
    vertices: vertices.size,
    edges: edges.size,
    faces: usable.length,
    characteristic: vertices.size - edges.size + usable.length,
  };
}
