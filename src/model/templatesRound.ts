/** Exact circular solids defined by the school dimensions actually supplied. */
import { tr } from '../i18n/messages';
import { v3 } from '../math/vec3';
import { radToPlain } from '../math/format';
import { cosDeg, sinDeg } from '../math/parse';
import { RAD_ONE, type Rad, radAdd, radEq, radFromInt, radMul, radMulRat, radSign, radSqrt, radSub } from '../math/rad';
import { rat } from '../math/rational';
import type { BuildContext, ParamDef, TemplateDef } from './templateParams';
import { divideOrRefuse, requirePositive, sqrtPositive, zero, roundFigure } from './templateGeometry';

const INCLINATIONS = ['15', '30', '45', '60', '75'];

function radiusParams(sphere = false): ParamDef[] {
  return [
    {
      key: 'radiusMode',
      label: sphere ? tr('Шар задан') : tr('Основание задано'),
      kind: 'choice',
      role: 'givens',
      default: 'radius',
      options: [
        { value: 'radius', label: tr('радиусом') },
        { value: 'diameter', label: tr('диаметром') },
      ],
    },
    {
      key: 'r',
      label: sphere ? tr('Радиус') : tr('Радиус основания'),
      kind: 'expr',
      default: sphere ? '3' : '2',
      when: { radiusMode: ['radius'] },
    },
    {
      key: 'diameter',
      label: sphere ? tr('Диаметр') : tr('Диаметр основания'),
      kind: 'expr',
      default: sphere ? '6' : '4',
      when: { radiusMode: ['diameter'] },
    },
  ];
}

function radius(ctx: BuildContext): Rad {
  return ctx.choice('radiusMode') === 'diameter'
    ? radMulRat(requirePositive(ctx.value('diameter'), tr('Диаметр')), rat(1n, 2n))
    : requirePositive(ctx.value('r'), tr('Радиус'));
}

function roundDimensions(ctx: BuildContext, cone: boolean): Record<string, Rad> {
  const r = radius(ctx),
    mode = ctx.choice('heightMode');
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
  const { r, h } = roundDimensions(ctx, cone);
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
      ...radiusParams(),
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
      ...radiusParams(),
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
        ],
      },
      { key: 'h', label: tr('Высота'), kind: 'expr', default: '5', when: { heightMode: ['height'] } },
      { key: 'slantHeight', label: tr('Образующая'), kind: 'expr', default: 'sqrt(29)', when: { heightMode: ['slant'] } },
      {
        key: 'slantInclination',
        label: tr('Угол образующей с основанием'),
        kind: 'choice',
        default: '45',
        given: 'equals',
        when: { heightMode: ['inclination'] },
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
    params: radiusParams(true),
    resolveDimensions: (ctx) => ({ r: radius(ctx) }),
    deriveInput: (key, ctx) => (key === 'r' ? radius(ctx) : key === 'diameter' ? radMulRat(radius(ctx), rat(2n)) : null),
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
