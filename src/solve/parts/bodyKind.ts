/** The class of a selected body that a certificate can prove: a right prism, a pyramid (a tetrahedron is the triangular one), or a regular tetrahedron. */
import { classifyPolyhedron } from '../../geometry/polyhedronKind';
import { selectedHullFaces } from '../rules/selectedShapeInventory';
import { resolvePoint } from '../claim/truth';
import type { ProofSnapshot } from '../claim/types';
import type { PartBodyKind } from './types';

/**
 * The exact classifier names the strongest class of the hull. A certificate proves only a right prism or a pyramid, so any
 * stronger class (a regular prism, a parallelepiped, a regular pyramid, an octahedron) is not named here: stating the weaker
 * class would silently drop what is true of the body.
 */
export function decidedBodyKind(snapshot: ProofSnapshot, vertices: readonly string[]): PartBodyKind | null {
  const at = (id: string) => resolvePoint(snapshot, id);
  const faces = selectedHullFaces(vertices, at);
  if (!faces) return null;
  const kind = classifyPolyhedron(
    vertices.map((id) => at(id)!),
    faces.map((face) => face.map((id) => vertices.indexOf(id))),
  );
  if (kind.code === 'regular-tetrahedron') return { family: 'regular-tetrahedron', n: 4 };
  if (kind.code === 'right-prism') return { family: 'prism', n: kind.n };
  if (kind.code === 'pyramid') return { family: 'pyramid', n: kind.n };
  if (kind.code === 'tetrahedron') return { family: 'pyramid', n: 3 };
  return null;
}
