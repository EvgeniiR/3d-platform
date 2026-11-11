import { tr } from '../i18n/messages';
import { plural } from '../i18n/plural';
/**
 * “Type of polyhedron”: the school name of a convex polyhedron, argued from the exact
 * coordinates of its vertices.
 *
 * The name comes from the exact classifier (`classifyPolyhedron`); this module writes out the
 * facts that classifier used — equal squared edges, the translation that carries a prism's base
 * onto its top, zero scalar products — and stops at the facts that decide the name. It imports
 * nothing from the solvers, so the figure and a polyhedron on points are named by one argument.
 */

import { classifyPolyhedron, polyhedronKindLabel, type PolyhedronKind } from '../geometry/polyhedronKind';
import { classifyPolygon } from '../geometry/polygonKind';
import { displayName, vecToTex, radToTex, valueInContextTex } from '../math/format';
import { type Rad, radEq, radIsZero } from '../math/rad';
import { type V3, vDot, vEq, vLenSq, vSub } from '../math/vec3';
import { abbreviatedLabel, abbreviatedName, dotSubstitutionLines, relationChain, sectionLabels, type PolygonLabel } from './helpers';
import type { Cue, Pt, SolutionStep } from './types';

export interface PolyhedronKindSolution {
  /** “Faces of the polyhedron” and “Classification criteria”. */
  steps: SolutionStep[];
  /** “Polyhedron MNKPQR is a regular octahedron”. */
  answerText: string;
  /** The facts that decide the name; the name of the vertices where only the name is true. */
  answerTex: string;
  cues: Cue[];
  kind: PolyhedronKind;
}

/** Faces named on one line of the first step. */
const FACES_PER_LINE = 3;

