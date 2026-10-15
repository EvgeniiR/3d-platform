/**
 * The name a face or a plane is written with, taken from where the task itself names it.
 *
 * A textbook statement says “faces ADD₁A₁ and BCC₁B₁”, and a solution that then calls the same
 * face «AA₁D₁D» makes the reader translate. So the order of the letters comes from the task
 * wherever the task gives one, in this order of precedence (the order of `SolveInput.planeNames`):
 * a `{face:…}` token of the statement, a plane field, a point defined on a face. A face that
 * nothing names keeps the platform's own traversal (`faceRefsForDisplay`) — and so does a face
 * named only in the textbook's *solution*, which is no source of the task (owner, Q6).
 *
 * A source applies only if its letters go round the polygon — any rotation or reflection of
 * the polygon's own cycle. Otherwise it names a different broken line, not this face, and the
 * caller keeps today's name.
 */
import { vEq, type V3 } from '../math/vec3';
import { nameLabel, type PolygonLabel } from './helpers';
import type { Pt } from './types';

/** The sources of names, each the points of one face or plane in the order the task writes them. */
export type PlaneNaming = readonly (readonly Pt[])[];

/** `a` goes round the polygon `cycle`: the same corners, in a rotation or a reflection of it. */
function goesRound(cycle: readonly V3[], a: readonly V3[]): boolean {
  const n = cycle.length;
  if (a.length !== n) return false;
  const start = cycle.findIndex((corner) => vEq(corner, a[0]));
  if (start < 0) return false;
  for (const step of [1, n - 1]) {
    if (a.every((corner, i) => vEq(corner, cycle[(start + i * step) % n]))) return true;
  }
  return false;
}

/** The points of the first source that names this polygon, in the order it writes them. */
export function namedPlane(vertices: readonly V3[], naming: PlaneNaming | undefined): Pt[] | null {
  for (const source of naming ?? []) {
    if (
      goesRound(
        vertices,
        source.map((point) => point.position),
      )
    )
      return [...source];
  }
  return null;
}

/**
 * The label of a face or plane by the task's own naming, or `null` when nothing names it
 * (or only in another cyclic order) and the caller keeps today's name.
 */
export function planeLabel(vertices: readonly V3[], input: { planeNames?: PlaneNaming }): PolygonLabel | null {
  const points = namedPlane(vertices, input.planeNames);
  if (!points) return null;
  const labels = points.map((point) => nameLabel(point.name));
  return { tex: labels.map((label) => label.tex).join(''), display: labels.map((label) => label.display).join('') };
}

/**
 * A section polygon walked in the order its plane is named, when the task names the plane by
 * exactly the polygon's corners (a triangle section of the plane field «BDA₁» is written «BDA₁»
 * in every step, formula and cue). Any other section keeps the traversal the cut produced.
 * The one rule serves every method, so they still name a section alike.
 */
export function sectionInNamedOrder(polygon: readonly V3[], naming: PlaneNaming | undefined): V3[] {
  const named = namedPlane(polygon, naming);
  return named ? named.map((point) => point.position) : [...polygon];
}
