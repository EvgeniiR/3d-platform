/** Exact circular solids defined by the school dimensions actually supplied. */
import { tr } from '../i18n/messages';
import { exactCubeRoot } from '../math/cubeRoot';
import { v3 } from '../math/vec3';
import { radToPlain } from '../math/format';
import { cosDeg, sinDeg } from '../math/parse';
import { RAD_ONE, type Rad, radAdd, radEq, radFromInt, radMul, radMulRat, radSign, radSqrt, radSquare, radSub } from '../math/rad';
import { rat } from '../math/rational';
import type { BuildContext, ParamDef, TemplateDef } from './templateParams';
import { divideOrRefuse, requirePositive, sqrtPositive, zero, roundFigure } from './templateGeometry';

const INCLINATIONS = ['15', '30', '45', '60', '75'];

const CONE_RADIUS_HEIGHT_MODES = ['height', 'slant', 'inclination'];

export function coneRadiusFromSlant(mode: string | undefined): boolean {
  return mode === 'slant-angle' || mode === 'height-slant';
}

function radiusParams(kind: 'cylinder' | 'cone' | 'sphere'): ParamDef[] {
  const sphere = kind === 'sphere';
  const height: Record<string, readonly string[]> = kind === 'cone' ? { heightMode: CONE_RADIUS_HEIGHT_MODES } : {};
  return [
    {
      key: 'radiusMode',
      label: sphere ? tr('Шар задан') : tr('Основание задано'),
      kind: 'choice',
      role: 'givens',
      default: 'radius',
      when: height,
      options: [
        { value: 'radius', label: tr('радиусом') },
        { value: 'diameter', label: tr('диаметром') },
        ...(sphere ? [{ value: 'volume', label: tr('объёмом') }] : []),
      ],
    },
    {
      key: 'r',
      label: sphere ? tr('Радиус') : tr('Радиус основания'),
      kind: 'expr',
      default: sphere ? '3' : '2',
      when: { ...height, radiusMode: ['radius'] },
    },
    {
      key: 'diameter',
      label: sphere ? tr('Диаметр') : tr('Диаметр основания'),
      kind: 'expr',
      default: sphere ? '6' : '4',
      when: { ...height, radiusMode: ['diameter'] },
    },
    ...(sphere
      ? [
          {
            key: 'volumeFactor',
            label: tr('Коэффициент при π в объёме'),
            kind: 'expr' as const,
            dimensionPower: 3 as const,
            default: '36',
            when: { radiusMode: ['volume'] },
          },
        ]
      : []),
  ];
}

function radius(ctx: BuildContext): Rad {
  const mode = ctx.choice('radiusMode');
  if (mode === 'diameter') return radMulRat(requirePositive(ctx.value('diameter'), tr('Диаметр')), rat(1n, 2n));
  if (mode === 'volume') {
    const factor = requirePositive(ctx.value('volumeFactor'), tr('Коэффициент при π в объёме'));
    const root = exactCubeRoot(radMulRat(factor, rat(3n, 4n)));
    if (root === null) throw Error(tr('По этому объёму радиус шара нельзя выразить в поддерживаемом точном виде.'));
    return root;
  }
  return requirePositive(ctx.value('r'), tr('Радиус'));
}

function roundDimensions(ctx: BuildContext, cone: boolean): Record<string, Rad> {
  const mode = ctx.choice('heightMode');
  if (mode === 'slant-angle') {
    const l = requirePositive(ctx.value('slantHeight'), tr('Образующая'));
    const angle = rat(BigInt(ctx.choice('slantInclination')));
    return { r: radMul(l, cosDeg(angle)), h: radMul(l, sinDeg(angle)), l };
  }
  if (mode === 'height-slant') {
    const h = requirePositive(ctx.value('h'), tr('Высота'));
    const l = requirePositive(ctx.value('slantHeight'), tr('Образующая'));
    const ratio = divideOrRefuse(l, h, tr('Радиус основания'));
    return { r: radMul(h, sqrtPositive(radSub(radSquare(ratio), RAD_ONE), tr('Радиус основания'))), h, l };
  }
  const r = radius(ctx);
  if (mode === 'height') return { r, h: requirePositive(ctx.value('h'), tr('Высота')) };
  if (mode === 'inclination') {
    const angle = rat(BigInt(ctx.choice('slantInclination')));
    return { r, h: radMul(r, divideOrRefuse(sinDeg(angle), cosDeg(angle), tr('Высота'))) };
  }
  const key = cone ? 'slantHeight' : 'axialDiagonal';
  const given = requirePositive(ctx.value(key), cone ? tr('Образующая') : tr('Диагональ осевого сечения'));
  const normalized = divideOrRefuse(given, r, tr('Высота'));
  const h = radMul(r, sqrtPositive(radSub(radMul(normalized, normalized), cone ? RAD_ONE : radFromInt(4)), tr('Высота')));
  return { r, h, ...(cone ? { l: given } : {}) };
}

