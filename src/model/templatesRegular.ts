/** Exact regular figures; input modes describe mathematical givens, not stored coordinates. */
import { tr } from '../i18n/messages';
import { cosDeg, sinDeg } from '../math/parse';
import { RAD_ONE, type Rad, radAdd, radEq, radMul, radMulRat, radNeg, radSign, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { v3, vAdd, vCentroid, vLenSq, vSub } from '../math/vec3';
import {
  heightFromSquarePyramidSection,
  SECTION_AREA_KEY,
  SECTION_AREA_MODE,
  squarePyramidSectionArea,
  squarePyramidSectionLabel,
} from './squarePyramidSectionGiven';
import type { BuildContext, ParamDef, TemplateDef } from './templateParams';
import { vertices } from './templateParams';
import {
  requirePositive,
  zero,
  boxFigure,
  regularPolygon,
  shiftToOrigin,
  ngonParam,
  ORIGIN_PARAM,
  LETTERS,
  radSqrtInt,
  ONE_THIRD,
  HALF,
  sqrtPositive,
  divideOrRefuse,
} from './templateGeometry';

const square = (value: Rad): Rad => radMul(value, value);
const positive = (ctx: BuildContext, key: string, label: string): Rad => requirePositive(ctx.value(key), label);

function cubeDimensions(ctx: BuildContext): Record<string, Rad> {
  const mode = ctx.choice('definition');
  if (mode === 'surface-area') {
    const area = positive(ctx, 'surfaceArea', tr('Площадь полной поверхности'));
    return { a: sqrtPositive(radMulRat(area, rat(1n, 6n)), tr('Длина ребра')) };
  }
  const a =
    mode === 'face-diagonal'
      ? divideOrRefuse(positive(ctx, 'faceDiagonal', tr('Диагональ грани')), radSqrtInt(2), tr('Длина ребра'))
      : mode === 'space-diagonal'
        ? divideOrRefuse(positive(ctx, 'spaceDiagonal', tr('Диагональ куба')), radSqrtInt(3), tr('Длина ребра'))
        : positive(ctx, 'a', tr('Длина ребра'));
  return { a };
}

function cubeInput(key: string, ctx: BuildContext): Rad | null {
  const { a } = cubeDimensions(ctx);
  if (key === 'a') return a;
  if (key === 'faceDiagonal') return radMul(a, radSqrtInt(2));
  if (key === 'spaceDiagonal') return radMul(a, radSqrtInt(3));
  if (key === 'surfaceArea') return radMulRat(square(a), rat(6n));
  return null;
}

function boxDimensions(ctx: BuildContext): Record<string, Rad> {
  const edge = (...vertices: string[]) => vertices.map(ctx.name).join('');
  const ab = edge('A', 'B'),
    ad = edge('A', 'D'),
    aa1 = edge('A', 'A1');
  const ac = edge('A', 'C'),
    ab1 = edge('A', 'B1'),
    ad1 = edge('A', 'D1'),
    ac1 = edge('A', 'C1');
  const mode = ctx.choice('definition');
  if (mode === 'face-diagonals') {
    const base = positive(ctx, 'baseDiagonal', ac);
    const faceAB = positive(ctx, 'faceDiagonalAB', ab1);
    const faceAD = positive(ctx, 'faceDiagonalAD', ad1);
    // Normalize before extracting roots, so one shared radical scale cancels exactly.
    const p = square(divideOrRefuse(faceAB, base, `${ab1} / ${ac}`));
    const q = square(divideOrRefuse(faceAD, base, `${ad1} / ${ac}`));
    return {
      a: radMul(base, sqrtPositive(radMulRat(radSub(radAdd(RAD_ONE, p), q), rat(1n, 2n)), ab)),
      b: radMul(base, sqrtPositive(radMulRat(radSub(radAdd(RAD_ONE, q), p), rat(1n, 2n)), ad)),
      c: radMul(base, sqrtPositive(radMulRat(radSub(radAdd(p, q), RAD_ONE), rat(1n, 2n)), aa1)),
    };
  }
  const a = positive(ctx, 'a', ab);
  const b = positive(ctx, 'b', ad);
  if (mode === 'surface-area') {
    const area = positive(ctx, 'surfaceArea', tr('Площадь полной поверхности'));
    const sideArea = radSub(radMulRat(area, rat(1n, 2n)), radMul(a, b));
    const c = requirePositive(divideOrRefuse(sideArea, radAdd(a, b), aa1), aa1);
    return { a, b, c };
  }
  if (mode === 'space-diagonal') {
    const diagonal = divideOrRefuse(positive(ctx, 'spaceDiagonal', ac1), a, `${ac1} / ${ab}`);
    const baseSide = divideOrRefuse(b, a, `${ad} / ${ab}`);
    const heightSq = radSub(radSub(square(diagonal), RAD_ONE), square(baseSide));
    return { a, b, c: radMul(a, sqrtPositive(heightSq, aa1)) };
  }
  const c = positive(ctx, 'c', aa1);
  return { a, b, c };
}

function boxInput(key: string, ctx: BuildContext): Rad | null {
  const dimensions = boxDimensions(ctx);
  if (key in dimensions) return dimensions[key];
  if (key === 'surfaceArea') {
    const { a, b, c } = dimensions;
    return radMulRat(radAdd(radMul(a, b), radAdd(radMul(b, c), radMul(a, c))), rat(2n));
  }
  const axes: Record<string, string[]> = {
    spaceDiagonal: ['a', 'b', 'c'],
    baseDiagonal: ['a', 'b'],
    faceDiagonalAB: ['a', 'c'],
    faceDiagonalAD: ['b', 'c'],
  };
  const selected = axes[key];
  if (!selected) return null;
  const reference = dimensions[selected[0]];
  const normalizedSq = selected.reduce((sum, axis) => radAdd(sum, square(divideOrRefuse(dimensions[axis], reference, key))), zero());
  const other = key === 'spaceDiagonal' ? 'C1' : key === 'baseDiagonal' ? 'C' : key === 'faceDiagonalAB' ? 'B1' : 'D1';
  return radMul(reference, sqrtPositive(normalizedSq, ctx.name('A') + ctx.name(other)));
}

const BASE_MEASURE: ParamDef = {
  key: 'baseMeasure',
  label: tr('Основание задано'),
  kind: 'choice',
  role: 'givens',
  default: 'side',
  options: [
    { value: 'side', label: tr('стороной') },
    { value: 'circumradius', label: tr('радиусом описанной окружности') },
    { value: 'inradius', label: tr('радиусом вписанной окружности') },
    { value: 'diagonal', label: tr('диагональю квадрата'), when: { n: ['4'] } },
  ],
};

function baseMeasureParams(): ParamDef[] {
  return [
    BASE_MEASURE,
    { key: 'a', label: tr('Сторона основания'), kind: 'expr', default: '2', when: { baseMeasure: ['side'] } },
    {
      key: 'baseCircumradius',
      label: tr('Радиус описанной окружности основания'),
      kind: 'expr',
      default: '2',
      when: { baseMeasure: ['circumradius'] },
    },
    {
      key: 'baseInradius',
      label: tr('Радиус вписанной окружности основания'),
      kind: 'expr',
      default: '1',
      when: { baseMeasure: ['inradius'] },
    },
    {
      key: 'squareDiagonal',
      label: 'BD',
      labelKind: 'notation',
      labelFor: (name) => name('B') + name('D'),
      kind: 'expr',
      default: '2*√2',
      when: { baseMeasure: ['diagonal'] },
    },
  ];
}

function unitBase(n: number) {
  const center = vCentroid(regularPolygon(n, RAD_ONE));
  return { inradius: center.y, circumradiusSq: vLenSq(center) };
}

function unitCircumradius(n: number): Rad {
  // An octagon has exact side-based coordinates, but R/a = 1/√(2−√2)
  // lies outside the finite sums of square roots of rational numbers (D-003).
  if (n === 8)
    throw new Error(
      tr(
        'Для правильного восьмиугольника этот способ задания требует корня вне поддерживаемого точного вида. Задайте сторону основания и высоту или апофему.',
      ),
    );
  return divideOrRefuse(RAD_ONE, radMulRat(sinDeg(rat(BigInt(180 / n))), rat(2n)), tr('Радиус описанной окружности основания'));
}

function regularSide(ctx: BuildContext, n: number): Rad {
  const mode = ctx.choice('baseMeasure');
  if (mode === 'circumradius')
    return divideOrRefuse(
      positive(ctx, 'baseCircumradius', tr('Радиус описанной окружности основания')),
      unitCircumradius(n),
      tr('Сторона основания'),
    );
  if (mode === 'inradius')
    return divideOrRefuse(
      positive(ctx, 'baseInradius', tr('Радиус вписанной окружности основания')),
      unitBase(n).inradius,
      tr('Сторона основания'),
    );
  if (mode === 'diagonal') {
    const diagonal = ctx.name('B') + ctx.name('D');
    return divideOrRefuse(positive(ctx, 'squareDiagonal', diagonal), radSqrtInt(2), tr('Сторона основания'));
  }
  return positive(ctx, 'a', tr('Сторона основания'));
}

function prismDimensions(ctx: BuildContext): Record<string, Rad> {
  return { a: regularSide(ctx, Number(ctx.choice('n'))), h: positive(ctx, 'h', tr('Боковое ребро')) };
}

/** A truncated regular pyramid: the base edge, the smaller top edge and the height. */
function frustumDimensions(ctx: BuildContext): Record<string, Rad> {
  const a = positive(ctx, 'a', tr('Сторона нижнего основания'));
  const b = positive(ctx, 'b', tr('Сторона верхнего основания'));
  if (radSign(radSub(a, b)) <= 0)
    throw new Error(tr('Сторона верхнего основания должна быть меньше стороны нижнего: иначе фигура не является усечённой пирамидой.'));
  return { a, b, h: positive(ctx, 'h', tr('Высота')) };
}

function frustumInput(key: string, ctx: BuildContext): Rad | null {
  const dimensions = frustumDimensions(ctx);
  return key in dimensions ? dimensions[key] : null;
}

const INCLINATIONS = ['15', '30', '45', '60', '75'];
function inclinationParam(key: string, label: string, mode: string): ParamDef {
  return {
    key,
    label,
    kind: 'choice',
    default: '45',
    given: 'equals',
    when: { heightMode: [mode] },
    options: INCLINATIONS.map((value) => ({ value, label: `${value}°` })),
  };
}

function pyramidDimensions(ctx: BuildContext): Record<string, Rad> {
  const n = Number(ctx.choice('n'));
  const a = regularSide(ctx, n);
  const mode = ctx.choice('heightMode');
  if (mode === 'height') return { a, h: positive(ctx, 'h', tr('Высота')) };
  if (mode === SECTION_AREA_MODE)
    return { a, h: heightFromSquarePyramidSection(a, ctx.value(SECTION_AREA_KEY), squarePyramidSectionLabel(ctx.name)) };
  const base = unitBase(n);
  if (mode === 'lateral-edge' || mode === 'apothem') {
    const label = mode === 'lateral-edge' ? tr('Боковое ребро') : tr('Апофема');
    const given = positive(ctx, mode === 'lateral-edge' ? 'lateralEdge' : 'apothem', label);
    const normalized = divideOrRefuse(given, a, label);
    const projectionSq = mode === 'lateral-edge' ? base.circumradiusSq : square(base.inradius);
    return { a, h: radMul(a, sqrtPositive(radSub(square(normalized), projectionSq), tr('Высота'))) };
  }
  const edge = mode === 'edge-inclination';
  const angle = rat(BigInt(ctx.choice(edge ? 'edgeInclination' : 'faceInclination')));
  const tangent = divideOrRefuse(sinDeg(angle), cosDeg(angle), tr('Наклон к основанию'));
  return { a, h: radMul(radMul(a, edge ? unitCircumradius(n) : base.inradius), tangent) };
}

function regularInput(key: string, ctx: BuildContext, pyramid: boolean): Rad | null {
  const n = Number(ctx.choice('n'));
  const dimensions = pyramid ? pyramidDimensions(ctx) : prismDimensions(ctx);
  const { a, h } = dimensions;
  if (key === 'a' || key === 'h') return dimensions[key];
  if (key === 'squareDiagonal') return n === 4 ? radMul(a, radSqrtInt(2)) : null;
  if (key === SECTION_AREA_KEY) return pyramid && n === 4 ? squarePyramidSectionArea(a, h, squarePyramidSectionLabel(ctx.name)) : null;
  if (key === 'baseCircumradius') return radMul(a, unitCircumradius(n));
  const base = unitBase(n);
  if (key === 'baseInradius') return radMul(a, base.inradius);
  if (pyramid && (key === 'lateralEdge' || key === 'apothem')) {
    const height = divideOrRefuse(h, a, tr('Высота'));
    const projectionSq = key === 'lateralEdge' ? base.circumradiusSq : square(base.inradius);
    const length = sqrtPositive(radAdd(square(height), projectionSq), key === 'lateralEdge' ? tr('Боковое ребро') : tr('Апофема'));
    return radMul(a, length);
  }
  return null;
}

function pyramidChoice(key: string, ctx: BuildContext): string | null {
  if (key !== 'edgeInclination' && key !== 'faceInclination') return null;
  const n = Number(ctx.choice('n'));
  const { a, h } = pyramidDimensions(ctx);
  const projection = radMul(a, key === 'edgeInclination' ? unitCircumradius(n) : unitBase(n).inradius);
  // Match by cross multiplication: cancelling a wide common scale by division
  // is unnecessary, and a nearby angle must never acquire a name.
  for (const choice of INCLINATIONS) {
    const angle = rat(BigInt(choice));
    if (radEq(radMul(h, cosDeg(angle)), radMul(projection, sinDeg(angle)))) return choice;
  }
  return null;
}

function surfaceAreaParam(defaultValue: string): ParamDef {
  return {
    key: 'surfaceArea',
    label: tr('Площадь полной поверхности'),
    kind: 'expr',
    dimensionPower: 2,
    default: defaultValue,
    when: { definition: ['surface-area'] },
  };
}

export const REGULAR_TEMPLATES: TemplateDef[] = [
  {
    id: 'cube',
    title: tr('Куб'),
    group: tr('Призмы и параллелепипеды'),
    note: tr('ABCDA₁B₁C₁D₁, вершина A в начале координат'),
    noteFor: (name) =>
      tr('{{0}}, вершина {{1}} в начале координат', [['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'].map(name).join(''), name('A')]),
    params: [
      {
        key: 'definition',
        label: tr('Куб задан'),
        kind: 'choice',
        role: 'givens',
        default: 'edge',
        options: [
          { value: 'edge', label: tr('ребром') },
          { value: 'face-diagonal', label: tr('диагональю грани') },
          { value: 'space-diagonal', label: tr('диагональю куба') },
          { value: 'surface-area', label: tr('площадью полной поверхности') },
        ],
      },
      { key: 'a', label: tr('Длина ребра'), kind: 'expr', default: '4', when: { definition: ['edge'] } },
      { key: 'faceDiagonal', label: tr('Диагональ грани'), kind: 'expr', default: '4*√2', when: { definition: ['face-diagonal'] } },
      { key: 'spaceDiagonal', label: tr('Диагональ куба'), kind: 'expr', default: '4*√3', when: { definition: ['space-diagonal'] } },
      surfaceAreaParam('96'),
    ],
    resolveDimensions: cubeDimensions,
    deriveInput: cubeInput,
    build: (ctx) => {
      const { a } = cubeDimensions(ctx);
      return boxFigure(a, a, a);
    },
  },
  {
    id: 'box',
    title: tr('Прямоугольный параллелепипед'),
    group: tr('Призмы и параллелепипеды'),
    note: tr('ABCDA₁B₁C₁D₁, три взаимно перпендикулярных ребра AB, AD, AA₁'),
    noteFor: (name) =>
      tr('{{0}}, три взаимно перпендикулярных ребра {{1}}, {{2}}, {{3}}', [
        ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'].map(name).join(''),
        name('A') + name('B'),
        name('A') + name('D'),
        name('A') + name('A1'),
      ]),
    params: [
      {
        key: 'definition',
        label: tr('Параллелепипед задан'),
        kind: 'choice',
        role: 'givens',
        default: 'edges',
        options: [
          { value: 'edges', label: tr('тремя рёбрами') },
          { value: 'space-diagonal', label: tr('двумя сторонами основания и диагональю') },
          { value: 'face-diagonals', label: tr('диагоналями трёх граней') },
          { value: 'surface-area', label: tr('двумя сторонами основания и площадью полной поверхности') },
        ],
      },
      {
        key: 'a',
        label: 'AB',
        labelKind: 'notation' as const,
        labelFor: (name) => name('A') + name('B'),
        kind: 'expr',
        default: '4',
        when: { definition: ['edges', 'space-diagonal', 'surface-area'] },
      },
      {
        key: 'b',
        label: 'AD',
        labelKind: 'notation' as const,
        labelFor: (name) => name('A') + name('D'),
        kind: 'expr',
        default: '3',
        when: { definition: ['edges', 'space-diagonal', 'surface-area'] },
      },
      {
        key: 'c',
        label: 'AA₁',
        labelKind: 'notation' as const,
        labelFor: (name) => name('A') + name('A1'),
        kind: 'expr',
        default: '5',
        when: { definition: ['edges'] },
      },
      {
        key: 'spaceDiagonal',
        label: 'AC₁',
        labelKind: 'notation' as const,
        labelFor: (name) => name('A') + name('C1'),
        kind: 'expr',
        default: '5*√2',
        when: { definition: ['space-diagonal'] },
      },
      {
        key: 'baseDiagonal',
        label: 'AC',
        labelKind: 'notation' as const,
        labelFor: (name) => name('A') + name('C'),
        kind: 'expr',
        default: '5',
        when: { definition: ['face-diagonals'] },
      },
      {
        key: 'faceDiagonalAB',
        label: 'AB₁',
        labelKind: 'notation' as const,
        labelFor: (name) => name('A') + name('B1'),
        kind: 'expr',
        default: '√41',
        when: { definition: ['face-diagonals'] },
      },
      {
        key: 'faceDiagonalAD',
        label: 'AD₁',
        labelKind: 'notation' as const,
        labelFor: (name) => name('A') + name('D1'),
        kind: 'expr',
        default: '√34',
        when: { definition: ['face-diagonals'] },
      },
      surfaceAreaParam('94'),
    ],
    resolveDimensions: boxDimensions,
    deriveInput: boxInput,
    build: (ctx) => {
      const { a, b, c } = boxDimensions(ctx);
      return boxFigure(a, b, c);
    },
  },
  {
    id: 'prism',
    title: tr('Правильная призма'),
    group: tr('Призмы и параллелепипеды'),
    note: tr('Основания — равные правильные многоугольники, боковые рёбра перпендикулярны основаниям'),
    params: [ngonParam(), ...baseMeasureParams(), { key: 'h', label: tr('Боковое ребро'), kind: 'expr', default: '5' }, ORIGIN_PARAM],
    resolveDimensions: prismDimensions,
    deriveInput: (key, ctx) => regularInput(key, ctx, false),
    build: (ctx) => {
      const n = Number(ctx.choice('n'));
      const { a, h } = prismDimensions(ctx);
      const base = regularPolygon(n, a);
      const top = base.map((p) => vAdd(p, v3(zero(), zero(), h)));
      const positions = shiftToOrigin([...base, ...top], ctx.choice('origin'), base);
      const names = [...LETTERS.slice(0, n), ...LETTERS.slice(0, n).map((letter) => `${letter}1`)];
      return { points: vertices(names, positions) };
    },
  },
  {
    id: 'pyramid',
    title: tr('Правильная пирамида'),
    group: tr('Пирамиды и тетраэдры'),
    note: tr('Основание — правильный n-угольник, вершина S над его центром'),
    noteFor: (name) => tr('Основание — правильный n-угольник, вершина {{0}} над его центром', [name('S')]),
    params: [
      ngonParam(),
      ...baseMeasureParams(),
      {
        key: 'heightMode',
        label: tr('Вершина задана'),
        kind: 'choice',
        role: 'givens',
        default: 'height',
        options: [
          { value: 'height', label: tr('высотой') },
          { value: 'lateral-edge', label: tr('боковым ребром') },
          { value: 'apothem', label: tr('апофемой') },
          { value: 'edge-inclination', label: tr('наклоном бокового ребра к основанию') },
          { value: 'face-inclination', label: tr('наклоном боковой грани к основанию') },
          {
            value: SECTION_AREA_MODE,
            label: tr('площадью перпендикулярного сечения'),
            when: { n: ['4'], baseMeasure: ['side'] },
          },
        ],
      },
      { key: 'h', label: tr('Высота'), kind: 'expr', default: '4', when: { heightMode: ['height'] } },
      { key: 'lateralEdge', label: tr('Боковое ребро'), kind: 'expr', default: '3', when: { heightMode: ['lateral-edge'] } },
      { key: 'apothem', label: tr('Апофема'), kind: 'expr', default: '3', when: { heightMode: ['apothem'] } },
      inclinationParam('edgeInclination', tr('Угол бокового ребра с основанием'), 'edge-inclination'),
      inclinationParam('faceInclination', tr('Двугранный угол при основании'), 'face-inclination'),
      {
        key: SECTION_AREA_KEY,
        label: squarePyramidSectionLabel((name) => name),
        labelFor: squarePyramidSectionLabel,
        kind: 'expr',
        dimensionPower: 2,
        default: '',
        when: { heightMode: [SECTION_AREA_MODE] },
      },
      { ...ORIGIN_PARAM, default: 'center' },
    ],
    resolveDimensions: pyramidDimensions,
    deriveInput: (key, ctx) => regularInput(key, ctx, true),
    deriveChoice: pyramidChoice,
    build: (ctx) => {
      const n = Number(ctx.choice('n'));
      const { a, h } = pyramidDimensions(ctx);
      const base = regularPolygon(n, a);
      const apex = vAdd(vCentroid(base), v3(zero(), zero(), h));
      const positions = shiftToOrigin([...base, apex], ctx.choice('origin'), base);
      return { points: vertices([...LETTERS.slice(0, n), 'S'], positions) };
    },
  },
  {
    id: 'frustum-pyramid',
    title: tr('Правильная усечённая пирамида'),
    group: tr('Пирамиды и тетраэдры'),
    note: tr('Основания — подобные правильные n-угольники в параллельных плоскостях, центры лежат на одной перпендикулярной им прямой'),
    params: [
      ngonParam(),
      { key: 'a', label: tr('Сторона нижнего основания'), kind: 'expr', default: '6' },
      { key: 'b', label: tr('Сторона верхнего основания'), kind: 'expr', default: '2' },
      { key: 'h', label: tr('Высота'), kind: 'expr', default: '4' },
      { ...ORIGIN_PARAM, default: 'center' },
    ],
    resolveDimensions: frustumDimensions,
    deriveInput: frustumInput,
    build: (ctx) => {
      const n = Number(ctx.choice('n'));
      const { a, b, h } = frustumDimensions(ctx);
      const base = regularPolygon(n, a);
      const small = regularPolygon(n, b);
      // The top ring is the same polygon at the smaller scale, centred on the base centre's vertical.
      const lift = vAdd(vSub(vCentroid(base), vCentroid(small)), v3(zero(), zero(), h));
      const top = small.map((p) => vAdd(p, lift));
      const positions = shiftToOrigin([...base, ...top], ctx.choice('origin'), base);
      const names = [...LETTERS.slice(0, n), ...LETTERS.slice(0, n).map((letter) => `${letter}1`)];
      return { points: vertices(names, positions) };
    },
  },
  {
    id: 'tetrahedron',
    title: tr('Правильный тетраэдр'),
    group: tr('Пирамиды и тетраэдры'),
    note: tr('ABCD, все рёбра равны a'),
    noteFor: (name) => tr('{{0}}, все рёбра равны a', [['A', 'B', 'C', 'D'].map(name).join('')]),
    params: [{ key: 'a', label: tr('Длина ребра'), kind: 'expr', default: '4' }],
    build: (ctx) => {
      const a = positive(ctx, 'a', tr('Длина ребра'));
      const base = regularPolygon(3, a);
      const height = radMul(a, radMul(radSqrtInt(6), ONE_THIRD));
      const apex = vAdd(vCentroid(base), v3(zero(), zero(), height));
      return { points: vertices(['A', 'B', 'C', 'D'], [...base, apex]) };
    },
  },
  {
    id: 'octahedron',
    title: tr('Правильный октаэдр'),
    group: tr('Другие многогранники'),
    note: tr('Две пирамиды SABCD и S₁ABCD с общим квадратом ABCD'),
    noteFor: (name) =>
      tr('Две пирамиды {{0}} и {{1}} с общим квадратом {{2}}', [
        ['S', 'A', 'B', 'C', 'D'].map(name).join(''),
        ['S1', 'A', 'B', 'C', 'D'].map(name).join(''),
        ['A', 'B', 'C', 'D'].map(name).join(''),
      ]),
    params: [{ key: 'a', label: tr('Длина ребра'), kind: 'expr', default: '2' }],
    build: (ctx) => {
      const a = positive(ctx, 'a', tr('Длина ребра'));
      const r = radMul(a, radMul(radSqrtInt(2), HALF));
      const o = zero();
      return {
        points: vertices(
          ['A', 'B', 'C', 'D', 'S', 'S1'],
          [v3(r, o, o), v3(o, r, o), v3(radNeg(r), o, o), v3(o, radNeg(r), o), v3(o, o, r), v3(o, o, radNeg(r))],
        ),
      };
    },
  },
];
