/** Inverse volume data select one missing canonical dimension of a regular convex figure. */
import { tr } from '../i18n/messages';
import { sinDeg } from '../math/parse';
import { exactCubeRoot } from '../math/cubeRoot';
import { RAD_ONE, radAdd, radSub, radFromInt, radMul, radMulRat, radSquare, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { vCentroid } from '../math/vec3';
import type { BuildContext, NativeName, ParamDef, TemplateDef } from './templateParams';
import { divideOrRefuse, radSqrtInt, regularPolygon, requirePositive, sqrtPositive } from './templateGeometry';

const TARGETS: Readonly<Record<string, readonly string[]>> = {
  cube: ['a'],
  box: ['a', 'b', 'c'],
  prism: ['a', 'h'],
  pyramid: ['a', 'h'],
  tetrahedron: ['a'],
  octahedron: ['a'],
  'trapezoid-prism': ['a', 'b', 'k', 'h'],
  parallelepiped: ['a', 'b', 'h'],
  'general-prism': ['a', 'b', 'h'],
  'parallelogram-pyramid': ['a', 'b', 'h'],
  'general-triangular-pyramid': ['a', 'b', 'h'],
  'general-tetrahedron': ['a', 'b', 'h'],
};
export function volumeDimensionKeys(id: string): readonly string[] {
  return TARGETS[id] ?? [];
}
/** V=k·a³ for the regular one-length figures; V=k·a²h for a regular prism or pyramid. */
export function templateVolumeCoefficient(id: string, n = 4, angle = '60'): Rad {
  if (id === 'box') return RAD_ONE;
  if (volumeDimensionKeys(id).includes('b')) {
    const triangle = id === 'general-prism' || id === 'general-triangular-pyramid' || id === 'general-tetrahedron';
    const pyramid = id !== 'parallelepiped' && id !== 'general-prism';
    return radMulRat(sinDeg(rat(BigInt(angle))), rat(1n, BigInt((triangle ? 2 : 1) * (pyramid ? 3 : 1))));
  }
  if (id === 'cube') return RAD_ONE;
  if (id === 'tetrahedron') return divideOrRefuse(radSqrtInt(2), radFromInt(12), tr('Объём'));
  if (id === 'octahedron') return radMulRat(radSqrtInt(2), rat(1n, 3n));
  const inradius = vCentroid(regularPolygon(n, RAD_ONE)).y;
  return radMulRat(inradius, rat(BigInt(n), id === 'pyramid' ? 6n : 2n));
}
function inverseVolumeDimensions(id: string, context: BuildContext, unknown: string): Record<string, Rad> {
  const volume = requirePositive(context.value('volume'), tr('Объём')),
    keys = volumeDimensionKeys(id),
    dimensions: Record<string, Rad> = {};
  if (!keys.includes(unknown)) throw Error(tr('Выберите один искомый размер фигуры.'));
  for (const key of keys) if (key !== unknown) dimensions[key] = requirePositive(context.value(key), tr('Размер {{0}}', [key]));
  if (id === 'trapezoid-prism') {
    const doubled = radMulRat(volume, rat(2n));
    if (unknown === 'a' || unknown === 'b') {
      const sum = divideOrRefuse(doubled, radMul(dimensions.k, dimensions.h), tr('Сумма оснований трапеции'));
      dimensions[unknown] = requirePositive(radSub(sum, dimensions[unknown === 'a' ? 'b' : 'a']), tr('Основание трапеции'));
    } else
      dimensions[unknown] = divideOrRefuse(
        doubled,
        radMul(radAdd(dimensions.a, dimensions.b), dimensions[unknown === 'k' ? 'h' : 'k']),
        tr('Высота'),
      );
  } else if (keys.includes('b')) {
    const coefficient = templateVolumeCoefficient(id, 4, id === 'box' ? '60' : context.choice('angle'));
    const product = keys.filter((key) => key !== unknown).reduce((value, key) => radMul(value, dimensions[key]), RAD_ONE);
    dimensions[unknown] = divideOrRefuse(volume, radMul(coefficient, product), tr('Искомое ребро'));
  } else {
    const coefficient = templateVolumeCoefficient(id, id === 'prism' || id === 'pyramid' ? Number(context.choice('n')) : 4);
    if (keys.length === 1) {
      const cube = divideOrRefuse(volume, coefficient, tr('Длина ребра')),
        root = exactCubeRoot(cube);
      if (!root)
        throw Error(tr('Для этих данных точный кубический корень пока не поддерживается. Задайте ребро или выберите другой объём.'));
      dimensions.a = requirePositive(root, tr('Длина ребра'));
    } else if (unknown === 'h') dimensions.h = divideOrRefuse(volume, radMul(coefficient, radSquare(dimensions.a)), tr('Высота'));
    else
      dimensions.a = sqrtPositive(
        divideOrRefuse(volume, radMul(coefficient, dimensions.h), tr('Сторона основания')),
        tr('Сторона основания'),
      );
  }
  return dimensions;
}

/** Original direct builders receive the solved length, never an inactive remembered input. */
export function withInverseVolume(template: TemplateDef): TemplateDef {
  const unknowns = volumeDimensionKeys(template.id);
  if (!unknowns.length) return template;
  const selector: ParamDef = {
    key: 'volumeUnknown',
    label: tr('Фигура задана'),
    kind: 'choice',
    role: 'givens',
    default: 'none',
    options: [
      { value: 'none', label: tr('размерами') },
      ...unknowns.map((key) => ({
        value: key,
        label: tr('объёмом; искомый размер: {{0}}', [template.params.find((param) => param.key === key)!.label]),
        labelFor: (name: NativeName) => {
          const parameter = template.params.find((param) => param.key === key)!;
          return tr('объёмом; искомый размер: {{0}}', [parameter.labelFor?.(name) ?? parameter.label]);
        },
      })),
    ],
  };
  const active = (ctx: BuildContext) => ctx.choice('volumeUnknown') !== 'none';
  const directContext = (ctx: BuildContext, dimensions: Record<string, Rad>): BuildContext => ({
    name: ctx.name,
    value: (key) => dimensions[key] ?? ctx.value(key),
    choice: (key) => {
      const param = template.params.find((param) => param.key === key);
      return param?.kind === 'choice' && param.role === 'givens' ? param.default : ctx.choice(key);
    },
  });
  const resolve = (ctx: BuildContext) => inverseVolumeDimensions(template.id, ctx, ctx.choice('volumeUnknown'));
  return {
    ...template,
    volumeUnknowns: unknowns,
    params: [
      selector,
      ...template.params,
      {
        key: 'volume',
        label: tr('Объём'),
        kind: 'expr',
        dimensionPower: 3,
        default: template.id === 'cube' ? '64' : '24',
        when: { volumeUnknown: unknowns },
      },
    ],
    build: (ctx) => (active(ctx) ? template.build(directContext(ctx, resolve(ctx))) : template.build(ctx)),
    resolveDimensions: (ctx) =>
      active(ctx)
        ? (template.resolveDimensions?.(directContext(ctx, resolve(ctx))) ?? resolve(ctx))
        : (template.resolveDimensions?.(ctx) ?? { a: ctx.value('a') }),
    deriveChoice: template.deriveChoice
      ? (key, ctx) => template.deriveChoice!(key, active(ctx) ? directContext(ctx, resolve(ctx)) : ctx)
      : undefined,
    deriveInput: (key, ctx) => {
      const resolved = active(ctx) ? resolve(ctx) : (template.resolveDimensions?.(ctx) ?? { a: ctx.value('a') });
      if (key === 'volume') {
        if (template.id === 'box') return radMul(radMul(resolved.a, resolved.b), resolved.c);
        if (template.id === 'general-tetrahedron' && resolved.apexEdgeA !== undefined)
          return radMulRat(radMul(radMul(resolved.apexEdgeA, resolved.apexEdgeB), resolved.apexEdgeC), rat(1n, 6n));
        if (template.id === 'trapezoid-prism')
          return radMulRat(radMul(radMul(radAdd(resolved.a, resolved.b), resolved.k), resolved.h), rat(1n, 2n));
        if (unknowns.includes('b')) {
          const full = active(ctx) ? template.resolveDimensions!(directContext(ctx, resolved)) : resolved;
          const triangle =
            template.id === 'general-prism' || template.id === 'general-triangular-pyramid' || template.id === 'general-tetrahedron';
          const pyramid = template.id !== 'parallelepiped' && template.id !== 'general-prism';
          return radMulRat(radMul(radMul(full.a, full.baseY), full.h), rat(1n, BigInt((triangle ? 2 : 1) * (pyramid ? 3 : 1))));
        }
        const coefficient = templateVolumeCoefficient(
          template.id,
          template.id === 'prism' || template.id === 'pyramid' ? Number(ctx.choice('n')) : 4,
        );
        return radMul(coefficient, radMul(radSquare(resolved.a), unknowns.length === 1 ? resolved.a : resolved.h));
      }
      return template.deriveInput?.(key, active(ctx) ? directContext(ctx, resolved) : ctx) ?? resolved[key] ?? null;
    },
  };
}