export function polyhedronKindSteps(
  vertices: readonly V3[],
  faces: readonly number[][],
  labels: readonly PolygonLabel[],
  /** How the polyhedron is called on the drawing: the letters of its vertices. */
  name: string,
): PolyhedronKindSolution {
  const kind = classifyPolyhedron(vertices, faces);
  const tex = (i: number): string => labels[i].tex;
  const edgeName = (a: number, b: number): string => `${tex(a)}${tex(b)}`;
  const lenSq = (a: number, b: number): Rad => vLenSq(vSub(vertices[b], vertices[a]));
  const edgeSq = (a: number, b: number): string => `${edgeName(a, b)}^2`;
  const vec = (a: number, b: number): V3 => vSub(vertices[b], vertices[a]);
  const arrow = (a: number, b: number): string => `\\overrightarrow{${edgeName(a, b)}}`;

  const edges: [number, number][] = [];
  const seen = new Set<string>();
  for (const face of faces) {
    face.forEach((a, at) => {
      const b = face[(at + 1) % face.length];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([a, b]);
      }
    });
  }
  const polygon = (face: readonly number[]): V3[] => face.map((i) => vertices[i]);
  const faceName = (face: readonly number[]): string => abbreviatedName(face.map(tex));
  const region = abbreviatedLabel(labels.map((label) => label.display));
  const regionTex = abbreviatedName(labels.map((label) => label.tex));
  const label = polyhedronKindLabel(kind);

  const faceCues = (color: 'aux' | 'result'): Cue[] => faces.map((face): Cue => ({ kind: 'polygon', points: polygon(face), color }));

  // ── the faces ──
  const faceNames = faces.map(faceName);
  const listed: string[] = [];
  for (let at = 0; at < faceNames.length; at += FACES_PER_LINE) listed.push(faceNames.slice(at, at + FACES_PER_LINE).join(',\\ '));
  // A count takes the form of its number: 2 вершины, 5 вершин.
  const counted = {
    vertices: plural(
      vertices.length,
      tr('{{0}} вершина', [vertices.length]),
      tr('{{0}} вершины', [vertices.length]),
      tr('{{0}} вершин', [vertices.length]),
    ),
    edges: plural(edges.length, tr('{{0}} ребро', [edges.length]), tr('{{0}} ребра', [edges.length]), tr('{{0}} рёбер', [edges.length])),
    faces: plural(faces.length, tr('{{0}} грань', [faces.length]), tr('{{0}} грани', [faces.length]), tr('{{0}} граней', [faces.length])),
  };
  const hull: SolutionStep = {
    id: 'hull-faces',
    title: tr('Грани многогранника'),
    lines: listed,
    note: tr(
      'Грань выпуклого многогранника лежит в плоскости, по одну сторону от которой находятся все его вершины; перечислены все такие грани. У многогранника {{0}}, {{1}} и {{2}}.',
      [counted.vertices, counted.edges, counted.faces],
    ),
    cues: faceCues('aux'),
  };

  // ── the facts ──
  /** Squared lengths of the pairs as one chain when equal, else the first two that differ. */
  const squares = (pairs: readonly (readonly [number, number])[]): { lines: string[]; equal: boolean } => {
    const first = lenSq(pairs[0][0], pairs[0][1]);
    const other = pairs.find(([a, b]) => !radEq(lenSq(a, b), first));
    // A long chain would hide most of its members behind an ellipsis: every square is written, three to a line.
    if (!other && pairs.length > 3) return { lines: listedSquares(pairs), equal: true };
    if (!other)
      return {
        lines: [
          `${relationChain(
            pairs.map(([a, b]) => edgeSq(a, b)),
            '=',
          )}=${radToTex(first)}`,
        ],
        equal: true,
      };
    return {
      lines: [
        `${edgeSq(pairs[0][0], pairs[0][1])}=${radToTex(first)}\\ne ${radToTex(lenSq(other[0], other[1]))}=${edgeSq(other[0], other[1])}`,
      ],
      equal: false,
    };
  };
  // Each square is computed from the coordinates, one edge to a line: a claim "all twelve are 9" is checked, not announced.
  const listedSquares = (pairs: readonly (readonly [number, number])[]): string[] =>
    pairs.map(([a, b]) => {
      const d = vSub(vertices[b], vertices[a]);
      const part = (c: Rad) => `${valueInContextTex(c, 'power-base')}^2`;
      return `${edgeSq(a, b)}=${part(d.x)}+${part(d.y)}+${part(d.z)}=${radToTex(lenSq(a, b))}`;
    });
  const ring = (indices: readonly number[]): [number, number][] => indices.map((a, at) => [a, indices[(at + 1) % indices.length]]);
  const dotLines = (name1: string, u: V3, name2: string, v: V3): string[] =>
    dotSubstitutionLines(`${name1}\\cdot${name2}`, u, v, vDot(u, v));

  /** What makes a polygon of these corners regular, in the facts the classifier used. */
  const regularityLines = (corners: readonly number[]): string[] => {
    const n = corners.length;
    const lines = [...squares(ring(corners)).lines];
    if (n === 4) {
      const [a, b, c] = corners;
      lines.push(...dotLines(arrow(a, b), vec(a, b), arrow(b, c), vec(b, c)));
    } else if (n > 4) {
      lines.push(...squares(corners.map((a, at): [number, number] => [a, corners[(at + 2) % n]])).lines);
    }
    return lines;
  };

  let lines: string[] = [];
  let answerTex = regionTex;
  let note = '';
  let cues: Cue[] = faceCues('aux');

  const prism = kind.top.length > 0;
  switch (kind.code) {
    case 'regular-tetrahedron':
      lines = squares(edges).lines;
      answerTex = relationChain(
        edges.map(([a, b]) => edgeName(a, b)),
        '=',
      );
      note = tr('Все шесть рёбер равны: тетраэдр правильный.');
      break;
    case 'regular-triangular-pyramid': {
      const apex = kind.apex as number;
      lines = [
        ...squares(ring(kind.base)).lines,
        ...squares(kind.base.map((c): [number, number] => [apex, c])).lines,
        `${edgeSq(kind.base[0], kind.base[1])}=${radToTex(lenSq(kind.base[0], kind.base[1]))}\\ne ${radToTex(lenSq(apex, kind.base[0]))}=${edgeSq(apex, kind.base[0])}`,
      ];
      answerTex = `${relationChain(
        ring(kind.base).map(([a, b]) => edgeName(a, b)),
        '=',
      )},\\ ${relationChain(
        kind.base.map((c) => edgeName(apex, c)),
        '=',
      )}`;
      note = tr(
        'Основание {{0}} — равносторонний треугольник, боковые рёбра равны, но не равны сторонам основания: пирамида правильная, а не правильный тетраэдр.',
        [faceName(kind.base)],
      );
      break;
    }
    case 'tetrahedron':
      lines = listedSquares(edges);
      note = tr(
        'Рёбра не все равны, и ни одна грань не является равносторонним треугольником, противолежащая вершина которого равноудалена от его вершин: это произвольный тетраэдр.',
      );
      break;
    case 'regular-pyramid':
    case 'pyramid': {
      const apex = kind.apex as number;
      const baseCode = classifyPolygon(polygon(kind.base)).code;
      const regularBase = baseCode === 'square' || baseCode === 'regular-polygon';
      const lateral = squares(kind.base.map((c): [number, number] => [apex, c]));
      if (kind.code === 'regular-pyramid') {
        lines = [...regularityLines(kind.base), ...lateral.lines];
        answerTex = `${relationChain(
          kind.base.map((c) => edgeName(apex, c)),
          '=',
        )},\\ ${relationChain(
          ring(kind.base).map(([a, b]) => edgeName(a, b)),
          '=',
        )}`;
        note = tr('Основание {{0}} — правильный многоугольник, а боковые рёбра равны: пирамида правильная.', [faceName(kind.base)]);
      } else if (!regularBase) {
        const sides = squares(ring(kind.base));
        lines = [...sides.lines];
        if (sides.equal) {
          // Equal sides that still do not make a regular polygon: a right angle, or the diagonals, tell.
          if (kind.n === 4) {
            const [a, b, c] = kind.base;
            lines.push(...dotLines(arrow(a, b), vec(a, b), arrow(b, c), vec(b, c)));
          } else {
            lines.push(...squares(kind.base.map((a, at): [number, number] => [a, kind.base[(at + 2) % kind.n]])).lines);
          }
        }
        note = tr('Основание {{0}} не является правильным многоугольником: пирамида не является правильной.', [faceName(kind.base)]);
      } else {
        lines = [...regularityLines(kind.base), ...lateral.lines];
        note = tr(
          'Основание правильное, но боковые рёбра не все равны: вершина не лежит над центром основания, поэтому пирамида не является правильной.',
        );
      }
      cues = [
        { kind: 'polygon', points: polygon(kind.base), color: 'a', filled: true },
        { kind: 'point', at: vertices[apex], label: labels[apex].display, color: 'b' },
        ...kind.base.map((c): Cue => ({ kind: 'segment', from: vertices[apex], to: vertices[c], color: 'b' })),
      ];
      break;
    }
    case 'regular-octahedron':
    case 'octahedron': {
      if (kind.code === 'regular-octahedron') {
        lines = squares(edges).lines;
        answerTex = relationChain(
          edges.map(([a, b]) => edgeName(a, b)),
          '=',
        );
      } else {
        lines = listedSquares(edges);
      }
      note =
        kind.code === 'regular-octahedron'
          ? tr(
              'Шесть вершин, восемь треугольных граней, в каждой вершине сходятся четыре ребра, и все двенадцать рёбер равны: октаэдр правильный.',
            )
          : tr(
              'Шесть вершин, восемь треугольных граней, в каждой вершине сходятся четыре ребра, но рёбра не все равны: это октаэдр, но не правильный.',
            );
      break;
    }
    case 'polyhedron':
      lines = [`V=${vertices.length},\\quad E=${edges.length},\\quad F=${faces.length}`];
      note = tr('Многогранник не является ни пирамидой, ни призмой, ни октаэдром: у него {{0}} и {{1}}.', [
        counted.vertices,
        counted.faces,
      ]);
      break;
    default:
      break;
  }

  if (prism) {
    const { base, top } = kind;
    const shift = vec(base[0], top[0]);
    const lateralChain = relationChain(
      base.map((b, at) => arrow(b, top[at])),
      '=',
    );
    const right = base.length >= 3 && radIsZero(vDot(shift, vec(base[0], base[1]))) && radIsZero(vDot(shift, vec(base[1], base[2])));
    lines = [`${lateralChain}=${vecToTex(shift)}`];
    lines.push(
      ...dotLines(arrow(base[0], top[0]), shift, arrow(base[0], base[1]), vec(base[0], base[1])),
      ...dotLines(arrow(base[1], top[1]), shift, arrow(base[1], base[2]), vec(base[1], base[2])),
    );
    answerTex = right ? `${lateralChain},\\ ${arrow(base[0], top[0])}\\perp(${abbreviatedName(base.map(tex))})` : lateralChain;
    if (kind.code === 'cube') {
      const [a, b, , d] = base;
      lines.push(
        ...dotLines(arrow(a, b), vec(a, b), arrow(a, d), vec(a, d)),
        `${relationChain([edgeSq(a, b), edgeSq(a, d), edgeSq(base[0], top[0])], '=')}=${radToTex(lenSq(a, b))}`,
      );
      answerTex = `${arrow(base[0], top[0])}\\perp(${abbreviatedName(base.map(tex))}),\\ ${relationChain([edgeName(a, b), edgeName(a, d), edgeName(base[0], top[0])], '=')}`;
      note = tr('Все рёбра при вершине попарно перпендикулярны и равны: параллелепипед — куб.');
    } else if (kind.code === 'regular-prism') {
      lines.push(...regularityLines(base));
      note = tr('Боковое ребро перпендикулярно основанию, а основание {{0}} — правильный многоугольник: призма правильная.', [
        faceName(base),
      ]);
    } else if (kind.code === 'rectangular-parallelepiped' || kind.code === 'right-parallelepiped' || kind.code === 'parallelepiped') {
      const [a, b, c, d] = base;
      lines.push(`${arrow(a, b)}=${arrow(d, c)}=${vecToTex(vec(a, b))}`);
      if (kind.code === 'rectangular-parallelepiped') {
        lines.push(...dotLines(arrow(a, b), vec(a, b), arrow(a, d), vec(a, d)));
        answerTex += `,\\ ${arrow(a, b)}\\cdot${arrow(a, d)}=0`;
        note = tr(
          'Основание — параллелограмм, боковое ребро перпендикулярно ему и одна пара сторон основания перпендикулярна: все грани — прямоугольники.',
        );
      } else if (kind.code === 'right-parallelepiped') {
        lines.push(`${arrow(a, b)}\\cdot${arrow(a, d)}=${radToTex(vDot(vec(a, b), vec(a, d)))}\\ne 0`);
        note = tr('Основание — параллелограмм, а не прямоугольник, боковые рёбра перпендикулярны основанию: параллелепипед прямой.');
      } else {
        note = tr('Основание — параллелограмм, а боковые рёбра не перпендикулярны основанию: параллелепипед наклонный.');
      }
    } else if (kind.code === 'right-prism') {
      note = tr('Боковые рёбра равны, параллельны и перпендикулярны основанию {{0}}: призма прямая.', [faceName(base)]);
    } else {
      note = tr('Боковые рёбра равны и параллельны, но не перпендикулярны основанию {{0}}: призма наклонная.', [faceName(base)]);
    }
    cues = [
      { kind: 'polygon', points: polygon(base), color: 'a', filled: true },
      { kind: 'polygon', points: polygon(top), color: 'b', filled: true },
      ...base.map((b, at): Cue => ({ kind: 'vector', from: vertices[b], to: vertices[top[at]], color: 'aux' })),
    ];
  }

  const decided: SolutionStep = {
    id: 'kind-facts',
    title: tr('Признаки вида'),
    lines,
    note: tr('{{0}} Многогранник {{1}} — {{2}}.', [note, region, label]),
    cues,
  };
  return {
    steps: [hull, decided],
    answerText: tr('Многогранник {{0}} — {{1}}', [name || region, label]),
    answerTex,
    cues: faceCues('result'),
    kind,
  };
}

