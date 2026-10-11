import { tr } from '../i18n/messages';
/**
 * A library of polyhedra with parameters.
 *
 * All coordinates are computed exactly: for regular prisms and pyramids, tabulated cosine
 * values are taken, so an honest √3 appears in the vertex table rather than 1.7320508.
 * Regular n-gons with n = 3, 4, 6, 8, 12 are supported — exactly those for which the angle
 * 360°/n is a multiple of 15° and the coordinates can be written exactly.
 */

import { RAD_ZERO, type Rad, radAdd, radDiv, radFromRat, radMul, radMulRat, radNeg, radSign, radSqrtRat, radSub } from '../math/rad';
import { cosDeg, sinDeg } from '../math/parse';
import { rat } from '../math/rational';
import { type V3, v3, vAdd, vCentroid, vMid, vSub } from '../math/vec3';
import { radToPlain } from '../math/format';
import type { NewBody } from './types';

/** √n for a small integer n. */
function radSqrtInt(n: number): Rad {
  return radSqrtRat(rat(BigInt(n)));
}

const ONE_THIRD = radFromRat(rat(1n, 3n));
const HALF = radFromRat(rat(1n, 2n));

export type ChoiceParamDef = {
  key: string;
  label: string;
  kind: 'choice';
  default: string;
  options: { value: string; label: string; stated?: string }[];
  /**
   * A choice that is itself a given of the figure, stated in a generated statement:
   * 'equals' → «∠BAD = 60°», 'phrase' → “vertex A₁ is projected to the midpoint of AB” (`statedClause`).
   * Absent for a choice that only shapes the drawing (side count, coordinate origin).
   */
  given?: 'equals' | 'phrase';
  /**
   * 'labelled': the options are bare values (a side count) that mean nothing without the field's
   * name, so the figure's summary says «сторон в основании 4» and not a lone «4». The options of
   * every other choice read as words of their own («в центре основания»).
   */
  summary?: 'labelled';
};

export type ParamDef =
  | { key: string; label: string; kind: 'expr'; default: string; hint?: string }
  | ChoiceParamDef;

/** The label of a stored choice; the stored value itself only for an unknown option. */
export function choiceLabel(param: ChoiceParamDef, value: string): string {
  return param.options.find((option) => option.value === value)?.label ?? value;
}

/** Parameters a statement states, in declared order: every 'expr', and every choice with `given`. */
export function statedParams(template: TemplateDef): ParamDef[] {
  return template.params.filter((param) => param.kind === 'expr' || param.given !== undefined);
}

/** Lowercases the first letter only when the label opens with a Russian word (“Height” → «высота»; «AB» stays). */
export function lowerFirstWord(label: string): string {
  return /^(?:[А-ЯЁ][а-яё]|[A-Z][a-z])/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
}

/**
 * «AB = », «∠BAD = », “edge length = ”, “vertex A₁ is projected to ” — the words before
 * the value. The label stands in the middle of a sentence, so a label that is a common
 * noun loses its capital and a point-name label keeps its letters.
 */
export function statedPrefix(param: ParamDef): string {
  // A phrase is stated whole by `statedClause`, so there are no words to put before it.
  if (param.kind === 'choice' && param.given === 'phrase') return '';
  return `${lowerFirstWord(param.label)} = `;
}

/**
 * The whole sentence part a `given: 'phrase'` choice states: «вершина A₁ проектируется в
 * середину AB», and for an option that has its own wording (`stated`) that wording instead,
 * because some options read better as another sentence than as the label's accusative
 * («боковое ребро AA₁ перпендикулярно плоскости основания» over «…проектируется в вершину A»).
 */
export function statedClause(param: ChoiceParamDef, value: string): string {
  const option = param.options.find((candidate) => candidate.value === value);
  return option?.stated ?? `${lowerFirstWord(param.label)} ${choiceLabel(param, value)}`;
}

/**
 * What a `{given:key}` reference of a statement stands for: the whole clause of a phrase choice,
 * and for any other choice the prefix and the label the parameter is stated with elsewhere —
 * «∠BAC = 90°». The task-book card and the opened statement both ask here; one of them used to
 * drop the angle's name and the other its equals sign.
 */
export function statedGiven(param: ChoiceParamDef, value: string): string {
  return param.given === 'phrase' ? statedClause(param, value) : `${statedPrefix(param)}${choiceLabel(param, value)}`;
}

