/**
 * An authored crossing of two lines is a theorem-backed point only when its structure says so: the diagonals of a native
 * quadrilateral face, or two medians of a native triangle. The classification reads definitions, never coordinates.
 */
import { radEq, radDiv, radFromInt, RAD_ONE } from '../../math/rad';
import type { FigureSource, PointId, ProofSnapshot, Square, Triple } from '../claim/types';
import { figureCapabilities } from './figureCapabilities';
import { figureFaces, figureVertices } from '../claim/sectionTruth';
import { sameLine } from './pilotIncidence';

const HALF = radDiv(RAD_ONE, radFromInt(2))!;

export type CrossingShape =
  | {
      readonly kind: 'diagonals';
      readonly cycle: Square;
      readonly first: readonly [PointId, PointId];
      readonly second: readonly [PointId, PointId];
    }
  | {
      readonly kind: 'medians';
      /** The vertex of the first median, then the vertex of the second, then the common side's far end. */
      readonly triangle: Triple;
      /** The midpoint of the side opposite the first vertex, then of the side opposite the second. */
      readonly midpoints: readonly [PointId, PointId];
    };

export interface CrossingLines {
  readonly a: PointId;
  readonly b: PointId;
  readonly c: PointId;
  readonly d: PointId;
}

/** `half`: the two ends of the segment of which the point is the midpoint, when it is authored as one. */
export function classifyCrossing(
  figure: FigureSource,
  { a, b, c, d }: CrossingLines,
  half: (point: PointId) => readonly [PointId, PointId] | null,
): CrossingShape | null {
  const native = new Set(figureVertices(figure)),
    faces = figureFaces(figure);
  if (new Set([a, b, c, d]).size === 4 && [a, b, c, d].every((id) => native.has(id))) {
    // Only figures whose faces carry a parallelogram theorem as a source: a box and the regular prism and pyramid.
    if (!['box', 'regular-prism', 'regular-pyramid'].includes(figure.kind)) return null;
    for (const face of faces) {
      if (face.length !== 4 || ![a, b, c, d].every((id) => face.includes(id))) continue;
      // A regular prism's rectangle theorem covers its lateral faces; the bases are regular polygons.
      if (figure.kind === 'regular-prism' && !(face.some((id) => figure.top.includes(id)) && face.some((id) => figure.bottom.includes(id))))
        continue;
      const at = face.indexOf(a);
      if (face[(at + 2) % 4] !== b) continue;
      const [, u, , v] = [0, 1, 2, 3].map((step) => face[(at + step) % 4]);
      if (sameLine([c, d], [u, v])) return { kind: 'diagonals', cycle: [a, c, b, d], first: [a, b], second: [c, d] };
    }
    return null;
  }
  // Two medians: each line joins a native vertex to the midpoint of the side opposite it.
  const median = (x: PointId, y: PointId): { vertex: PointId; midpoint: PointId; side: readonly [PointId, PointId] } | null => {
    for (const [vertex, midpoint] of [
      [x, y],
      [y, x],
    ]) {
      const side = native.has(vertex) && !native.has(midpoint) ? half(midpoint) : null;
      if (side && side[0] !== side[1] && side.every((id) => native.has(id) && id !== vertex)) return { vertex, midpoint, side };
    }
    return null;
  };
  const first = median(a, b),
    second = median(c, d);
  if (!first || !second || first.vertex === second.vertex || first.midpoint === second.midpoint) return null;
  // The first median's side holds the second vertex, and the second's side holds the first vertex: one triangle.
  if (!first.side.includes(second.vertex) || !second.side.includes(first.vertex)) return null;
  const far = first.side.find((id) => id !== second.vertex)!;
  if (!second.side.includes(far) || far === first.vertex) return null;
  const triangle: Triple = [first.vertex, second.vertex, far];
  if (!faces.some((face) => triangle.every((id) => face.includes(id)))) return null;
  return { kind: 'medians', triangle, midpoints: [first.midpoint, second.midpoint] };
}

/** The structure of an authored crossing in an admitted snapshot, read from its definitions. */
export function snapshotCrossing(base: ProofSnapshot, point: string): CrossingShape | null {
  const figure = figureCapabilities(base.figure),
    d = base.points[point]?.definition;
  if (!figure || d?.kind !== 'authored-intersection' || d.definition.kind !== 'cross-lines' || !d.definition.b) return null;
  const half = (id: string): readonly [string, string] | null => {
    const e = base.points[id]?.definition;
    if (e?.kind === 'midpoint') return [e.a, e.b];
    return e?.kind === 'division' && radEq(e.t, HALF) ? [e.a, e.b] : null;
  };
  return classifyCrossing(figure, { a: d.definition.a, b: d.definition.b, c: d.definition.c, d: d.definition.d }, half);
}