function roundInput(key: string, ctx: BuildContext, cone: boolean): Rad | null {
  const { r, h, l } = roundDimensions(ctx, cone);
  if (key === 'slantHeight' && l !== undefined) return l;
  if (key === 'r') return r;
  if (key === 'diameter') return radMulRat(r, rat(2n));
  if (key === 'h') return h;
  if (key === 'slantHeight' || key === 'axialDiagonal') {
    const ratio = divideOrRefuse(h, r, tr('Высота'));
    const normalized = radSqrt(radAdd(radMul(ratio, ratio), key === 'slantHeight' ? RAD_ONE : radFromInt(4)));
    return normalized === null ? null : radMul(r, normalized);
  }
  return null;
}

/** The radii and the height of a frustum of a cone; the upper radius is the smaller one. */
function frustumDimensions(ctx: BuildContext): Record<string, Rad> {
  const r = requirePositive(ctx.value('r'), tr('Радиус нижнего основания'));
  const r2 = requirePositive(ctx.value('r2'), tr('Радиус верхнего основания'));
  if (radSign(radSub(r, r2)) <= 0)
    throw new Error(tr('Радиус верхнего основания должен быть меньше радиуса нижнего: иначе фигура не является усечённым конусом.'));
  return { r, r2, h: requirePositive(ctx.value('h'), tr('Высота')) };
}

