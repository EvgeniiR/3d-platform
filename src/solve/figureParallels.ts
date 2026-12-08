import { tr } from '../i18n/messages';
/**
 * The parallels a figure states by its definition.
 *
 * A school construction may draw a line parallel to another only when the parallelism is
 * a premise, not an observation: the lateral edges of a prism are parallel because a prism
 * is what it is, the opposite sides of a square base because the base is a square, two
 * opposite faces of a box because the box is rectangular. Coordinates could confirm any
 * parallelism at all, which is exactly why they cannot be its reason (D-091). This module
 * names the parallels the template figures carry by definition, for the arguments that
 * build on them: typed source admission and the trace method (`traces.ts`).
 *
 * The general bodies (a parallelepiped, an arbitrary triangular prism, a pyramid over a
 * parallelogram, an arbitrary triangular pyramid and tetrahedron) state the parallels of
 * their definitions and nothing else: the faces and bases of a parallelepiped and of a
 * parallelogram-based pyramid are parallelograms, the lateral edges of a prism are parallel
 * and its bases lie in parallel planes, and a triangular pyramid states none. Perpendicular
 * or equal edges are never premises there, only data (D-091).
 *
 * Only a figure that is still exactly its template qualifies: a polyhedron edited by hand
 * or built from free vertices has no definition to quote, and its reading is null.
 */

import { vEq, vParallel, vSub, type V3 } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';

/** A template figure whose vertices are exactly the template's, in the template's order. */
export interface FigureReading {
  templateId:
    | 'cube'
    | 'box'
    | 'prism'
    | 'pyramid'
    | 'tetrahedron'
    | 'octahedron'
    | 'parallelepiped'
    | 'general-prism'
    | 'trapezoid-prism'
    | 'parallelogram-pyramid'
    | 'general-triangular-pyramid'
    | 'general-tetrahedron';
  /** Sides of the base polygon for a prism or a pyramid, general ones included; 0 otherwise. */
  n: number;
  vertices: V3[];
}

const TEMPLATES = [
  'cube',
  'box',
  'prism',
  'pyramid',
  'tetrahedron',
  'octahedron',
  'parallelepiped',
  'general-prism',
  'trapezoid-prism',
  'parallelogram-pyramid',
  'general-triangular-pyramid',
  'general-tetrahedron',
] as const;

export type TemplateId = FigureReading['templateId'];
export const isPrismLike = (id: TemplateId): boolean =>
  id === 'prism' || id === 'general-prism' || id === 'parallelepiped' || id === 'trapezoid-prism';
export const isPyramidLike = (id: TemplateId): boolean =>
  id === 'pyramid' || id === 'parallelogram-pyramid' || id === 'general-triangular-pyramid' || id === 'general-tetrahedron';
/** The bodies whose base is a parallelogram, not a regular polygon. */
const isParallelogramBased = (id: TemplateId): boolean => id === 'parallelepiped' || id === 'parallelogram-pyramid';

/**
 * The template reading of the polyhedron bounded by `faces`, or null when the polyhedron is
 * not exactly the scene's template figure — no template, a vertex moved or added.
 */
export function readFigure(scene: Scene | undefined, faces: readonly V3[][]): FigureReading | null {
  const template = scene?.template;
  const templateId = TEMPLATES.find((id) => id === template?.id);
  if (!template || !templateId) return null;
  const built = sceneFromTemplate(template.id, template.params);
  if (!built.ok) return null;
  const resolved = resolveScene(built.scene);
  const vertices: V3[] = [];
  for (const point of built.scene.points) {
    if (point.role !== 'vertex') continue;
    const at = resolved.byId.get(point.id)?.position;
    if (!at) return null;
    vertices.push(at);
  }
  const corners: V3[] = [];
  for (const face of faces) for (const at of face) if (!corners.some((p) => vEq(p, at))) corners.push(at);
  if (corners.length !== vertices.length || !corners.every((p) => vertices.some((v) => vEq(v, p)))) return null;
  const n = isPrismLike(templateId) ? vertices.length / 2 : isPyramidLike(templateId) ? vertices.length - 1 : 0;
  return { templateId, n, vertices };
}

/**
 * The pairs of faces a figure makes parallel by definition, as vertex indices in the
 * template's order: the bases of a prism, the opposite faces of a box, and — with `lateral`
 * — the opposite side faces of a regular prism with an even base.
 *
 * Only the pairs that claim parallelism carry the side faces. A caller measuring the
 * distance between two parallel planes takes it along the segment joining corresponding
 * vertices, and that segment is perpendicular to both planes only for the bases — between
 * two opposite side faces of a hexagonal prism it is the long diagonal `AD = 4`, while the
 * planes are `2√3` apart.
 */