/**
 * A point a template supplies. Vertices go into the convex hull and become the
 * polyhedron; auxiliary ones do not — the centre of a cylinder's base is not a vertex
 * of anything, and letting it into the hull would invent a figure that is not there.
 */
export interface BuiltPoint {
  name: string;
  position: V3;
  role: 'vertex' | 'aux';
}

/**
 * A template supplies points and, for a round solid, the body standing on them. Which
 * vertices share a face, and which pairs are edges, is still worked out from the
 * coordinates by the convex hull — the same way as for a figure typed in by hand.
 *
 * Bodies here refer to their points by name; names become identifiers when the scene is
 * built, and `sceneFromTemplate` rewrites the references then.
 */
export interface BuiltFigure {
  points: BuiltPoint[];
  bodies?: NewBody[];
}

function vertices(names: readonly string[], positions: readonly V3[]): BuiltPoint[] {
  return positions.map((position, index) => ({ name: names[index], position, role: 'vertex' as const }));
}

export interface BuildContext {
  /** The value of a numeric parameter. */
  value(key: string): Rad;
  /** The chosen option of a switch parameter. */
  choice(key: string): string;
}

export interface TemplateDef {
  id: string;
  title: string;
  /** The picker's group heading (interface text, never stored). */
  group: string;
  note: string;
  params: ParamDef[];
  build(ctx: BuildContext): BuiltFigure;
}

/** I and J are not used: they are easily confused with the digit one. */
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K', 'L', 'M', 'N'];

export const SUPPORTED_NGONS = [3, 4, 6, 8, 12];

const ORIGIN_PARAM: ParamDef = {
  key: 'origin',
  label: tr("Начало координат"),
  kind: 'choice',
  default: 'vertex',
  options: [
    { value: 'vertex', label: tr("в вершине A") },
    { value: 'center', label: tr("в центре основания") },
  ],
};

function ngonParam(): ParamDef {
  return {
    key: 'n',
    label: tr("Сторон в основании"),
    kind: 'choice',
    default: '4',
    summary: 'labelled',
    options: SUPPORTED_NGONS.map((n) => ({ value: String(n), label: `${n}` })),
  };
}

function requirePositive(x: Rad, label: string): Rad {
  if (radSign(x) <= 0) throw new Error(tr("{{0}}: нужно положительное число", [label]));
  return x;
}

function zero(): Rad {
  return RAD_ZERO;
}

/**
 * A regular n-gon in the plane Oxy: vertex A at the origin, side AB along the Ox axis,
 * traversed counter-clockwise.
 */
function regularPolygon(n: number, side: Rad): V3[] {
  if (!SUPPORTED_NGONS.includes(n)) {
    throw new Error(tr("Правильный {{0}}-угольник нельзя задать точными координатами", [n]));
  }
  const exterior = 360 / n;
  const points: V3[] = [v3(zero(), zero(), zero())];
  let x = zero();
  let y = zero();
  for (let k = 1; k < n; k += 1) {
    const angle = rat(BigInt(exterior * (k - 1)));
    x = radAdd(x, radMul(side, cosDeg(angle)));
    y = radAdd(y, radMul(side, sinDeg(angle)));
    points.push(v3(x, y, zero()));
  }
  return points;
}

function shiftToOrigin(points: V3[], mode: string, base: V3[]): V3[] {
  if (mode !== 'center') return points;
  const center = vCentroid(base);
  return points.map((p) => vSub(p, center));
}

function boxFigure(a: Rad, b: Rad, c: Rad): BuiltFigure {
  const o = zero();
  const base: V3[] = [v3(o, o, o), v3(a, o, o), v3(a, b, o), v3(o, b, o)];
  const top = base.map((p) => vAdd(p, v3(o, o, c)));
  const names = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
  return { points: vertices(names, [...base, ...top]) };
}

/**
 * A round body as a template: the points of the axis and the body standing on them.
 *
 * There is no polyhedron in such a scene at all, and that is not an oversight: a cylinder
 * has no vertices, and inventing them for the sake of a non-empty hull would draw a figure
 * that does not exist.
 */
function roundFigure(names: readonly string[], positions: readonly V3[], body: NewBody): BuiltFigure {
  return {
    points: positions.map((position, index) => ({ name: names[index], position, role: 'aux' as const })),
    bodies: [body],
  };
}