export const ROUND_TEMPLATES: TemplateDef[] = [
  {
    id: 'cylinder',
    title: tr('Цилиндр'),
    group: tr('Круглые тела'),
    note: tr('Основания с центрами O и O₁, радиус r'),
    noteFor: (name) => tr('Основания с центрами {{0}} и {{1}}, радиус r', [name('O'), name('O1')]),
    params: [
      ...radiusParams('cylinder'),
      {
        key: 'heightMode',
        label: tr('Высота определяется'),
        kind: 'choice',
        role: 'givens',
        default: 'height',
        options: [
          { value: 'height', label: tr('заданной высотой') },
          { value: 'axial-diagonal', label: tr('диагональю осевого сечения') },
        ],
      },
      { key: 'h', label: tr('Высота'), kind: 'expr', default: '5', when: { heightMode: ['height'] } },
      {
        key: 'axialDiagonal',
        label: tr('Диагональ осевого сечения'),
        kind: 'expr',
        default: 'sqrt(41)',
        when: { heightMode: ['axial-diagonal'] },
      },
    ],
    resolveDimensions: (ctx) => roundDimensions(ctx, false),
    deriveInput: (key, ctx) => roundInput(key, ctx, false),
    build: (ctx) => {
      const { r, h } = roundDimensions(ctx, false);
      return roundFigure(['O', 'O1'], [v3(zero(), zero(), zero()), v3(zero(), zero(), h)], {
        kind: 'cylinder',
        base: 'O',
        top: 'O1',
        radius: { kind: 'expr', value: radToPlain(r) },
      });
    },
  },
  {
    id: 'cone',
    title: tr('Конус'),
    group: tr('Круглые тела'),
    note: tr('Основание с центром O, вершина S, радиус r'),
    noteFor: (name) => tr('Основание с центром {{0}}, вершина {{1}}, радиус r', [name('O'), name('S')]),
    params: [
      ...radiusParams('cone'),
      {
        key: 'heightMode',
        label: tr('Высота определяется'),
        kind: 'choice',
        role: 'givens',
        default: 'height',
        options: [
          { value: 'height', label: tr('заданной высотой') },
          { value: 'slant', label: tr('образующей') },
          { value: 'inclination', label: tr('наклоном образующей') },
          { value: 'slant-angle', label: tr('образующей и её наклоном') },
          { value: 'height-slant', label: tr('высотой и образующей') },
        ],
      },
      { key: 'h', label: tr('Высота'), kind: 'expr', default: '5', when: { heightMode: ['height', 'height-slant'] } },
      {
        key: 'slantHeight',
        label: tr('Образующая'),
        kind: 'expr',
        default: 'sqrt(29)',
        when: { heightMode: ['slant', 'slant-angle', 'height-slant'] },
      },
      {
        key: 'slantInclination',
        label: tr('Угол образующей с основанием'),
        kind: 'choice',
        default: '45',
        given: 'equals',
        when: { heightMode: ['inclination', 'slant-angle'] },
        options: INCLINATIONS.map((value) => ({ value, label: `${value}°` })),
      },
    ],
    resolveDimensions: (ctx) => roundDimensions(ctx, true),
    deriveInput: (key, ctx) => roundInput(key, ctx, true),
    deriveChoice: (key, ctx) => {
      if (key !== 'slantInclination') return null;
      const { r, h } = roundDimensions(ctx, true);
      return (
        INCLINATIONS.find((value) => {
          const angle = rat(BigInt(value));
          return radEq(radMul(h, cosDeg(angle)), radMul(r, sinDeg(angle)));
        }) ?? null
      );
    },
    build: (ctx) => {
      const { r, h } = roundDimensions(ctx, true);
      return roundFigure(['O', 'S'], [v3(zero(), zero(), zero()), v3(zero(), zero(), h)], {
        kind: 'cone',
        base: 'O',
        apex: 'S',
        radius: { kind: 'expr', value: radToPlain(r) },
      });
    },
  },
  {
    id: 'frustum-cone',
    title: tr('Усечённый конус'),
    group: tr('Круглые тела'),
    note: tr('Основания с центрами O и O₁, радиусы r и r₂'),
    noteFor: (name) => tr('Основания с центрами {{0}} и {{1}}, радиусы r и r₂', [name('O'), name('O1')]),
    params: [
      { key: 'r', label: tr('Радиус нижнего основания'), kind: 'expr', default: '4' },
      { key: 'r2', label: tr('Радиус верхнего основания'), kind: 'expr', default: '2' },
      { key: 'h', label: tr('Высота'), kind: 'expr', default: '4' },
    ],
    resolveDimensions: frustumDimensions,
    deriveInput: (key, ctx) => {
      const dimensions = frustumDimensions(ctx);
      return key in dimensions ? dimensions[key] : null;
    },
    build: (ctx) => {
      const { r, r2, h } = frustumDimensions(ctx);
      return roundFigure(['O', 'O1'], [v3(zero(), zero(), zero()), v3(zero(), zero(), h)], {
        kind: 'frustum',
        base: 'O',
        top: 'O1',
        radius: { kind: 'expr', value: radToPlain(r) },
        topRadius: { kind: 'expr', value: radToPlain(r2) },
      });
    },
  },
  {
    id: 'sphere',
    title: tr('Шар'),
    group: tr('Круглые тела'),
    note: tr('Центр O, радиус R'),
    noteFor: (name) => tr('Центр {{0}}, радиус R', [name('O')]),
    params: radiusParams('sphere'),
    resolveDimensions: (ctx) => ({ r: radius(ctx) }),
    deriveInput: (key, ctx) => {
      const r = radius(ctx);
      if (key === 'r') return r;
      if (key === 'diameter') return radMulRat(r, rat(2n));
      if (key === 'volumeFactor') return radMulRat(radMul(radSquare(r), r), rat(4n, 3n));
      return null;
    },
    build: (ctx) => {
      const r = radius(ctx);
      return roundFigure(['O'], [v3(zero(), zero(), zero())], {
        kind: 'sphere',
        center: 'O',
        radius: { kind: 'expr', value: radToPlain(r) },
      });
    },
  },
];
