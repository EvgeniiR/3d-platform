import { tr } from '../i18n/messages';
import { radEq, radIsZero } from '../math/rad';
import { type V3, vAdd, vDot, vEq, vLenSq, vSub } from '../math/vec3';
import { classifyPolygon } from './polygonKind';

/**
 * The school name of a convex polyhedron, decided exactly: equal lengths by `radEq` of
 * squared lengths, translations by exact vector equality, right angles by a zero dot
 * product. No tolerance ever decides a name. The most specific name wins.
 */
export type PolyhedronKindCode =
  | 'regular-tetrahedron'
  | 'regular-triangular-pyramid'
  | 'tetrahedron'
  | 'regular-pyramid'
  | 'pyramid'
  | 'cube'
  | 'regular-prism'
  | 'rectangular-parallelepiped'
  | 'right-parallelepiped'
  | 'parallelepiped'
  | 'right-prism'
  | 'prism'
  | 'regular-octahedron'
  | 'octahedron'
  | 'polyhedron';

export interface PolyhedronKind {
  code: PolyhedronKindCode;
  vertices: number;
  faces: number;
  /** Base corners of a pyramid or prism; 0 for every other kind. */
  n: number;
  /** Vertex indices (into the input order): the base ring, the top ring (a prism, in the base order) or the apex (a pyramid). */
  base: number[];
  top: number[];
  apex: number | null;
}

/** Evaluated at the call, so that the label follows the interface language. */
function adjective(n: number): string {
  switch (n) {
    case 3:
      return tr('треугольная');
    case 4:
      return tr('четырёхугольная');
    case 5:
      return tr('пятиугольная');
    case 6:
      return tr('шестиугольная');
    case 7:
      return tr('семиугольная');
    case 8:
      return tr('восьмиугольная');
    default:
      return tr('{{0}}-угольная', [n]);
  }
}

/** Nominative Russian name of the kind, e.g. «правильная четырёхугольная пирамида». */
export function polyhedronKindLabel(kind: PolyhedronKind): string {
  switch (kind.code) {
    case 'regular-tetrahedron':
      return tr('правильный тетраэдр');
    case 'regular-triangular-pyramid':
      return tr('правильная треугольная пирамида');
    case 'tetrahedron':
      return tr('тетраэдр');
    case 'regular-pyramid':
      return tr('правильная {{0}} пирамида', [adjective(kind.n)]);
    case 'pyramid':
      return tr('{{0}} пирамида', [adjective(kind.n)]);
    case 'cube':
      return tr('куб');
    case 'regular-prism':
      return tr('правильная {{0}} призма', [adjective(kind.n)]);
    case 'rectangular-parallelepiped':
      return tr('прямоугольный параллелепипед');
    case 'right-parallelepiped':
      return tr('прямой параллелепипед');
    case 'parallelepiped':
      return tr('параллелепипед');
    case 'right-prism':
      return tr('прямая {{0}} призма', [adjective(kind.n)]);
    case 'prism':
      return tr('{{0}} призма', [adjective(kind.n)]);
    case 'regular-octahedron':
      return tr('правильный октаэдр');
    case 'octahedron':
      return tr('октаэдр');
    case 'polyhedron':
      return tr('многогранник с {{0}} вершинами и {{1}} гранями', [kind.vertices, kind.faces]);
  }
}

/** Prism kinds from the most to the least specific; the best reading over all base pairs wins. */
const PRISM_RANK: PolyhedronKindCode[] = [
  'cube',
  'regular-prism',
  'rectangular-parallelepiped',
  'right-parallelepiped',
  'parallelepiped',
  'right-prism',
  'prism',
];

/**
 * A convex polyhedron: its vertices and faces (vertex indices in contour order, as
 * `convexHullFaces` returns them, mapped to indices).
 */
