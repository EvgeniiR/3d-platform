import { tr } from '../i18n/messages';
import { plural } from '../i18n/plural';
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

/**
 * The case of a kind's name in a sentence: the nominative names it («правильная пирамида»), the
 * accusative is the object of «вписать в» («в правильную пирамиду»), the genitive follows
 * «около» («около правильной пирамиды»). The English text is the same in all three.
 */
export type GrammaticalCase = 'nominative' | 'accusative' | 'genitive';

/** Evaluated at the call, so that the label follows the interface language. */
function adjective(n: number, grammaticalCase: GrammaticalCase): string {
  // One entry per case and number of sides; a feminine adjective is declined, so each form is its own message.
  const forms: Record<number, [string, string, string]> = {
    3: [tr('треугольная'), tr('треугольную'), tr('треугольной', [], undefined, 'polyhedron.kind')],
    4: [tr('четырёхугольная'), tr('четырёхугольную'), tr('четырёхугольной', [], undefined, 'polyhedron.kind')],
    5: [tr('пятиугольная'), tr('пятиугольную'), tr('пятиугольной', [], undefined, 'polyhedron.kind')],
    6: [tr('шестиугольная'), tr('шестиугольную'), tr('шестиугольной', [], undefined, 'polyhedron.kind')],
    7: [tr('семиугольная'), tr('семиугольную'), tr('семиугольной', [], undefined, 'polyhedron.kind')],
    8: [tr('восьмиугольная'), tr('восьмиугольную'), tr('восьмиугольной', [], undefined, 'polyhedron.kind')],
  };
  const index = grammaticalCase === 'nominative' ? 0 : grammaticalCase === 'accusative' ? 1 : 2;
  return (
    forms[n]?.[index] ??
    [tr('{{0}}-угольная', [n]), tr('{{0}}-угольную', [n]), tr('{{0}}-угольной', [n], undefined, 'polyhedron.kind')][index]
  );
}

/**
 * Russian name of the kind, e.g. «правильная четырёхугольная пирамида» (nominative, the default),
 * «правильную четырёхугольную пирамиду» (accusative), «правильной четырёхугольной пирамиды» (genitive).
 */
export function polyhedronKindLabel<T extends Pick<PolyhedronKind, 'code' | 'n' | 'vertices' | 'faces'>>(
  kind: T,
  grammaticalCase: GrammaticalCase = 'nominative',
): string {
  const nominative = grammaticalCase === 'nominative';
  const accusative = grammaticalCase === 'accusative';
  const genitive = grammaticalCase === 'genitive';
  const n = adjective(kind.n, grammaticalCase);
  // A masculine inanimate noun has the accusative of the nominative.
  const masculine = (nominativeText: string, genitiveText: string): string => (genitive ? genitiveText : nominativeText);
  switch (kind.code) {
    case 'regular-tetrahedron':
      return masculine(tr('правильный тетраэдр'), tr('правильного тетраэдра'));
    case 'regular-triangular-pyramid':
      return nominative
        ? tr('правильная треугольная пирамида')
        : accusative
          ? tr('правильную треугольную пирамиду')
          : tr('правильной треугольной пирамиды');
    case 'tetrahedron':
      return masculine(tr('тетраэдр'), tr('тетраэдра'));
    case 'regular-pyramid': {
      // The English name of the regular quadrilateral pyramid is the square pyramid; a general one stays quadrilateral.
      const base =
        kind.n !== 4
          ? n
          : nominative
            ? tr('четырёхугольная', [], undefined, 'pyramid.regular')
            : accusative
              ? tr('четырёхугольную', [], undefined, 'pyramid.regular')
              : tr('четырёхугольной', [], undefined, 'pyramid.regular');
      return nominative
        ? tr('правильная {{0}} пирамида', [base])
        : accusative
          ? tr('правильную {{0}} пирамиду', [base])
          : tr('правильной {{0}} пирамиды', [base]);
    }
    case 'pyramid':
      return nominative ? tr('{{0}} пирамида', [n]) : accusative ? tr('{{0}} пирамиду', [n]) : tr('{{0}} пирамиды', [n]);
    case 'cube':
      return masculine(tr('куб'), tr('куба'));
    case 'regular-prism': {
      // The English name of the regular quadrilateral prism is the regular quadrangular prism.
      const base =
        kind.n !== 4
          ? n
          : nominative
            ? tr('четырёхугольная', [], undefined, 'prism.regular')
            : accusative
              ? tr('четырёхугольную', [], undefined, 'prism.regular')
              : tr('четырёхугольной', [], undefined, 'prism.regular');
      return nominative
        ? tr('правильная {{0}} призма', [base])
        : accusative
          ? tr('правильную {{0}} призму', [base])
          : tr('правильной {{0}} призмы', [base]);
    }
    case 'rectangular-parallelepiped':
      return masculine(tr('прямоугольный параллелепипед'), tr('прямоугольного параллелепипеда'));
    case 'right-parallelepiped':
      return masculine(tr('прямой параллелепипед'), tr('прямого параллелепипеда'));
    case 'parallelepiped':
      return masculine(tr('параллелепипед'), tr('параллелепипеда', [], undefined, 'polyhedron.kind'));
    case 'right-prism':
      return nominative ? tr('прямая {{0}} призма', [n]) : accusative ? tr('прямую {{0}} призму', [n]) : tr('прямой {{0}} призмы', [n]);
    case 'prism':
      return nominative ? tr('{{0}} призма', [n]) : accusative ? tr('{{0}} призму', [n]) : tr('{{0}} призмы', [n]);
    case 'regular-octahedron':
      return masculine(tr('правильный октаэдр'), tr('правильного октаэдра'));
    case 'octahedron':
      return masculine(tr('октаэдр'), tr('октаэдра'));
    case 'polyhedron': {
      const counts = [
        kind.vertices,
        plural(kind.vertices, tr('вершиной'), tr('вершинами'), tr('вершинами')),
        kind.faces,
        plural(kind.faces, tr('гранью'), tr('гранями'), tr('гранями')),
      ];
      return genitive ? tr('многогранника с {{0}} {{1}} и {{2}} {{3}}', counts) : tr('многогранник с {{0}} {{1}} и {{2}} {{3}}', counts);
    }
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
