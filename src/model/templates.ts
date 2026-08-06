/**
 * Библиотека многогранников с параметрами.
 *
 * Все координаты вычисляются точно: для правильных призм и пирамид берутся
 * табличные значения косинусов, поэтому в таблице вершин появляется честное √3,
 * а не 1,7320508. Поддерживаются правильные n-угольники с n = 3, 4, 6, 8, 12 —
 * ровно те, у которых угол 360°/n кратен 15° и координаты записываются точно.
 */

import { RAD_ZERO, type Rad, radAdd, radFromRat, radMul, radNeg, radSign, radSqrtRat } from '../math/rad';
import { cosDeg, sinDeg } from '../math/parse';
import { rat } from '../math/rational';
import { type V3, v3, vAdd, vCentroid, vSub } from '../math/vec3';

/** √n для небольшого целого n. */
function radSqrtInt(n: number): Rad {
  return radSqrtRat(rat(BigInt(n)));
}

const ONE_THIRD = radFromRat(rat(1n, 3n));
const HALF = radFromRat(rat(1n, 2n));

export type ParamDef =
  | { key: string; label: string; kind: 'expr'; default: string; hint?: string }
  | { key: string; label: string; kind: 'choice'; default: string; options: { value: string; label: string }[] };

export interface BuiltFigure {
  names: string[];
  positions: V3[];
  edges: [number, number][];
  faces: number[][];
}

export interface BuildContext {
  /** Значение числового параметра. */
  value(key: string): Rad;
  /** Выбранный вариант параметра-переключателя. */
  choice(key: string): string;
}

export interface TemplateDef {
  id: string;
  title: string;
  note: string;
  params: ParamDef[];
  build(ctx: BuildContext): BuiltFigure;
}

/** I и J не используются: их легко спутать с единицей. */
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K', 'L', 'M', 'N'];

export const SUPPORTED_NGONS = [3, 4, 6, 8, 12];

const ORIGIN_PARAM: ParamDef = {
  key: 'origin',
  label: 'Начало координат',
  kind: 'choice',
  default: 'vertex',
  options: [
    { value: 'vertex', label: 'в вершине A' },
    { value: 'center', label: 'в центре основания' },
  ],
};

function ngonParam(): ParamDef {
  return {
    key: 'n',
    label: 'Сторон в основании',
    kind: 'choice',
    default: '4',
    options: SUPPORTED_NGONS.map((n) => ({ value: String(n), label: `${n}` })),
  };
}

function requirePositive(x: Rad, label: string): Rad {
  if (radSign(x) <= 0) throw new Error(`${label} должно быть положительным числом`);
  return x;
}

function zero(): Rad {
  return RAD_ZERO;
}

/**
 * Правильный n-угольник в плоскости Oxy: вершина A в начале координат,
 * сторона AB направлена по оси Ox, обход против часовой стрелки.
 */