export function parallelFaceIndices(templateId: string, vertexCount: number, lateral: boolean): [number[], number[]][] {
  const pairs: [number[], number[]][] = [];
  if (templateId === 'prism') {
    const n = vertexCount / 2;
    const ring = (offset: number) => Array.from({ length: n }, (_, i) => offset + i);
    pairs.push([ring(0), ring(n)]);
    if (lateral && n % 2 === 0) {
      const face = (k: number) => [k, (k + 1) % n, n + ((k + 1) % n), n + k];
      for (let i = 0; i < n / 2; i += 1) pairs.push([face(i), face(i + n / 2)]);
    }
  }
  if (templateId === 'general-prism' || templateId === 'trapezoid-prism') {
    const n = vertexCount / 2;
    pairs.push([Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => n + i)]);
    if (templateId === 'trapezoid-prism' && lateral)
      pairs.push([
        [0, 1, 5, 4],
        [3, 2, 6, 7],
      ]);
  }
  if (templateId === 'cube' || templateId === 'box' || templateId === 'parallelepiped') {
    pairs.push(
      [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
      ],
      [
        [0, 1, 5, 4],
        [3, 2, 6, 7],
      ],
      [
        [0, 3, 7, 4],
        [1, 2, 6, 5],
      ],
    );
  }
  return pairs;
}

/** Opposite face cycles paired vertex by vertex under a translation stated by the template. */
export function translatedFaceIndices(figure: FigureReading): [number[], number[]][] {
  const { templateId, vertices } = figure;
  // The two lateral rectangles over the parallel sides of a trapezoid need not have the same width.
  const pairs = parallelFaceIndices(templateId, vertices.length, templateId !== 'trapezoid-prism');
  return pairs.map(([first, second], index) => [
    first,
    // Opposite equal sides of an even regular base run in reverse cyclic order.
    templateId === 'prism' && index !== 0 ? [second[1], second[0], second[3], second[2]] : second,
  ]);
}

/** Why a pair from `parallelFaceIndices` is parallel, as the words after “faces … and … are parallel”. */
export function parallelFacesReason(figure: FigureReading, first: readonly number[]): string {
  if (figure.templateId === 'cube') return tr('противоположные грани куба');
  if (figure.templateId === 'box') return tr('противоположные грани прямоугольного параллелепипеда');
  if (figure.templateId === 'parallelepiped') return tr('противоположные грани параллелепипеда');
  const base = first.every((index) => index < figure.n) || first.every((index) => index >= figure.n);
  if (!base && figure.templateId === 'trapezoid-prism') return tr('боковые грани прямой призмы на параллельных основаниях трапеции');
  return base ? tr('основания призмы') : tr('противоположные боковые грани правильной призмы');
}

function ngonName(n: number): string {
  const names: Record<number, string> = {
    3: tr('правильный треугольник'),
    4: tr('квадрат'),
    6: tr('правильный шестиугольник'),
    8: tr('правильный восьмиугольник'),
    12: tr('правильный двенадцатиугольник'),
  };
  return names[n] ?? tr('правильный {{0}}-угольник', [n]);
}

/**
 * Why two segments between vertices of the figure are parallel by its definition — the
 * words for «(…)» after «AB ∥ CD» — or null when the figure does not state it. Segments
 * are pairs of vertex indices in the template's order: edges, or chords of one face such
 * as a diagonal of a base; `names` gives a vertex its display name.
 *
 * The template supplies these parallels:
 * the edges of a box, the lateral edges and the corresponding base segments of a prism,
 * the parallel chords of a regular base (opposite sides of a square; a long diagonal of a
 * regular hexagon and two of its sides), and the opposite sides of the three squares of
 * a regular octahedron.
 */
export interface ParallelSegmentsPremise {
  kind: 'template-edges' | 'same-polygon' | 'lateral-edges' | 'corresponding-bases' | 'mixed-bases';
  text: string;
}