/**
 * Distinct vertices of the hull, with one label apiece.
 *
 * `sectionLabels` numbers its unnamed points from one, so it must see every vertex of the
 * figure at once: called face by face it would hand out `P₁` twice over and the steps
 * would name two different corners the same way.
 */
export function polyhedronVertices(
  faces: readonly V3[][],
  known: readonly Pt[] | undefined,
): {
  positions: V3[];
  points: Pt[];
  labelAt: (position: V3) => PolygonLabel;
} {
  const positions: V3[] = [];
  for (const face of faces) {
    for (const corner of face) if (!positions.some((seen) => vEq(seen, corner))) positions.push(corner);
  }
  // The figure is read out in the order the scene lists its points — A, B, C, D, A₁ … —
  // and not in the order the hull happened to report its faces. The rest keep the order
  // they were found in; `sort` is stable, so that order survives.
  if (known) {
    const rank = (position: V3) => {
      const index = known.findIndex((point) => vEq(point.position, position));
      return index === -1 ? known.length : index;
    };
    positions.sort((one, other) => rank(one) - rank(other));
  }
  const labels = sectionLabels(positions, known);
  const points = positions.map(
    (position, index) =>
      known?.find((point) => vEq(point.position, position)) ?? { id: `figure-vertex-${index}`, name: labels[index].display, position },
  );
  return {
    positions,
    points,
    labelAt: (position) => labels[positions.findIndex((seen) => vEq(seen, position))],
  };
}