function regularPolygon(n: number, side: Rad): V3[] {
  if (!SUPPORTED_NGONS.includes(n)) {
    throw new Error(`Правильный ${n}-угольник нельзя задать точными координатами`);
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

function prismEdgesAndFaces(n: number): { edges: [number, number][]; faces: number[][] } {
  const edges: [number, number][] = [];
  const faces: number[][] = [];
  for (let k = 0; k < n; k += 1) {
    const next = (k + 1) % n;
    edges.push([k, next]);
    edges.push([n + k, n + next]);
    edges.push([k, n + k]);
    faces.push([k, next, n + next, n + k]);
  }
  faces.push(Array.from({ length: n }, (_, k) => k));
  faces.push(Array.from({ length: n }, (_, k) => n + (n - 1 - k)));
  return { edges, faces };
}

function pyramidEdgesAndFaces(n: number): { edges: [number, number][]; faces: number[][] } {
  const apex = n;
  const edges: [number, number][] = [];
  const faces: number[][] = [];
  for (let k = 0; k < n; k += 1) {
    const next = (k + 1) % n;
    edges.push([k, next]);
    edges.push([k, apex]);
    faces.push([k, next, apex]);
  }
  faces.push(Array.from({ length: n }, (_, k) => n - 1 - k));
  return { edges, faces };
}

function boxFigure(a: Rad, b: Rad, c: Rad): BuiltFigure {
  const o = zero();
  const base: V3[] = [v3(o, o, o), v3(a, o, o), v3(a, b, o), v3(o, b, o)];
  const top = base.map((p) => vAdd(p, v3(o, o, c)));
  const positions = [...base, ...top];
  const names = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
  const { edges, faces } = prismEdgesAndFaces(4);
  return { names, positions, edges, faces };
}

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'cube',
    title: 'Куб',
    note: 'ABCDA₁B₁C₁D₁, вершина A в начале координат',
    params: [{ key: 'a', label: 'Длина ребра', kind: 'expr', default: '4' }],
    build: (ctx) => {
      const a = requirePositive(ctx.value('a'), 'Длина ребра');
      return boxFigure(a, a, a);
    },
  },
  {
    id: 'box',
    title: 'Прямоугольный параллелепипед',
    note: 'AB = a, AD = b, AA₁ = c',
    params: [
      { key: 'a', label: 'AB', kind: 'expr', default: '4' },
      { key: 'b', label: 'AD', kind: 'expr', default: '3' },
      { key: 'c', label: 'AA₁', kind: 'expr', default: '5' },
    ],
    build: (ctx) =>
      boxFigure(
        requirePositive(ctx.value('a'), 'Ребро AB'),
        requirePositive(ctx.value('b'), 'Ребро AD'),
        requirePositive(ctx.value('c'), 'Ребро AA₁'),
      ),
  },
  {
    id: 'prism',
    title: 'Правильная призма',
    note: 'Сторона основания a, боковое ребро h',
    params: [
      ngonParam(),
      { key: 'a', label: 'Сторона основания', kind: 'expr', default: '2' },
      { key: 'h', label: 'Боковое ребро', kind: 'expr', default: '5' },
      ORIGIN_PARAM,
    ],
    build: (ctx) => {
      const n = Number(ctx.choice('n'));
      const a = requirePositive(ctx.value('a'), 'Сторона основания');
      const h = requirePositive(ctx.value('h'), 'Боковое ребро');
      const base = regularPolygon(n, a);
      const top = base.map((p) => vAdd(p, v3(zero(), zero(), h)));
      const positions = shiftToOrigin([...base, ...top], ctx.choice('origin'), base);
      const names = [
        ...LETTERS.slice(0, n),
        ...LETTERS.slice(0, n).map((letter) => `${letter}1`),
      ];
      const { edges, faces } = prismEdgesAndFaces(n);
      return { names, positions, edges, faces };
    },
  },
  {
    id: 'pyramid',
    title: 'Правильная пирамида',
    note: 'Основание — правильный n-угольник, вершина S над его центром',
    params: [
      ngonParam(),
      { key: 'a', label: 'Сторона основания', kind: 'expr', default: '2' },
      { key: 'h', label: 'Высота', kind: 'expr', default: '4' },
      { ...ORIGIN_PARAM, default: 'center' },
    ],
    build: (ctx) => {
      const n = Number(ctx.choice('n'));
      const a = requirePositive(ctx.value('a'), 'Сторона основания');
      const h = requirePositive(ctx.value('h'), 'Высота');
      const base = regularPolygon(n, a);
      const apex = vAdd(vCentroid(base), v3(zero(), zero(), h));
      const positions = shiftToOrigin([...base, apex], ctx.choice('origin'), base);
      const names = [...LETTERS.slice(0, n), 'S'];
      const { edges, faces } = pyramidEdgesAndFaces(n);
      return { names, positions, edges, faces };
    },
  },
  {
    id: 'tetrahedron',
    title: 'Правильный тетраэдр',
    note: 'ABCD, все рёбра равны a',
    params: [{ key: 'a', label: 'Длина ребра', kind: 'expr', default: '4' }],
    build: (ctx) => {
      const a = requirePositive(ctx.value('a'), 'Длина ребра');
      const base = regularPolygon(3, a);
      // Высота правильного тетраэдра: h = a√6/3.
      const height = radMul(a, radMul(radSqrtInt(6), ONE_THIRD));
      const apex = vAdd(vCentroid(base), v3(zero(), zero(), height));
      return {
        names: ['A', 'B', 'C', 'D'],
        positions: [...base, apex],
        edges: [
          [0, 1],
          [1, 2],
          [2, 0],
          [0, 3],
          [1, 3],
          [2, 3],
        ],
        faces: [
          [0, 2, 1],
          [0, 1, 3],
          [1, 2, 3],
          [2, 0, 3],
        ],
      };
    },
  },
  {
    id: 'octahedron',
    title: 'Правильный октаэдр',
    note: 'Две пирамиды SABCD и S₁ABCD с общим квадратом ABCD',
    params: [{ key: 'a', label: 'Длина ребра', kind: 'expr', default: '2' }],
    build: (ctx) => {
      const a = requirePositive(ctx.value('a'), 'Длина ребра');
      // Полудиагональ квадрата: r = a√2/2, тогда |AB| = r√2 = a.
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
      return {
        names: ['A', 'B', 'C', 'D', 'S', 'S1'],
        positions,
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [0, 4],
          [1, 4],
          [2, 4],
          [3, 4],
          [0, 5],
          [1, 5],
          [2, 5],
          [3, 5],
        ],
        faces: [
          [0, 1, 4],
          [1, 2, 4],
          [2, 3, 4],
          [3, 0, 4],
          [1, 0, 5],
          [2, 1, 5],
          [3, 2, 5],
          [0, 3, 5],
        ],
      };
    },
  },
  {
    id: 'empty',
    title: 'Пустая сцена',
    note: 'Ввести координаты вершин вручную',
    params: [],
    build: () => ({ names: [], positions: [], edges: [], faces: [] }),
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