export function classifyPolyhedron(vertices: readonly V3[], faces: readonly number[][]): PolyhedronKind {
  const count = vertices.length;
  const make = (code: PolyhedronKindCode, extra: Partial<Pick<PolyhedronKind, 'n' | 'base' | 'top' | 'apex'>> = {}): PolyhedronKind => ({
    code,
    vertices: count,
    faces: faces.length,
    n: 0,
    base: [],
    top: [],
    apex: null,
    ...extra,
  });
  const lenSq = (a: number, b: number) => vLenSq(vSub(vertices[a], vertices[b]));
  const polygon = (face: readonly number[]): V3[] => face.map((i) => vertices[i]);
  const edges: [number, number][] = [];
  const edgeSeen = new Set<string>();
  for (const face of faces) {
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!edgeSeen.has(key)) {
        edgeSeen.add(key);
        edges.push([a, b]);
      }
    });
  }
  const allEdgesEqual = edges.every(([a, b]) => radEq(lenSq(a, b), lenSq(edges[0][0], edges[0][1])));

  if (count === 4 && faces.length === 4) {
    if (allEdgesEqual) return make('regular-tetrahedron');
    for (const face of faces) {
      const apex = [0, 1, 2, 3].find((i) => !face.includes(i));
      if (apex === undefined || face.length !== 3) continue;
      if (classifyPolygon(polygon(face)).code !== 'equilateral-triangle') continue;
      if (face.every((c) => radEq(lenSq(apex, c), lenSq(apex, face[0])))) {
        return make('regular-triangular-pyramid', { n: 3, base: [...face], apex });
      }
    }
    return make('tetrahedron');
  }

  // A pyramid: one face with n >= 4 corners and one vertex outside it.
  if (count >= 5 && faces.length === count) {
    const face = faces.find((f) => f.length === count - 1);
    const apex = face ? [...Array(count).keys()].find((i) => !face.includes(i)) : undefined;
    if (face && apex !== undefined) {
      const n = face.length;
      const code = classifyPolygon(polygon(face)).code;
      const regularBase = code === 'square' || code === 'regular-polygon';
      const equalLateral = face.every((c) => radEq(lenSq(apex, c), lenSq(apex, face[0])));
      return make(regularBase && equalLateral ? 'regular-pyramid' : 'pyramid', { n, base: [...face], apex });
    }
  }

  const prism = classifyPrism(vertices, faces, make);
  if (prism) return prism;

  if (count === 6 && faces.length === 8 && faces.every((f) => f.length === 3)) {
    const degree = new Array<number>(count).fill(0);
    for (const [a, b] of edges) {
      degree[a] += 1;
      degree[b] += 1;
    }
    if (degree.every((d) => d === 4)) return make(allEdgesEqual ? 'regular-octahedron' : 'octahedron');
  }
  return make('polyhedron');
}

function classifyPrism(
  vertices: readonly V3[],
  faces: readonly number[][],
  make: (code: PolyhedronKindCode, extra?: Partial<Pick<PolyhedronKind, 'n' | 'base' | 'top' | 'apex'>>) => PolyhedronKind,
): PolyhedronKind | null {
  const count = vertices.length;
  if (count % 2 !== 0 || count < 6 || faces.length !== count / 2 + 2) return null;
  const n = count / 2;
  const isParallelogram = (face: readonly number[]): boolean =>
    face.length === 4 && vEq(vAdd(vertices[face[0]], vertices[face[2]]), vAdd(vertices[face[1]], vertices[face[3]]));
  const codeOf = (face: readonly number[]) => classifyPolygon(face.map((i) => vertices[i])).code;

  let best: PolyhedronKind | null = null;
  let bestRank = PRISM_RANK.length;
  const bases = faces.filter((f) => f.length === n);
  for (const lower of bases) {
    for (const upper of bases) {
      if (lower === upper || lower.some((i) => upper.includes(i))) continue;
      // The top ring: the image of each base corner under one translation. The base
      // corner A is carried to some corner of the other face; try each.
      const found = upper
        .map((target) => {
          const shift = vSub(vertices[target], vertices[lower[0]]);
          const top = lower.map((i) => upper.find((j) => vEq(vertices[j], vAdd(vertices[i], shift))));
          return top.some((j) => j === undefined) ? null : { shift, ring: top as number[] };
        })
        .find((candidate) => candidate !== null);
      if (!found) continue;
      const { shift, ring } = found;
      const sides = faces.filter((f) => f !== lower && f !== upper);
      if (!sides.every(isParallelogram)) continue;

      const baseCode = codeOf(lower);
      const right =
        radIsZero(vDot(shift, vSub(vertices[lower[1]], vertices[lower[0]]))) &&
        radIsZero(vDot(shift, vSub(vertices[lower[2]], vertices[lower[1]])));
      const regularBase = n === 3 ? baseCode === 'equilateral-triangle' : n === 4 ? baseCode === 'square' : baseCode === 'regular-polygon';
      let code: PolyhedronKindCode;
      if (n === 4 && isParallelogram(lower) && faces.every((f) => codeOf(f) === 'square')) code = 'cube';
      else if (right && regularBase) code = 'regular-prism';
      else if (n === 4 && isParallelogram(lower)) {
        const rectangles = faces.every((f) => ['square', 'rectangle'].includes(codeOf(f)));
        if (rectangles) code = 'rectangular-parallelepiped';
        else code = right ? 'right-parallelepiped' : 'parallelepiped';
      } else code = right ? 'right-prism' : 'prism';

      const rank = PRISM_RANK.indexOf(code);
      if (rank < bestRank) {
        bestRank = rank;
        best = make(code, { n, base: [...lower], top: ring });
      }
    }
  }
  return best;
}