/** Proof selection reads the premise code, never its translated wording or punctuation. */
export function parallelSegmentsPremise(
  figure: FigureReading,
  first: readonly [number, number],
  second: readonly [number, number],
  names: (index: number) => string,
): ParallelSegmentsPremise | null {
  const at = figure.vertices;
  const same = (first[0] === second[0] && first[1] === second[1]) || (first[0] === second[1] && first[1] === second[0]);
  if (same || !vParallel(vSub(at[first[1]], at[first[0]]), vSub(at[second[1]], at[second[0]]))) return null;
  const { templateId, n } = figure;
  const isEdge = (segment: readonly [number, number]) =>
    edgesOf(figure).some(([p, q]) => (p === segment[0] && q === segment[1]) || (p === segment[1] && q === segment[0]));
  if (templateId === 'cube' || templateId === 'box') {
    if (!isEdge(first) || !isEdge(second)) return null;
    return {
      kind: 'template-edges',
      text: templateId === 'cube' ? tr('параллельные рёбра куба') : tr('параллельные рёбра прямоугольного параллелепипеда'),
    };
  }
  if (templateId === 'octahedron') {
    const squares = [
      [0, 1, 2, 3],
      [0, 4, 2, 5],
      [1, 4, 3, 5],
    ];
    const square = squares.find((cycle) => [...first, ...second].every((index) => cycle.includes(index)));
    return square && isEdge(first) && isEdge(second)
      ? { kind: 'same-polygon', text: tr('{{0}} — квадрат', [square.map(names).join('')]) }
      : null;
  }
  const prismLike = isPrismLike(templateId);
  if (!prismLike && !isPyramidLike(templateId)) return null;
  // The solid in the genitive and the name of its base, as the reasons word them.
  const solid = templateId === 'parallelepiped' ? tr('параллелепипеда') : tr('призмы');
  const baseName = isParallelogramBased(templateId)
    ? tr('параллелограмм')
    : templateId === 'trapezoid-prism'
      ? tr('равнобедренная трапеция')
      : ngonName(n);
  const ring = (index: number) => (prismLike && index >= n ? 1 : 0);
  const lateral = (segment: readonly [number, number]) => prismLike && ring(segment[0]) !== ring(segment[1]);
  if (lateral(first) || lateral(second))
    return lateral(first) && lateral(second) && isEdge(first) && isEdge(second)
      ? { kind: 'lateral-edges', text: tr('боковые рёбра {{0}}', [solid]) }
      : null;
  if (!prismLike && (first.includes(n) || second.includes(n))) return null;
  // Two chords of a regular polygon numbered around it are parallel exactly when the sums
  // of their vertex numbers agree modulo n: the axis of symmetry swapping the ends of one
  // swaps the ends of the other.
  const sum = (segment: readonly [number, number]) => ((segment[0] % n) + (segment[1] % n)) % n;
  if (sum(first) !== sum(second)) return null;
  const ringName = (segment: readonly [number, number]) => Array.from({ length: n }, (_, i) => names(i + ring(segment[0]) * n)).join('');
  if (ring(first[0]) === ring(second[0])) return { kind: 'same-polygon', text: `${ringName(first)} — ${baseName}` };
  const corresponding =
    (first[0] % n === second[0] % n && first[1] % n === second[1] % n) ||
    (first[0] % n === second[1] % n && first[1] % n === second[0] % n);
  if (corresponding) return { kind: 'corresponding-bases', text: tr('соответственные отрезки оснований {{0}}', [solid]) };
  return {
    kind: 'mixed-bases',
    text: tr('{{0}} — {{1}}, а соответственные отрезки оснований {{2}} параллельны', [ringName(second), baseName, solid]),
  };
}

export function parallelSegmentsReason(
  figure: FigureReading,
  first: readonly [number, number],
  second: readonly [number, number],
  names: (index: number) => string,
): string | null {
  return parallelSegmentsPremise(figure, first, second, names)?.text ?? null;
}

/** The edges of the template figure as vertex index pairs. */
export function edgesOf(figure: FigureReading): [number, number][] {
  const { templateId, n } = figure;
  if (templateId === 'cube' || templateId === 'box' || templateId === 'parallelepiped') {
    return [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 4],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
  }
  if (templateId === 'octahedron')
    return [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      ...[0, 1, 2, 3].flatMap((i): [number, number][] => [
        [i, 4],
        [i, 5],
      ]),
    ];
  if (templateId === 'tetrahedron')
    return [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ];
  const ring = (offset: number) => Array.from({ length: n }, (_, i): [number, number] => [offset + i, offset + ((i + 1) % n)]);
  if (isPyramidLike(templateId)) return [...ring(0), ...Array.from({ length: n }, (_, i): [number, number] => [i, n])];
  return [...ring(0), ...ring(n), ...Array.from({ length: n }, (_, i): [number, number] => [i, n + i])];
}
