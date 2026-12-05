/** The three native faces at a box corner, and the cyclic order of their six cut edges. */
import { vAdd, vSub, type V3 } from '../../math/vec3';
import { figureFaces } from './sectionTruth';
import type { Claim, FigureSource, LineRef, PlaneRecord, Square, TrihedralCorner, TrihedralCut, Triple } from './types';

export function parallelTriangleReference(
  record: PlaneRecord | undefined,
): { point: string; triangle: Triple; directions: readonly LineRef[] } | null {
  if (!record || !('definition' in record)) return null;
  const definition = record.definition;
  if (definition.form === 'parallel-plane') {
    const [a, b, c] = definition.reference;
    return {
      point: definition.point,
      triangle: definition.reference,
      directions: [
        [a, b],
        [b, c],
        [c, a],
      ],
    };
  }
  if (definition.form !== 'parallel-lines') return null;
  const ends = [...new Set(definition.lines.flat())];
  if (ends.length !== 3 || definition.lines.some(([first, second]) => first === second)) return null;
  return { point: definition.point, triangle: [ends[0], ends[1], ends[2]], directions: definition.lines };
}

export function trihedralCorner(figure: FigureSource | null | undefined, reference: Triple): TrihedralCorner | null {
  if (!figure || !(figure.kind === 'box' || (figure.kind === 'regular-prism' && figure.bottom.length === 4))) return null;
  const native = figureFaces(figure);
  const faces = reference.map((a, at) =>
    native.find((face) => face.includes(a) && face[(face.indexOf(a) + 2) % 4] === reference[(at + 1) % 3]),
  );
  const apex = faces[0]?.find((p) => !reference.includes(p) && faces.every((face) => face?.includes(p)));
  if (!apex) return null;
  const other = (at: number) => faces[at]!.find((p) => p !== apex && !reference.includes(p));
  const u = other(0),
    v = other(1),
    w = other(2);
  return u && v && w ? { apex, reference, opposite: [u, v, w] } : null;
}

export const trihedralFaces = ({ apex, reference, opposite }: TrihedralCorner): Square[] =>
  reference.map((a, at) => [apex, a, opposite[at], reference[(at + 1) % 3]]);

/** Each pair of squares shares the edge from the common corner to their shared triangle vertex. */
export function squareDiagonalTriangle(triangle: Triple, facts: readonly Claim[]): readonly Claim[] | undefined {
  const squares = facts.filter((claim) => claim.kind === 'square');
  if (squares.length < 3) return;
  const byDiagonal = triangle.map((a, i) =>
    squares.filter(({ cycle }) => {
      const at = cycle.indexOf(a);
      return at >= 0 && cycle[(at + 2) % 4] === triangle[(i + 1) % 3];
    }),
  );
  for (const first of byDiagonal[0]) {
    for (const corner of first.cycle.filter((point) => !triangle.includes(point))) {
      const second = byDiagonal[1].find(({ cycle }) => cycle.includes(corner));
      const third = byDiagonal[2].find(({ cycle }) => cycle.includes(corner));
      if (second && third) return [first, second, third];
    }
  }
}

export function trihedralCutEdges({ reference, opposite }: TrihedralCorner): LineRef[] {
  return opposite.flatMap((end, at): LineRef[] => [
    [reference[at], end],
    [reference[(at + 1) % 3], end],
  ]);
}

/** Each clipped corner uses the two consecutive outline vertices on the face across its ray. */
export function trihedralClipBases(cut: TrihedralCut): LineRef[] {
  return cut.reference.map((_, at) => [cut.cycle[(2 * at + 5) % 6], cut.cycle[2 * at]]);
}

/** Extend each ray past its reference vertex by the parallel, equal portion of the opposite edge.
 * Drawing and quality accounting use exactly the same three exterior vertices. */
export function extendedCutTriangle(cut: TrihedralCut, point: (id: string) => V3): V3[] {
  return cut.reference.map((vertex, at) => {
    const other = cut.reference[(at + 1) % 3];
    const extension = vSub(point(cut.cycle[2 * at + 1]), point(other));
    return vAdd(point(vertex), extension);
  });
}
