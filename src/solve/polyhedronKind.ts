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
import { classifyPolygon, polygonName } from '../geometry/polygonKind';
import {
  displayName,
  linearFormTex,
  radToTex,
  reducedNormal,
  toSmallestIntegers,
  valueInContextTex,
  vecToTex,
  type CoordinateSymbols,
} from '../math/format';
import { type Rad, radCmp, radEq, radIsZero, radSign } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vLenSq, vSub } from '../math/vec3';
import {
  abbreviatedLabel,
  abbreviatedName,
  dotSubstitutionLines,
  freshPointName,
  relationChain,
  sectionLabels,
  type PolygonLabel,
} from './helpers';
import { boxFaceCentreCoordinates, centredOctahedron, centredOctahedronFaces, type CentredOctahedron } from './centredOctahedron';
import { coordinateSymbols } from './dimensions';
import { coordinateBoxFaceCentreKind } from './coordinateBoxFaceCentreKind';
import { octahedronFacetStep } from './octahedronFacets';
import { squareBipyramidStep } from './squareBipyramid';
import { tetrahedronDivisionKindCoordinates, type TetrahedronDivisionKindCoordinates } from './tetrahedronDivisionKindCoordinates';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

export interface PolyhedronKindSolution {
  /** The coordinate argument that establishes the kind. */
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

function groupsOf<T>(values: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) => values.slice(index * size, (index + 1) * size));
}

/** Start with the earliest vertex in the input and follow the earlier of its two neighbours. */
function prismRings(kind: PolyhedronKind): { base: number[]; top: number[] } {
  const [base, top] = Math.min(...kind.base) < Math.min(...kind.top) ? [kind.base, kind.top] : [kind.top, kind.base];
  const start = base.indexOf(Math.min(...base));
  const n = base.length;
  const direction = base[(start + 1) % n] < base[(start + n - 1) % n] ? 1 : -1;
  const order = base.map((_, index) => (start + direction * index + n) % n);
  return { base: order.map((index) => base[index]), top: order.map((index) => top[index]) };
}