/**
 * Angles between the two given base sides. cos and sin of these lie in the radical
 * field, so every coordinate stays exact (D-003). The angle is a choice, not a second
 * symbolic parameter (D-004): the problem variants vary lengths only.
 */
export const BASE_ANGLES = ['30', '45', '60', '90', '120', '135', '150'];

/**
 * Where the top vertex projects, by the base kind. Each option is a sentence a statement
 * can state, which is why this is a closed list and not a free shift. Labels are
 * accusative: they read after «проектируется в». The option that puts the top vertex over
 * the base vertex A also carries the sentence a teacher writes for it, the edge
 * perpendicular to the base (`stated`).
 */
export function parallelogramFeet(stated: string) {
  return [
    { value: 'A', label: tr("вершину A"), stated },
    { value: 'mid-AB', label: tr("середину AB") },
    { value: 'mid-AD', label: tr("середину AD") },
    { value: 'center', label: tr("точку пересечения диагоналей ABCD") },
  ];
}

export function triangleFeet(stated: string) {
  return [
    { value: 'A', label: tr("вершину A"), stated },
    { value: 'mid-AB', label: tr("середину AB") },
    { value: 'mid-AC', label: tr("середину AC") },
    { value: 'centroid', label: tr("точку пересечения медиан треугольника ABC") },
    { value: 'circumcenter', label: tr("центр окружности, описанной около треугольника ABC") },
  ];
}

interface GeneralBodySpec {
  id: string;
  title: string;
  group: string;
  note: string;
  base: 'parallelogram' | 'triangle';
  /** The top vertex the projection is stated for: «Вершина A₁ проектируется в». */
  topVertex: string;
  /** What «the top vertex projects into A» says as a sentence: the edge from A is perpendicular to the base. */
  perpendicular: string;
  /** Side labels: «AB / AD» over a parallelogram, «AB / AC» over a triangle. */
  sideB: string;
  angleLabel: string;
  shape: 'prism' | 'pyramid';
  names: string[];
  defaultH: string;
  defaultFoot: string;
}

function generalBodyParams(spec: GeneralBodySpec): ParamDef[] {
  const parallelogram = spec.base === 'parallelogram';
  return [
    { key: 'a', label: 'AB', kind: 'expr', default: '4' },
    { key: 'b', label: spec.sideB, kind: 'expr', default: '3' },
    { key: 'angle', label: spec.angleLabel, kind: 'choice', default: '60', given: 'equals', options: BASE_ANGLES.map((value) => ({ value, label: `${value}°` })) },
    { key: 'h', label: tr("Высота"), kind: 'expr', default: spec.defaultH },
    {
      key: 'foot',
      label: tr("Вершина {{0}} проектируется в", [spec.topVertex]),
      kind: 'choice',
      default: spec.defaultFoot,
      given: 'phrase',
      options: parallelogram ? parallelogramFeet(spec.perpendicular) : triangleFeet(spec.perpendicular),
    },
  ];
}

/** The base ring counter-clockwise from A = (0, 0, 0), AB along Ox, in the plane z = 0. */
function generalBase(base: 'parallelogram' | 'triangle', a: Rad, b: Rad, angle: string): V3[] {
  const o = zero();
  const cosine = cosDeg(rat(BigInt(angle)));
  const sine = sinDeg(rat(BigInt(angle)));
  const A = v3(o, o, o);
  const B = v3(a, o, o);
  const D = v3(radMul(b, cosine), radMul(b, sine), o);
  return base === 'triangle' ? [A, B, D] : [A, B, vAdd(B, D), D];
}

/** The foot of the top vertex in the base plane, by its stored code. */
function generalFoot(ring: readonly V3[], code: string, a: Rad, b: Rad, angle: string): V3 {
  const [A, B] = ring;
  const last = ring[ring.length - 1];
  switch (code) {
    case 'A':
      return A;
    case 'mid-AB':
      return vMid(A, B);
    // The last ring vertex is the second given side's end: D over a parallelogram, C over a triangle.
    case 'mid-AD':
    case 'mid-AC':
      return vMid(A, last);
    case 'center':
      return vMid(A, ring[2]);
    case 'centroid':
      return vCentroid(ring);
    case 'circumcenter': {
      // y = (C.x² + C.y² − a·C.x) / (2·C.y) with C = (b·cos, b·sin), which is (b − a·cos) / (2·sin).
      const cosine = cosDeg(rat(BigInt(angle)));
      const sine = sinDeg(rat(BigInt(angle)));
      const y = radDiv(radSub(b, radMul(a, cosine)), radMulRat(sine, rat(2n)));
      if (y === null) throw new Error(tr("Центр описанной окружности не выражается точно"));
      return v3(radMulRat(a, rat(1n, 2n)), y, zero());
    }
    default:
      throw new Error(tr("Неизвестная точка проекции: {{0}}", [code]));
  }
}