/**
 * The kind of the polyhedron bounded by `faces`, argued by `polyhedronKindSteps`, with the
 * vertices in the order the argument reads them and the name the question calls it by.
 *
 * The coordinate argument and the geometric one both start here, so the two name one
 * polyhedron by one vertex order and state one answer: they differ only in how the
 * deciding facts are established.
 */
export function namedPolyhedronKind(
  faces: readonly V3[][],
  known: Pt[] | undefined,
  name: string | null,
): {
  kind: PolyhedronKindSolution;
  points: Pt[];
  name: string;
} {
  const order = polyhedronVertices(faces, known);
  const indexed = faces.map((face) => face.map((corner) => order.positions.findIndex((seen) => vEq(seen, corner))));
  const labels = order.positions.map((position) => order.labelAt(position));
  // The figure is named by its vertices in scene order, and only when every corner is a named point.
  let called = name;
  if (called === null) {
    const named = (known ?? []).filter(
      (point, index, all) =>
        order.positions.some((position) => vEq(position, point.position)) &&
        all.findIndex((other) => vEq(other.position, point.position)) === index,
    );
    called = named.length === order.positions.length ? named.map((point) => displayName(point.name)).join('') : '';
  }
  return { kind: polyhedronKindSteps(order.positions, indexed, labels, called), points: order.points, name: called };
}

/**
 * The points a polyhedron on points is read by: its own, in the order the teacher chose them.
 * Neither the storage order of the scene nor another point that happens to stand on a vertex
 * changes how its vertices are named and listed.
 */
export function polyhedronPoints(polyhedron: { refs: readonly string[] }, known: readonly Pt[] | undefined): Pt[] {
  return polyhedron.refs.flatMap((id) => known?.filter((point) => point.id === id) ?? []);
}