export function polyhedronKindSteps(
  vertices: readonly V3[],
  faces: readonly number[][],
  labels: readonly PolygonLabel[],
  /** How the polyhedron is called on the drawing: the letters of its vertices. */
  name: string,
  centred: CentredOctahedron | null = centredOctahedron(vertices, faces),
  centreName = freshPointName(
    vertices.map((position, i) => ({ id: String(i), name: labels[i].display, position })),
    ['O', 'T'],
  ),
  box?: ReturnType<typeof boxFaceCentreCoordinates>,
  variables?: CoordinateSymbols,
  frame?: TetrahedronDivisionKindCoordinates,
): PolyhedronKindSolution {
  const kind = classifyPolyhedron(vertices, faces);
  const tex = (i: number): string => labels[i].tex;
  const edgeName = (a: number, b: number): string => `${tex(a)}${tex(b)}`;
  const positions = frame?.positions ?? vertices;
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
  const compactTriangularPrism = kind.code === 'right-prism' && kind.base.length === 3;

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
  const noncentredOctahedron = !centred && (kind.code === 'octahedron' || kind.code === 'regular-octahedron');
  const bipyramid = noncentredOctahedron
    ? squareBipyramidStep(vertices, faces, labels, positions, centreName, frame ? undefined : variables)
    : undefined;
  const witnessed = noncentredOctahedron && !bipyramid ? octahedronFacetStep(vertices, faces, labels, positions) : undefined;
  const hull: SolutionStep = centred
    ? centredOctahedronFaces(centred, centreName, vertices, labels, box)
    : (bipyramid ??
      witnessed ?? {
        id: 'hull-faces',
        title: tr('Грани многогранника'),
        lines: listed,
        note: tr(
          'Грань выпуклого многогранника лежит в плоскости, по одну сторону от которой находятся все его вершины; перечислены все такие грани. У многогранника {{0}}, {{1}} и {{2}}.',
          [counted.vertices, counted.edges, counted.faces],
        ),
        cues: faceCues('aux'),
      });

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
      const d = vSub(positions[b], positions[a]);
      const part = (c: Rad) => `${valueInContextTex(c, 'power-base')}^2`;
      const sum = `${part(d.x)}+${part(d.y)}+${part(d.z)}`;
      const squared = frame ? `u^2\\left(${sum}\\right)` : sum;
      return `${edgeSq(a, b)}=${squared}=${radToTex(lenSq(a, b))}`;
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
  const prismSteps: SolutionStep[] = [];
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
        const [first] = edges;
        const other = edges.find(([a, b]) => !radEq(lenSq(a, b), lenSq(...first)));
        const decisive = other ? [first, other] : edges;
        lines = listedSquares(decisive);
        cues = [
          ...faceCues('aux'),
          ...decisive.map(([a, b], index): Cue => ({
            kind: 'segment',
            from: vertices[a],
            to: vertices[b],
            color: index === 0 ? 'a' : 'b',
            label: labels[a].display + labels[b].display,
          })),
        ];
      }
      if (bipyramid && kind.code === 'octahedron') {
        note = tr(
          'Две пирамиды на общем квадрате образуют октаэдр. Два выделенных ребра имеют разную длину, поэтому октаэдр неправильный.',
        );
        break;
      }
      if (witnessed && kind.code === 'octahedron') {
        const opposite = labels.flatMap((a, first) =>
          labels.slice(first + 1).flatMap((b, index) => (seen.has(`${first}|${first + index + 1}`) ? [] : [a.display + b.display])),
        );
        note = tr(
          'Каждая из шести точек — вершина треугольной грани. По таблице граней все пары, кроме {{0}}, образуют рёбра. У каждой вершины четыре ребра. Два выделенных ребра имеют разную длину, поэтому октаэдр неправильный.',
          [opposite.join(', ')],
        );
        break;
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
    const { base, top } = prismRings(kind);
    const [a, b, c, d] = base;
    const shift = vec(a, top[0]);
    const lateral = base.map((from, index) => ({ from, to: top[index], value: vec(from, top[index]) }));
    const normal = reducedNormal(vCross(vec(a, b), vec(b, c)));
    const level = vDot(normal, vertices[a]);
    const topLevel = vDot(normal, vertices[top[0]]);
    // The classifier proposes the rings. Check the hypotheses used in the displayed hull argument.
    if (
      new Set([...base, ...top]).size !== vertices.length ||
      vIsZero(normal) ||
      radEq(level, topLevel) ||
      base.some((index) => !radEq(vDot(normal, vertices[index]), level)) ||
      lateral.some(({ value }) => !vEq(value, shift))
    ) {
      throw new Error('Prism base coordinates do not match the convex hull classification');
    }
    const baseCues: Cue[] = [
      {
        kind: 'polygon',
        points: polygon(base),
        color: 'a',
        label: abbreviatedLabel(base.map((index) => labels[index].display)),
        filled: true,
      },
      {
        kind: 'polygon',
        points: polygon(top),
        color: 'b',
        label: abbreviatedLabel(top.map((index) => labels[index].display)),
        filled: true,
      },
    ];
    const lateralChain = relationChain(
      lateral.map(({ from, to }) => arrow(from, to)),
      '=',
    );
    const translationLine = ({ from, to, value }: (typeof lateral)[number]) =>
      `${from === a ? '\\vec t=' : ''}${arrow(from, to)}=${vecToTex(value)}`;
    const translationCue: Cue = { kind: 'vector', from: vertices[a], to: vertices[top[0]], color: 'aux' };
    if (!compactTriangularPrism) {
      const translationGroups = groupsOf(lateral, 8);
      prismSteps.push(
        ...translationGroups.map((group, index): SolutionStep => ({
          id: `prism-translation-${index + 1}`,
          title: translationGroups.length === 1 ? tr('Векторы переноса') : tr('Векторы переноса, часть {{0}}', [index + 1]),
          lines: group.map(translationLine),
          note:
            index === translationGroups.length - 1
              ? tr(
                  'Вычитаем координаты начала из координат конца. Один и тот же вектор t переводит каждую вершину первого основания в соответствующую вершину второго.',
                )
              : tr('Вычитаем координаты начала из координат конца, чтобы найти векторы между соответствующими вершинами.'),
          cues: [
            ...baseCues,
            ...group.slice(0, 1).map(({ from, to }): Cue => ({ kind: 'vector', from: vertices[from], to: vertices[to], color: 'aux' })),
          ],
        })),
      );
    }
    const coefficients = toSmallestIntegers([normal.x, normal.y, normal.z]);
    // `toSmallestIntegers` chooses a positive leading sign. The oriented normal keeps its own sign.
    const normalSign = BigInt(radSign([normal.x, normal.y, normal.z].find((value) => !radIsZero(value))!));
    const linearForm = coefficients
      ? `L(${(variables ?? ['x', 'y', 'z']).join(',')})=${linearFormTex(normalSign * coefficients[0], normalSign * coefficients[1], normalSign * coefficients[2], 0n, variables)}`
      : 'L(\\vec r)=\\vec n\\cdot\\vec r';
    const supportNote = tr(
      'Подстановка координат помещает вершины в две разные параллельные плоскости. Все вершины лежат на них, поэтому обе плоскости опорные. Выпуклые многоугольники в этих плоскостях получаются друг из друга переносом, а их выпуклая оболочка — призма.',
    );
    const corners = tr('Каждая вершина тела в опорной плоскости является вершиной основания. Основание — {{0}}.', [
      polygonName(base.length),
    ]);
    prismSteps.push({
      id: 'prism-supporting-planes',
      title: tr('Опорные плоскости оснований'),
      lines: [
        ...(compactTriangularPrism ? lateral.map(translationLine) : []),
        `\\vec n\\parallel ${arrow(a, b)}\\times${arrow(b, c)},\\quad \\vec n=${vecToTex(normal)}`,
        linearForm,
        ...groupsOf(base, 6).map((group) => `L(X)=${radToTex(level)},\\quad X\\in\\{${group.map(tex).join(',')}\\}`),
        `L(\\vec t)=${radToTex(vDot(normal, shift))}`,
        `L(X+\\vec t)=L(X)+L(\\vec t)=${radToTex(topLevel)}`,
      ],
      note: compactTriangularPrism ? `${supportNote} ${corners}` : supportNote,
      cues: compactTriangularPrism ? [...baseCues, translationCue] : baseCues,
    });

    const sides = ring(base);
    const firstSide = sides[0];
    const unequalSide = sides.find((pair) => !radEq(lenSq(...pair), lenSq(...firstSide)));
    // The exact hull supplies a simple convex contour. Verify that each listed corner turns strictly.
    if (sides.some(([u, v], index) => radSign(vDot(normal, vCross(vec(u, v), vec(v, base[(index + 2) % base.length])))) !== 1)) {
      throw new Error('Prism base vertices are not in strict convex order');
    }
    // In a nondegenerate triangle every pair of vertices already gives a side.
    if (!compactTriangularPrism) {
      const supportRows = unequalSide
        ? [firstSide, unequalSide].map(([u, v]) => {
            const signedAreas = base.filter((w) => w !== u && w !== v).map((w) => vDot(normal, vCross(vec(u, v), vec(u, w))));
            const minimum = signedAreas.reduce((least, value) => (radCmp(value, least) < 0 ? value : least));
            if (radSign(minimum) !== 1) throw new Error('Decisive prism edge is not a strict supporting line');
            return `m_{${edgeName(u, v)}}=${radToTex(minimum)}>0`;
          })
        : [];
      prismSteps.push({
        id: 'prism-base-order-1',
        title: tr('Стороны основания'),
        lines: [
          `n=${base.length}`,
          ...(supportRows.length ? ['m_{uv}=\\min_{w\\ne u,v}\\vec n\\cdot((v-u)\\times(w-u))', ...supportRows] : []),
        ],
        note: supportRows.length
          ? `${corners} ${tr('Положительные минимумы показывают, что остальные вершины лежат строго по одну сторону от каждой из двух прямых. Эти отрезки — стороны для сравнения длин.')}`
          : corners,
        cues: [
          baseCues[0],
          ...(unequalSide
            ? [firstSide, unequalSide].map(([u, v], index): Cue => ({
                kind: 'segment',
                from: vertices[u],
                to: vertices[v],
                color: index === 0 ? 'a' : 'b',
                label: labels[u].display + labels[v].display,
              }))
            : []),
        ],
      });
    }

    const normalCross = vCross(shift, normal);
    const right = vIsZero(normalCross);
    const perpendicular = `${arrow(a, top[0])}\\perp(${abbreviatedName(base.map(tex))})`;
    answerTex = right ? `${lateralChain},\\ ${perpendicular}` : lateralChain;
    lines = [`\\vec t\\times\\vec n=${right ? '\\vec 0' : `${vecToTex(normalCross)}\\ne\\vec 0`}`];
    note = right
      ? tr('Вектор переноса параллелен нормали к основаниям. Боковые рёбра перпендикулярны основаниям, поэтому призма прямая.')
      : tr('Вектор переноса не параллелен нормали к основаниям. Боковые рёбра не перпендикулярны основаниям, поэтому призма наклонная.');
    cues = [...baseCues, translationCue];

    const parallelepiped =
      kind.code === 'rectangular-parallelepiped' || kind.code === 'right-parallelepiped' || kind.code === 'parallelepiped';
    if (kind.code === 'cube' || parallelepiped) lines.push(`${arrow(a, b)}=${arrow(d, c)}=${vecToTex(vec(a, b))}`);
    if (kind.code === 'cube') {
      lines.push(
        ...dotLines(arrow(a, b), vec(a, b), arrow(a, d), vec(a, d)),
        `${relationChain([edgeSq(a, b), edgeSq(a, d), edgeSq(a, top[0])], '=')}=${radToTex(lenSq(a, b))}`,
      );
      answerTex = `${perpendicular},\\ ${relationChain([edgeName(a, b), edgeName(a, d), edgeName(a, top[0])], '=')}`;
      note = tr('Все рёбра при вершине попарно перпендикулярны и равны: параллелепипед — куб.');
    } else if (parallelepiped) {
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
    }
    const prismType = { id: 'prism-kind', title: tr('Вид призмы'), lines, note, cues };
    if (!compactTriangularPrism) prismSteps.push(prismType);

    // For equal sides, consecutive pairs of sides enclose equal angles exactly when their opposite diagonals are equal.
    const diagonals =
      base.length === 3
        ? []
        : base.slice(0, base.length === 4 ? 2 : base.length).map((u, index): [number, number] => [u, base[(index + 2) % base.length]]);
    const firstDiagonal = diagonals[0];
    const unequalDiagonal = !unequalSide && diagonals.find((pair) => !radEq(lenSq(...pair), lenSq(...firstDiagonal)));
    const decisive = unequalSide ? [firstSide, unequalSide] : unequalDiagonal ? [firstDiagonal, unequalDiagonal] : undefined;
    const evidence = decisive ? listedSquares(decisive) : [...listedSquares(sides), ...listedSquares(diagonals)];
    if (decisive) answerTex += `,\\ ${edgeSq(...decisive[0])}\\ne ${edgeSq(...decisive[1])}`;
    const evidenceGroups = groupsOf(evidence, 8);
    prismSteps.push(
      ...evidenceGroups.slice(0, -1).map((group, index): SolutionStep => ({
        id: `prism-base-regularity-${index + 1}`,
        title: tr('Длины в основании, часть {{0}}', [index + 1]),
        lines: group,
        note: tr('По координатам вычисляем квадраты длин сторон и диагоналей основания.'),
        cues: [baseCues[0]],
      })),
    );
    lines = evidenceGroups.at(-1)!;
    if (unequalSide) {
      note = parallelepiped
        ? tr('Стороны выбранного основания имеют разные длины, поэтому это основание не является правильным.')
        : tr('У основания есть стороны разной длины, поэтому основание и призма не являются правильными.');
    } else if (unequalDiagonal) {
      const unequalDiagonals = tr('В правильном многоугольнике диагонали между вершинами через одну равны.');
      const conclusion = parallelepiped
        ? tr('Две выписанные диагонали различны, поэтому выбранное основание не является правильным.')
        : tr('Две выписанные диагонали различны, поэтому основание и призма не являются правильными.');
      note = `${unequalDiagonals} ${conclusion}`;
    } else {
      const baseNote =
        base.length === 3
          ? tr('Три равные стороны образуют правильный треугольник.')
          : tr(
              'Стороны равны, и диагонали между вершинами через одну равны. По теореме косинусов углы при вершинах тоже равны, поэтому основание правильное.',
            );
      note = `${baseNote} ${
        right
          ? tr('Призма прямая с правильным основанием, значит, она правильная.')
          : tr('Призма наклонная, поэтому она не является правильной.')
      }`;
    }
    cues = [
      ...(compactTriangularPrism ? prismType.cues : [baseCues[0]]),
      ...(decisive ?? []).map(([u, v], index): Cue => ({
        kind: 'segment',
        from: vertices[u],
        to: vertices[v],
        color: index === 0 ? 'a' : 'b',
        label: labels[u].display + labels[v].display,
      })),
    ];
    if (compactTriangularPrism) {
      lines = [...prismType.lines, ...lines];
      note = `${prismType.note} ${note}`;
    }
  }

  const decided: SolutionStep = {
    id: 'kind-facts',
    title: compactTriangularPrism ? tr('Вид призмы') : prism ? tr('Правильность основания') : tr('Признаки вида'),
    lines,
    note: tr('{{0}} Многогранник {{1}} — {{2}}.', [note, region, label]),
    cues,
  };
  return {
    steps: [...(prism ? prismSteps : [hull]), decided],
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
  input: SolveInput,
): {
  kind: PolyhedronKindSolution;
  points: Pt[];
  name: string;
  coordinatePrelude: SolutionStep[] | undefined;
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
  const centred = centredOctahedron(order.positions, indexed);
  const centreName = freshPointName(input.allPoints ?? order.points, ['O', 'T']);
  const faceCentreKind = centred && coordinateBoxFaceCentreKind(input, order.points, indexed, called, centreName);
  if (faceCentreKind) return { kind: faceCentreKind, points: order.points, name: called, coordinatePrelude: [] };
  const box = centred ? boxFaceCentreCoordinates(input, order.points, centred, centreName) : undefined;
  const frame = centred ? undefined : tetrahedronDivisionKindCoordinates(input, order.points, faces);
  return {
    kind: polyhedronKindSteps(order.positions, indexed, labels, called, centred, centreName, box, coordinateSymbols(input.scale), frame),
    points: order.points,
    name: called,
    coordinatePrelude: box ? [box.step] : frame?.steps,
  };
}

/**
 * The points a polyhedron on points is read by: its own, in the order the teacher chose them.
 * Neither the storage order of the scene nor another point that happens to stand on a vertex
 * changes how its vertices are named and listed.
 */
export function polyhedronPoints(polyhedron: { refs: readonly string[] }, known: readonly Pt[] | undefined): Pt[] {
  return polyhedron.refs.flatMap((id) => known?.filter((point) => point.id === id) ?? []);
}