function generalBodyTemplate(spec: GeneralBodySpec): TemplateDef {
  return {
    id: spec.id,
    title: spec.title,
    group: spec.group,
    note: spec.note,
    params: generalBodyParams(spec),
    build: (ctx) => {
      const a = requirePositive(ctx.value('a'), tr("Ребро AB"));
      const b = requirePositive(ctx.value('b'), tr("Ребро {{0}}", [spec.sideB]));
      const h = requirePositive(ctx.value('h'), tr("Высота"));
      const angle = ctx.choice('angle');
      const ring = generalBase(spec.base, a, b, angle);
      const foot = generalFoot(ring, ctx.choice('foot'), a, b, angle);
      // The order is load-bearing: `figureParallels.ts` and `SchoolProof` index the base
      // ring first and the top ring (or the apex) after it.
      if (spec.shape === 'prism') {
        const shift = v3(foot.x, foot.y, h);
        return { points: vertices(spec.names, [...ring, ...ring.map((p) => vAdd(p, shift))]) };
      }
      return { points: vertices(spec.names, [...ring, vAdd(foot, v3(zero(), zero(), h))]) };
    },
  };
}

const GENERAL_BODIES: Record<string, TemplateDef> = Object.fromEntries(
  ([
    {
      id: 'parallelepiped', title: tr("Параллелепипед"), group: tr("Призмы и параллелепипеды"),
      note: tr("ABCDA₁B₁C₁D₁, в основании параллелограмм ABCD. Если A₁ проектируется в вершину A, параллелепипед прямой."),
      base: 'parallelogram', topVertex: 'A₁', perpendicular: tr("боковое ребро AA₁ перпендикулярно плоскости основания"), sideB: 'AD', angleLabel: '∠BAD', shape: 'prism',
      names: ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'], defaultH: '4', defaultFoot: 'mid-AB',
    },
    {
      id: 'general-prism', title: tr("Произвольная треугольная призма"), group: tr("Призмы и параллелепипеды"),
      note: tr("ABCA₁B₁C₁, основание задано сторонами AB, AC и углом между ними. Если A₁ проектируется в вершину A, призма прямая."),
      base: 'triangle', topVertex: 'A₁', perpendicular: tr("боковое ребро AA₁ перпендикулярно плоскости основания"), sideB: 'AC', angleLabel: '∠BAC', shape: 'prism',
      names: ['A', 'B', 'C', 'A1', 'B1', 'C1'], defaultH: '5', defaultFoot: 'mid-AB',
    },
    {
      id: 'parallelogram-pyramid', title: tr("Пирамида с параллелограммом в основании"), group: tr("Пирамиды и тетраэдры"),
      note: tr("SABCD, в основании параллелограмм ABCD, S — над выбранной точкой основания."),
      base: 'parallelogram', topVertex: 'S', perpendicular: tr("боковое ребро SA перпендикулярно плоскости основания"), sideB: 'AD', angleLabel: '∠BAD', shape: 'pyramid',
      names: ['A', 'B', 'C', 'D', 'S'], defaultH: '4', defaultFoot: 'center',
    },
    {
      id: 'general-triangular-pyramid', title: tr("Произвольная треугольная пирамида"), group: tr("Пирамиды и тетраэдры"),
      note: tr("SABC, основание задано сторонами AB, AC и углом между ними."),
      base: 'triangle', topVertex: 'S', perpendicular: tr("боковое ребро SA перпендикулярно плоскости основания"), sideB: 'AC', angleLabel: '∠BAC', shape: 'pyramid',
      names: ['A', 'B', 'C', 'S'], defaultH: '4', defaultFoot: 'centroid',
    },
    {
      id: 'general-tetrahedron', title: tr("Произвольный тетраэдр"), group: tr("Пирамиды и тетраэдры"),
      note: tr("ABCD, грань ABC задана сторонами AB, AC и углом между ними, вершина D — над выбранной точкой этой грани."),
      base: 'triangle', topVertex: 'D', perpendicular: tr("ребро DA перпендикулярно плоскости ABC"), sideB: 'AC', angleLabel: '∠BAC', shape: 'pyramid',
      names: ['A', 'B', 'C', 'D'], defaultH: '4', defaultFoot: 'centroid',
    },
  ] as GeneralBodySpec[]).map((spec) => [spec.id, generalBodyTemplate(spec)]),
);

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'cube',
    title: tr("Куб"),
    group: tr("Призмы и параллелепипеды"),
    note: tr("ABCDA₁B₁C₁D₁, вершина A в начале координат"),
    params: [{ key: 'a', label: tr("Длина ребра"), kind: 'expr', default: '4' }],
    build: (ctx) => {
      const a = requirePositive(ctx.value('a'), tr("Длина ребра"));
      return boxFigure(a, a, a);
    },
  },
  {
    id: 'box',
    title: tr("Прямоугольный параллелепипед"),
    group: tr("Призмы и параллелепипеды"),
    note: 'AB = a, AD = b, AA₁ = c',
    params: [
      { key: 'a', label: 'AB', kind: 'expr', default: '4' },
      { key: 'b', label: 'AD', kind: 'expr', default: '3' },
      { key: 'c', label: 'AA₁', kind: 'expr', default: '5' },
    ],
    build: (ctx) =>
      boxFigure(
        requirePositive(ctx.value('a'), tr("Ребро AB")),
        requirePositive(ctx.value('b'), tr("Ребро AD")),
        requirePositive(ctx.value('c'), tr("Ребро AA₁")),
      ),
  },
  GENERAL_BODIES['parallelepiped'],
  {
    id: 'prism',
    title: tr("Правильная призма"),
    group: tr("Призмы и параллелепипеды"),
    note: tr("Сторона основания a, боковое ребро h"),
    params: [
      ngonParam(),
      { key: 'a', label: tr("Сторона основания"), kind: 'expr', default: '2' },
      { key: 'h', label: tr("Боковое ребро"), kind: 'expr', default: '5' },
      ORIGIN_PARAM,
    ],
    build: (ctx) => {
      const n = Number(ctx.choice('n'));
      const a = requirePositive(ctx.value('a'), tr("Сторона основания"));
      const h = requirePositive(ctx.value('h'), tr("Боковое ребро"));
      const base = regularPolygon(n, a);
      const top = base.map((p) => vAdd(p, v3(zero(), zero(), h)));
      const positions = shiftToOrigin([...base, ...top], ctx.choice('origin'), base);
      const names = [
        ...LETTERS.slice(0, n),
        ...LETTERS.slice(0, n).map((letter) => `${letter}1`),
      ];
      return { points: vertices(names, positions) };
    },
  },
  GENERAL_BODIES['general-prism'],
  {
    id: 'pyramid',
    title: tr("Правильная пирамида"),
    group: tr("Пирамиды и тетраэдры"),
    note: tr("Основание — правильный n-угольник, вершина S над его центром"),
    params: [
      ngonParam(),
      { key: 'a', label: tr("Сторона основания"), kind: 'expr', default: '2' },
      { key: 'h', label: tr("Высота"), kind: 'expr', default: '4' },
      { ...ORIGIN_PARAM, default: 'center' },
    ],
    build: (ctx) => {
      const n = Number(ctx.choice('n'));
      const a = requirePositive(ctx.value('a'), tr("Сторона основания"));
      const h = requirePositive(ctx.value('h'), tr("Высота"));
      const base = regularPolygon(n, a);
      const apex = vAdd(vCentroid(base), v3(zero(), zero(), h));
      const positions = shiftToOrigin([...base, apex], ctx.choice('origin'), base);
      const names = [...LETTERS.slice(0, n), 'S'];
      return { points: vertices(names, positions) };
    },
  },
  GENERAL_BODIES['parallelogram-pyramid'],
  GENERAL_BODIES['general-triangular-pyramid'],
  {
    id: 'tetrahedron',
    title: tr("Правильный тетраэдр"),
    group: tr("Пирамиды и тетраэдры"),
    note: tr("ABCD, все рёбра равны a"),
    params: [{ key: 'a', label: tr("Длина ребра"), kind: 'expr', default: '4' }],
    build: (ctx) => {
      const a = requirePositive(ctx.value('a'), tr("Длина ребра"));
      const base = regularPolygon(3, a);
      // The height of a regular tetrahedron: h = a√6/3.
      const height = radMul(a, radMul(radSqrtInt(6), ONE_THIRD));
      const apex = vAdd(vCentroid(base), v3(zero(), zero(), height));
      return { points: vertices(['A', 'B', 'C', 'D'], [...base, apex]) };
    },
  },
  GENERAL_BODIES['general-tetrahedron'],
  {
    id: 'octahedron',
    title: tr("Правильный октаэдр"),
    group: tr("Другие многогранники"),
    note: tr("Две пирамиды SABCD и S₁ABCD с общим квадратом ABCD"),
    params: [{ key: 'a', label: tr("Длина ребра"), kind: 'expr', default: '2' }],
    build: (ctx) => {
      const a = requirePositive(ctx.value('a'), tr("Длина ребра"));
      // The half-diagonal of a square: r = a√2/2, so |AB| = r√2 = a.
      const r = radMul(a, radMul(radSqrtInt(2), HALF));
      const o = zero();
      const positions: V3[] = [
        v3(r, o, o),
        v3(o, r, o),
        v3(radNeg(r), o, o),
        v3(o, radNeg(r), o),
        v3(o, o, r),
        v3(o, o, radNeg(r)),
      ];
      return { points: vertices(['A', 'B', 'C', 'D', 'S', 'S1'], positions) };
    },
  },
  {
    id: 'cylinder',
    title: tr("Цилиндр"),
    group: tr("Круглые тела"),
    note: tr("Основания с центрами O и O₁, радиус r"),
    params: [
      { key: 'r', label: tr("Радиус основания"), kind: 'expr', default: '2' },
      { key: 'h', label: tr("Высота"), kind: 'expr', default: '5' },
    ],
    build: (ctx) => {
      const r = requirePositive(ctx.value('r'), tr("Радиус основания"));
      const h = requirePositive(ctx.value('h'), tr("Высота"));
      return roundFigure(
        ['O', 'O1'],
        [v3(zero(), zero(), zero()), v3(zero(), zero(), h)],
        { kind: 'cylinder', base: 'O', top: 'O1', radius: { kind: 'expr', value: radToPlain(r) } },
      );
    },
  },
  {
    id: 'cone',
    title: tr("Конус"),
    group: tr("Круглые тела"),
    note: tr("Основание с центром O, вершина S, радиус r"),
    params: [
      { key: 'r', label: tr("Радиус основания"), kind: 'expr', default: '2' },
      { key: 'h', label: tr("Высота"), kind: 'expr', default: '5' },
    ],
    build: (ctx) => {
      const r = requirePositive(ctx.value('r'), tr("Радиус основания"));
      const h = requirePositive(ctx.value('h'), tr("Высота"));
      return roundFigure(
        ['O', 'S'],
        [v3(zero(), zero(), zero()), v3(zero(), zero(), h)],
        { kind: 'cone', base: 'O', apex: 'S', radius: { kind: 'expr', value: radToPlain(r) } },
      );
    },
  },
  {
    id: 'sphere',
    title: tr("Шар"),
    group: tr("Круглые тела"),
    note: tr("Центр O, радиус R"),
    params: [{ key: 'r', label: tr("Радиус"), kind: 'expr', default: '3' }],
    build: (ctx) => {
      const r = requirePositive(ctx.value('r'), tr("Радиус"));
      return roundFigure(
        ['O'],
        [v3(zero(), zero(), zero())],
        { kind: 'sphere', center: 'O', radius: { kind: 'expr', value: radToPlain(r) } },
      );
    },
  },
  {
    id: 'empty',
    title: tr("Пустая сцена"),
    group: tr("Своя фигура"),
    note: tr("Ввести координаты вершин вручную"),
    params: [],
    build: () => ({ points: [] }),
  },
];

export function getTemplate(id: string): TemplateDef | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export function defaultParams(template: TemplateDef): Record<string, string> {
  const params: Record<string, string> = {};
  for (const p of template.params) params[p.key] = p.default;
  return params;
}
