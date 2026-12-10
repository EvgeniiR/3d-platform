import { tr } from '../i18n/messages';
/** Exact school givens for general prisms and pyramids. */
import { RAD_ONE, type Rad, radAdd, radEq, radIsZero, radMul, radMulRat, radSign, radSqrt, radSquare, radSub } from '../math/rad';
import { cosDeg, sinDeg } from '../math/parse';
import { displayName } from '../math/format';
import { rat } from '../math/rational';
import { type V3, v3, vDot, vAdd, vCentroid, vLenSq, vMid, vScale, vSub } from '../math/vec3';
import type { BuildContext, NativeName, ParamDef, TemplateDef } from './templateParams';
import { lowerFirstWord, vertices } from './templateParams';
import { LETTERS, divideOrRefuse, requirePositive, sqrtPositive, zero } from './templateGeometry';

const ORTHOGONAL_EDGES = ['apexEdgeA', 'apexEdgeB', 'apexEdgeC'] as const;

/**
 * Angles between the two given base sides. cos and sin of these lie in the radical
 * field, so every coordinate stays exact (D-003). The angle is a choice, not a second
 * symbolic parameter (D-004): the problem variants vary lengths only.
 */
export const BASE_ANGLES = ['30', '45', '60', '90', '120', '135', '150'] as const;
export type GeneralBaseAngle = (typeof BASE_ANGLES)[number];

/**
 * Where the top vertex projects, by the base kind. Each option is a sentence a statement
 * can state, which is why this is a closed list and not a free shift. Labels are
 * accusative: they read after «проектируется в». The option that puts the top vertex over
 * the base vertex A also carries the sentence a teacher writes for it, the edge
 * perpendicular to the base (`stated`).
 */
function parallelogramFeet(stated: string, statedFor?: (name: NativeName) => string) {
  return [
    { value: 'A', label: tr('вершину A'), labelFor: (name: NativeName) => tr('вершину {{0}}', [name('A')]), stated, statedFor },
    { value: 'B', label: tr('вершину B'), labelFor: (name: NativeName) => tr('вершину {{0}}', [name('B')]) },
    { value: 'C', label: tr('вершину C'), labelFor: (name: NativeName) => tr('вершину {{0}}', [name('C')]) },
    { value: 'D', label: tr('вершину D'), labelFor: (name: NativeName) => tr('вершину {{0}}', [name('D')]) },
    { value: 'mid-AB', label: tr('середину AB'), labelFor: (name: NativeName) => tr('середину {{0}}', [name('A') + name('B')]) },
    { value: 'mid-AD', label: tr('середину AD'), labelFor: (name: NativeName) => tr('середину {{0}}', [name('A') + name('D')]) },
    { value: 'mid-BC', label: tr('середину BC'), labelFor: (name: NativeName) => tr('середину {{0}}', [name('B') + name('C')]) },
    { value: 'mid-CD', label: tr('середину CD'), labelFor: (name: NativeName) => tr('середину {{0}}', [name('C') + name('D')]) },
    {
      value: 'center',
      label: tr('точку пересечения диагоналей ABCD'),
      labelFor: (name: NativeName) => tr('точку пересечения диагоналей {{0}}', [['A', 'B', 'C', 'D'].map(name).join('')]),
    },
  ];
}

function triangleFeet(stated: string, statedFor?: (name: NativeName) => string, projectionFor?: (name: NativeName) => string) {
  const fullClause = (description: (name: NativeName) => string) =>
    projectionFor ? (name: NativeName) => `${lowerFirstWord(projectionFor(name))} ${description(name)}` : undefined;
  return [
    { value: 'A', label: tr('вершину A'), labelFor: (name: NativeName) => tr('вершину {{0}}', [name('A')]), stated, statedFor },
    { value: 'B', label: tr('вершину B'), labelFor: (name: NativeName) => tr('вершину {{0}}', [name('B')]) },
    { value: 'C', label: tr('вершину C'), labelFor: (name: NativeName) => tr('вершину {{0}}', [name('C')]) },
    { value: 'mid-AB', label: tr('середину AB'), labelFor: (name: NativeName) => tr('середину {{0}}', [name('A') + name('B')]) },
    { value: 'mid-AC', label: tr('середину AC'), labelFor: (name: NativeName) => tr('середину {{0}}', [name('A') + name('C')]) },
    { value: 'mid-BC', label: tr('середину BC'), labelFor: (name: NativeName) => tr('середину {{0}}', [name('B') + name('C')]) },
    {
      value: 'centroid',
      label: tr('точку пересечения медиан треугольника ABC'),
      labelFor: () => tr('пересечение медиан'),
      statedFor: fullClause((name) => tr('точку пересечения медиан треугольника {{0}}', [['A', 'B', 'C'].map(name).join('')])),
    },
    {
      value: 'circumcenter',
      label: tr('центр окружности, описанной около треугольника ABC'),
      labelFor: () => tr('центр описанной окружности'),
      statedFor: fullClause((name) => tr('центр окружности, описанной около треугольника {{0}}', [['A', 'B', 'C'].map(name).join('')])),
    },
    {
      value: 'incenter',
      label: tr('центр окружности, вписанной в треугольник ABC'),
      labelFor: () => tr('центр вписанной окружности'),
      statedFor: fullClause((name) => tr('центр окружности, вписанной в треугольник {{0}}', [['A', 'B', 'C'].map(name).join('')])),
    },
    {
      value: 'orthocenter',
      label: tr('точку пересечения высот треугольника ABC'),
      labelFor: () => tr('пересечение высот'),
      statedFor: fullClause((name) => tr('точку пересечения высот треугольника {{0}}', [['A', 'B', 'C'].map(name).join('')])),
    },
  ];
}

interface GeneralBodySpec {
  id: string;
  title: string;
  group: string;
  note: string;
  noteFor: (name: NativeName) => string;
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
  const triangle = spec.base === 'triangle';
  const tetrahedron = spec.id === 'general-tetrahedron';
  const projected = tetrahedron ? { baseMode: ['sas', 'sss'] } : undefined;
  const sideModes = triangle ? ['sas', 'sss', 'six-edges'] : ['sas', 'diagonal'];
  const sideGivens = tetrahedron || !triangle ? { baseMode: sideModes } : undefined;
  const baseWhen = (mode: string) => ({ ...projected, baseMode: [mode] });
  const verticalWhen = (mode: string) => ({ ...projected, verticalMode: [mode] });
  const top = spec.shape === 'prism' ? 'A1' : spec.topVertex;
  const perpendicularFor = (name: NativeName) =>
    spec.id === 'general-tetrahedron'
      ? tr('ребро {{0}} перпендикулярно плоскости {{1}}', [name(top) + name('A'), ['A', 'B', 'C'].map(name).join('')])
      : tr('боковое ребро {{0}} перпендикулярно плоскости основания', [
          spec.shape === 'prism' ? name('A') + name(top) : name(top) + name('A'),
        ]);
  return [
    {
      key: 'baseMode',
      label: tetrahedron ? tr('Тетраэдр задан') : tr('Основание задано'),
      kind: 'choice' as const,
      role: 'givens' as const,
      default: 'sas',
      options: [
        { value: 'sas', label: tr('Двумя сторонами и углом между ними') },
        ...(triangle
          ? [{ value: 'sss', label: tr('Тремя сторонами') }]
          : [
              {
                value: 'diagonal',
                label: tr('Двумя сторонами и диагональю {{0}}', ['AC']),
                labelFor: (name: NativeName) => tr('Двумя сторонами и диагональю {{0}}', [name('A') + name('C')]),
              },
              { value: 'rhombus-diagonals', label: tr('Диагоналями ромба') },
            ]),
        ...(tetrahedron
          ? [
              { value: 'six-edges', label: tr('Шестью рёбрами') },
              { value: 'orthogonal-edges', label: tr('Тремя попарно перпендикулярными рёбрами') },
            ]
          : []),
      ],
    },
    {
      key: 'a',
      label: 'AB',
      labelKind: 'notation',
      labelFor: (name) => name('A') + name('B'),
      kind: 'expr',
      default: '4',
      when: sideGivens,
    },
    {
      key: 'b',
      label: spec.sideB,
      labelKind: 'notation' as const,
      labelFor: (name) => name('A') + name(triangle ? 'C' : 'D'),
      kind: 'expr',
      default: '3',
      when: sideGivens,
    },
    {
      key: 'angle',
      label: spec.angleLabel,
      labelKind: 'notation' as const,
      labelFor: (name) => `∠${name('B')}${name('A')}${name(triangle ? 'C' : 'D')}`,
      kind: 'choice',
      default: '60',
      given: 'equals',
      when: baseWhen('sas'),
      options: BASE_ANGLES.map((value) => ({ value, label: `${value}°` })),
    },
    ...(triangle
      ? [
          {
            key: 'c',
            label: 'BC',
            labelKind: 'notation' as const,
            labelFor: (name: NativeName) => name('B') + name('C'),
            kind: 'expr' as const,
            default: '5',
            when: { baseMode: tetrahedron ? ['sss', 'six-edges'] : ['sss'] },
          },
        ]
      : [
          {
            key: 'baseDiagonal',
            label: 'AC',
            labelKind: 'notation' as const,
            labelFor: (name: NativeName) => name('A') + name('C'),
            kind: 'expr' as const,
            default: '√37',
            when: { baseMode: ['diagonal', 'rhombus-diagonals'] },
          },
          {
            key: 'baseOtherDiagonal',
            label: 'BD',
            labelKind: 'notation' as const,
            labelFor: (name: NativeName) => name('B') + name('D'),
            kind: 'expr' as const,
            default: '6',
            when: { baseMode: ['rhombus-diagonals'] },
          },
        ]),
    {
      key: 'verticalMode',
      label: tr('Положение верхней вершины задано'),
      kind: 'choice',
      role: 'givens',
      default: 'height',
      when: projected,
      options: [
        { value: 'height', label: tr('Высотой') },
        { value: 'lateral-edge', label: tr('Боковым ребром') },
      ],
    },
    { key: 'h', label: tr('Высота'), kind: 'expr', default: spec.defaultH, when: verticalWhen('height') },
    {
      key: 'l',
      label: spec.shape === 'prism' ? 'AA₁' : `${spec.topVertex}A`,
      labelKind: 'notation' as const,
      labelFor: (name) => (spec.shape === 'prism' ? name('A') + name(top) : name(top) + name('A')),
      kind: 'expr',
      default: '6',
      when: verticalWhen('lateral-edge'),
    },
    {
      key: 'foot',
      label: tr('Вершина {{0}} проектируется в', [spec.topVertex]),
      kind: 'choice',
      default: spec.defaultFoot,
      given: 'phrase',
      when: projected,
      labelFor: (name) => tr('Вершина {{0}} проектируется в', [name(top)]),
      options: triangle
        ? triangleFeet(spec.perpendicular, perpendicularFor, (name) => tr('Вершина {{0}} проектируется в', [name(top)]))
        : parallelogramFeet(spec.perpendicular, perpendicularFor),
    },
    ...(tetrahedron
      ? [
          ...ORTHOGONAL_EDGES.map((key, index) => {
            const vertex = LETTERS[index];
            return {
              key,
              label: vertex + 'D',
              labelKind: 'notation' as const,
              labelFor: (name: NativeName) => name(vertex) + name('D'),
              kind: 'expr' as const,
              default: '3',
              when: { baseMode: ['orthogonal-edges'] },
            };
          }),
          {
            key: 'd',
            label: 'AD',
            labelKind: 'notation' as const,
            labelFor: (name: NativeName) => name('A') + name('D'),
            kind: 'expr' as const,
            default: '4',
            when: { baseMode: ['six-edges'] },
          },
          {
            key: 'e',
            label: 'BD',
            labelKind: 'notation' as const,
            labelFor: (name: NativeName) => name('B') + name('D'),
            kind: 'expr' as const,
            default: '5',
            when: { baseMode: ['six-edges'] },
          },
          {
            key: 'f',
            label: 'CD',
            labelKind: 'notation' as const,
            labelFor: (name: NativeName) => name('C') + name('D'),
            kind: 'expr' as const,
            default: '5',
            when: { baseMode: ['six-edges'] },
          },
        ]
      : []),
  ];
}

/**
 * AB is a positive common scale for inverse constructions. Taking roots only after
 * cancelling it preserves exact inputs such as three equal sides 1+√2+√3.
 */
function triangleFromSides(a: Rad, b: Rad, c: Rad, name: NativeName): V3[] {
  if (radSign(radSub(radAdd(a, b), c)) <= 0 || radSign(radSub(radAdd(a, c), b)) <= 0 || radSign(radSub(radAdd(b, c), a)) <= 0) {
    throw new Error(
      tr('Стороны {{0}}, {{1}} и {{2}} должны удовлетворять строгим неравенствам треугольника', [
        name('A') + name('B'),
        name('A') + name('C'),
        name('B') + name('C'),
      ]),
    );
  }
  const bUnit = divideOrRefuse(b, a, `${name('A')}${name('C')}/${name('A')}${name('B')}`);
  const cUnit = divideOrRefuse(c, a, `${name('B')}${name('C')}/${name('A')}${name('B')}`);
  const x = radMulRat(radSub(radAdd(RAD_ONE, radSquare(bUnit)), radSquare(cUnit)), rat(1n, 2n));
  const y = sqrtPositive(radSub(radSquare(bUnit), radSquare(x)), tr('Высота треугольника {{0}}', [['A', 'B', 'C'].map(name).join('')]));
  return [v3(zero(), zero(), zero()), v3(a, zero(), zero()), v3(radMul(a, x), radMul(a, y), zero())];
}

interface GeneralBase {
  ring: V3[];
  normalized?: { x: Rad; y: Rad; b: Rad };
}

/** The base ring is counter-clockwise, A is the origin and AB lies along Ox. */
function generalBase(spec: GeneralBodySpec, ctx: BuildContext, a: Rad, b: Rad): GeneralBase {
  if (spec.base === 'parallelogram' && ['diagonal', 'rhombus-diagonals'].includes(ctx.choice('baseMode'))) {
    const name = ctx.name;
    const diagonal = requirePositive(ctx.value('baseDiagonal'), tr('Длина диагонали {{0}}', [name('A') + name('C')]));
    if (
      radSign(radSub(radAdd(a, b), diagonal)) <= 0 ||
      radSign(radSub(radAdd(a, diagonal), b)) <= 0 ||
      radSign(radSub(radAdd(b, diagonal), a)) <= 0
    ) {
      throw new Error(
        tr('Стороны {{0}}, {{1}} и диагональ {{2}} должны удовлетворять строгим неравенствам треугольника', [
          name('A') + name('B'),
          name('A') + name('D'),
          name('A') + name('C'),
        ]),
      );
    }
    const bUnit = divideOrRefuse(b, a, `${name('A')}${name('D')}/${name('A')}${name('B')}`);
    const diagonalUnit = divideOrRefuse(diagonal, a, `${name('A')}${name('C')}/${name('A')}${name('B')}`);
    // AC is the sum of the two adjacent side vectors; its squared length has +2AB·x_D.
    const x = radMulRat(radSub(radSub(radSquare(diagonalUnit), RAD_ONE), radSquare(bUnit)), rat(1n, 2n));
    const y = sqrtPositive(
      radSub(radSquare(bUnit), radSquare(x)),
      tr('Высота параллелограмма {{0}}', [['A', 'B', 'C', 'D'].map(name).join('')]),
    );
    const A = v3(zero(), zero(), zero()),
      B = v3(a, zero(), zero()),
      D = vScale(v3(x, y, zero()), a);
    return { ring: [A, B, vAdd(B, D), D], normalized: { x, y, b: bUnit } };
  }
  if (spec.base === 'triangle' && ['sss', 'six-edges'].includes(ctx.choice('baseMode'))) {
    return { ring: triangleFromSides(a, b, requirePositive(ctx.value('c'), tr('Ребро {{0}}', [ctx.name('B') + ctx.name('C')])), ctx.name) };
  }
  const angle = rat(BigInt(ctx.choice('angle')));
  const last = v3(radMul(b, cosDeg(angle)), radMul(b, sinDeg(angle)), zero());
  const A = v3(zero(), zero(), zero()),
    B = v3(a, zero(), zero());
  return { ring: spec.base === 'triangle' ? [A, B, last] : [A, B, vAdd(B, last), last] };
}

/** Every projection foot follows the actual base, independently of its defining givens. */
function generalFoot(ring: readonly V3[], code: string, a: Rad, b: Rad, angle?: string, c?: Rad, name: NativeName = displayName): V3 {
  const [A, B] = ring;
  const last = ring[ring.length - 1];
  const ab = name('A') + name('B');
  switch (code) {
    case 'A':
      return A;
    case 'B':
      return B;
    case 'C':
      return ring[2];
    case 'D':
      return ring[3];
    case 'mid-AB':
      return vMid(A, B);
    case 'mid-AD':
    case 'mid-AC':
      return vMid(A, last);
    case 'mid-BC':
      return vMid(B, ring[2]);
    case 'mid-CD':
      return vMid(ring[2], ring[3]);
    case 'center':
      return vMid(A, ring[2]);
    case 'centroid':
      return vCentroid(ring);
    case 'orthocenter': {
      // C's altitude is x=C.x; A's altitude is perpendicular to BC.
      const x = divideOrRefuse(last.x, a, `x/${ab}`);
      const y = divideOrRefuse(last.y, a, `y/${ab}`);
      const hY = divideOrRefuse(radMul(x, radSub(RAD_ONE, x)), y, tr('Точка пересечения высот'));
      return v3(last.x, radMul(a, hY), zero());
    }
    case 'incenter': {
      // I=(BC·A+AC·B+AB·C)/(AB+AC+BC); cancel the common scale first.
      if (c === undefined)
        throw new Error(tr('Не удалось точно определить сторону {{0}} для центра вписанной окружности', [name('B') + name('C')]));
      const x = divideOrRefuse(last.x, a, `x/${ab}`);
      const y = divideOrRefuse(last.y, a, `y/${ab}`);
      const bUnit = divideOrRefuse(b, a, `${name('A')}${name('C')}/${ab}`);
      const cUnit = divideOrRefuse(c, a, `${name('B')}${name('C')}/${ab}`);
      const perimeter = radAdd(radAdd(RAD_ONE, bUnit), cUnit);
      const iX = divideOrRefuse(radAdd(bUnit, x), perimeter, tr('Центр вписанной окружности'));
      const iY = divideOrRefuse(y, perimeter, tr('Центр вписанной окружности'));
      return v3(radMul(a, iX), radMul(a, iY), zero());
    }
    case 'circumcenter': {
      if (angle !== undefined) {
        // SAS already supplies the directions: avoid division by a possibly wide scale.
        const theta = rat(BigInt(angle));
        const y = divideOrRefuse(radSub(b, radMul(a, cosDeg(theta))), radMulRat(sinDeg(theta), rat(2n)), tr('Центр описанной окружности'));
        return v3(radMulRat(a, rat(1n, 2n)), y, zero());
      }
      // Solve equal squared distances to A, B and C; the base is nondegenerate.
      const x = divideOrRefuse(last.x, a, `x/${ab}`);
      const y = divideOrRefuse(last.y, a, `y/${ab}`);
      const footY = divideOrRefuse(radSub(radAdd(radSquare(x), radSquare(y)), x), radMulRat(y, rat(2n)), tr('Центр описанной окружности'));
      return v3(radMulRat(a, rat(1n, 2n)), radMul(a, footY), zero());
    }
    default:
      throw new Error(tr('Неизвестная точка проекции: {{0}}', [code]));
  }
}

interface GeneralResolution {
  ring: V3[];
  apex: V3;
  dimensions: Record<string, Rad>;
}

function resolveGeneral(spec: GeneralBodySpec, ctx: BuildContext): GeneralResolution {
  const name = ctx.name;
  const ab = name('A') + name('B');
  const mode = ctx.choice('baseMode');
  if (spec.id === 'general-tetrahedron' && mode === 'orthogonal-edges') {
    const [a, b, c] = ORTHOGONAL_EDGES.map((key, index) =>
      requirePositive(ctx.value(key), tr('Ребро {{0}}', [name(LETTERS[index]) + name('D')])),
    );
    return {
      ring: [v3(a, zero(), zero()), v3(zero(), b, zero()), v3(zero(), zero(), c)],
      apex: v3(zero(), zero(), zero()),
      dimensions: { apexEdgeA: a, apexEdgeB: b, apexEdgeC: c },
    };
  }
  let a: Rad;
  let b: Rad;
  if (mode === 'rhombus-diagonals') {
    const p = requirePositive(ctx.value('baseDiagonal'), name('A') + name('C'));
    const q = requirePositive(ctx.value('baseOtherDiagonal'), name('B') + name('D'));
    const ratio = divideOrRefuse(q, p, tr('Отношение диагоналей'));
    a = b = radMul(radMulRat(p, rat(1n, 2n)), sqrtPositive(radAdd(RAD_ONE, radSquare(ratio)), ab));
  } else {
    a = requirePositive(ctx.value('a'), tr('Ребро {{0}}', [ab]));
    b = requirePositive(ctx.value('b'), tr('Ребро {{0}}', [name('A') + name(spec.base === 'triangle' ? 'C' : 'D')]));
  }
  const { ring, normalized } = generalBase(spec, ctx, a, b);
  const last = ring[ring.length - 1];
  const dimensions: Record<string, Rad> = { a, b, baseX: last.x, baseY: last.y };
  if (normalized)
    Object.assign(dimensions, {
      baseDiagonal: ctx.value('baseDiagonal'),
      baseUnitX: normalized.x,
      baseUnitY: normalized.y,
      baseUnitB: normalized.b,
    });
  let apex: V3;
  if (spec.id === 'general-tetrahedron' && ctx.choice('baseMode') === 'six-edges') {
    const d = requirePositive(ctx.value('d'), tr('Ребро {{0}}', [name('A') + name('D')]));
    const e = requirePositive(ctx.value('e'), tr('Ребро {{0}}', [name('B') + name('D')]));
    const f = requirePositive(ctx.value('f'), tr('Ребро {{0}}', [name('C') + name('D')]));
    const [bUnit, dUnit, eUnit, fUnit, baseX, baseY] = [b, d, e, f, last.x, last.y].map((value) => divideOrRefuse(value, a, ab));
    const x = radMulRat(radSub(radAdd(RAD_ONE, radSquare(dUnit)), radSquare(eUnit)), rat(1n, 2n));
    const y = divideOrRefuse(
      radSub(radSub(radAdd(radSquare(bUnit), radSquare(dUnit)), radSquare(fUnit)), radMulRat(radMul(baseX, x), rat(2n))),
      radMulRat(baseY, rat(2n)),
      tr('Координата вершины {{0}}', [name('D')]),
    );
    const z = sqrtPositive(radSub(radSub(radSquare(dUnit), radSquare(x)), radSquare(y)), tr('Высота тетраэдра'));
    apex = vScale(v3(x, y, z), a);
    Object.assign(dimensions, { c: ctx.value('c'), d, e, f, h: apex.z, apexX: apex.x, apexY: apex.y });
  } else {
    const angle = ctx.choice('baseMode') === 'sas' ? ctx.choice('angle') : undefined;
    const footCode = ctx.choice('foot');
    let c = spec.base === 'triangle' && ctx.choice('baseMode') === 'sss' ? ctx.value('c') : undefined;
    if (footCode === 'incenter' && c === undefined) {
      const x = divideOrRefuse(last.x, a, `x/${ab}`);
      const y = divideOrRefuse(last.y, a, `y/${ab}`);
      c = radMul(a, sqrtPositive(vLenSq(v3(radSub(x, RAD_ONE), y, zero())), tr('Сторона {{0}}', [name('B') + name('C')])));
    }
    const foot = generalFoot(ring, footCode, a, b, angle, c, name);
    let h: Rad;
    if (ctx.choice('verticalMode') === 'lateral-edge') {
      const lateral = requirePositive(ctx.value('l'), tr('Боковое ребро'));
      if (radIsZero(vLenSq(foot))) h = lateral;
      else {
        const unit = divideOrRefuse(lateral, a, tr('Боковое ребро'));
        const footUnit = v3(divideOrRefuse(foot.x, a, `x/${ab}`), divideOrRefuse(foot.y, a, `y/${ab}`), zero());
        h = radMul(a, sqrtPositive(radSub(radSquare(unit), vLenSq(footUnit)), tr('Высота')));
      }
      dimensions.l = lateral;
    } else h = requirePositive(ctx.value('h'), tr('Высота'));
    apex = vAdd(foot, v3(zero(), zero(), h));
    Object.assign(dimensions, { h, apexX: apex.x, apexY: apex.y });
    if (c !== undefined) dimensions.c = c;
  }
  return { ring, apex, dimensions };
}

function generalBodyTemplate(spec: GeneralBodySpec): TemplateDef {
  return {
    id: spec.id,
    title: spec.title,
    group: spec.group,
    note: spec.note,
    noteFor: spec.noteFor,
    params: generalBodyParams(spec),
    resolveDimensions: (ctx) => resolveGeneral(spec, ctx).dimensions,
    deriveChoice: (key, ctx) => {
      const { ring, apex, dimensions } = resolveGeneral(spec, ctx);
      if (dimensions.apexEdgeA !== undefined) return null;
      const last = ring[ring.length - 1];
      if (key === 'angle') {
        const cosine = divideOrRefuse(
          dimensions.baseUnitX ?? last.x,
          dimensions.baseUnitB ?? dimensions.b,
          `∠${ctx.name('B')}${ctx.name('A')}${ctx.name(spec.base === 'triangle' ? 'C' : 'D')}`,
        );
        return BASE_ANGLES.find((angle) => radEq(cosine, cosDeg(rat(BigInt(angle))))) ?? null;
      }
      if (key === 'foot') {
        const options = spec.base === 'triangle' ? triangleFeet(spec.perpendicular) : parallelogramFeet(spec.perpendicular);
        const angle = ctx.choice('baseMode') === 'sas' ? ctx.choice('angle') : undefined;
        for (const option of options) {
          try {
            const foot = generalFoot(ring, option.value, dimensions.a, dimensions.b, angle, dimensions.c, ctx.name);
            if (radEq(foot.x, apex.x) && radEq(foot.y, apex.y)) return option.value;
          } catch {
            // A candidate outside the supported exact domain cannot identify the foot.
          }
        }
      }
      return null;
    },
    deriveInput: (key, ctx) => {
      const { ring, apex, dimensions } = resolveGeneral(spec, ctx);
      if (key in dimensions) return dimensions[key];
      const orthogonalIndex = ORTHOGONAL_EDGES.findIndex((candidate) => candidate === key);
      if (orthogonalIndex !== -1) {
        if (spec.id !== 'general-tetrahedron') return null;
        const [first, second, third] = ring.map((point) => vSub(point, apex));
        if (![vDot(first, second), vDot(first, third), vDot(second, third)].every(radIsZero)) return null;
      }
      const endpoints: Record<string, [V3, V3]> = {
        a: [ring[0], ring[1]],
        b: [ring[0], ring.at(-1)!],
        c: [ring[1], ring[2]],
        l: [ring[0], apex],
        d: [ring[0], apex],
        e: [ring[1], apex],
        f: [ring[2], apex],
      };
      if (spec.base === 'parallelogram') {
        endpoints.baseDiagonal = [ring[0], ring[2]];
        if (radEq(dimensions.a, dimensions.b)) endpoints.baseOtherDiagonal = [ring[1], ring[3]];
      }
      if (orthogonalIndex !== -1) endpoints[key] = [ring[orthogonalIndex], apex];
      const pair = endpoints[key];
      if (!pair) return null;
      const vector = vSub(pair[1], pair[0]);
      const root = radSqrt(vLenSq(vector));
      if (root !== null) return root;
      const scale = dimensions.a ?? dimensions.apexEdgeA;
      const unit = v3(
        ...((['x', 'y', 'z'] as const).map((axis) => divideOrRefuse(vector[axis], scale, ctx.name('A') + ctx.name('B'))) as [
          Rad,
          Rad,
          Rad,
        ]),
      );
      const unitRoot = radSqrt(vLenSq(unit));
      return unitRoot === null ? null : radMul(scale, unitRoot);
    },
    build: (ctx) => {
      const { ring, apex } = resolveGeneral(spec, ctx);
      // Base first, then the corresponding top ring or apex: shared with exact solvers.
      const positions = spec.shape === 'prism' ? [...ring, ...ring.map((point) => vAdd(point, apex))] : [...ring, apex];
      return { points: vertices(spec.names, positions) };
    },
  };
}

export const GENERAL_BODIES: Record<string, TemplateDef> = Object.fromEntries(
  (
    [
      {
        id: 'parallelepiped',
        title: tr('Параллелепипед'),
        group: tr('Призмы и параллелепипеды'),
        note: tr('ABCDA₁B₁C₁D₁, в основании параллелограмм ABCD. Если A₁ проектируется в вершину A, параллелепипед прямой.'),
        noteFor: (name) =>
          tr('{{0}}, в основании параллелограмм {{1}}. Если {{2}} проектируется в вершину {{3}}, параллелепипед прямой.', [
            ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'].map(name).join(''),
            ['A', 'B', 'C', 'D'].map(name).join(''),
            name('A1'),
            name('A'),
          ]),
        base: 'parallelogram',
        topVertex: 'A₁',
        perpendicular: tr('боковое ребро AA₁ перпендикулярно плоскости основания'),
        sideB: 'AD',
        angleLabel: '∠BAD',
        shape: 'prism',
        names: ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'],
        defaultH: '4',
        defaultFoot: 'mid-AB',
      },
      {
        id: 'general-prism',
        title: tr('Произвольная треугольная призма'),
        group: tr('Призмы и параллелепипеды'),
        note: tr('ABCA₁B₁C₁, треугольное основание и положение вершины A₁. Если A₁ проектируется в вершину A, призма прямая.'),
        noteFor: (name) =>
          tr('{{0}}, треугольное основание и положение вершины {{1}}. Если {{1}} проектируется в вершину {{2}}, призма прямая.', [
            ['A', 'B', 'C', 'A1', 'B1', 'C1'].map(name).join(''),
            name('A1'),
            name('A'),
          ]),
        base: 'triangle',
        topVertex: 'A₁',
        perpendicular: tr('боковое ребро AA₁ перпендикулярно плоскости основания'),
        sideB: 'AC',
        angleLabel: '∠BAC',
        shape: 'prism',
        names: ['A', 'B', 'C', 'A1', 'B1', 'C1'],
        defaultH: '5',
        defaultFoot: 'mid-AB',
      },
      {
        id: 'parallelogram-pyramid',
        title: tr('Пирамида с параллелограммом в основании'),
        group: tr('Пирамиды и тетраэдры'),
        note: tr('SABCD, в основании параллелограмм ABCD, S — над выбранной точкой основания.'),
        noteFor: (name) =>
          tr('{{0}}, в основании параллелограмм {{1}}, {{2}} — над выбранной точкой основания.', [
            ['S', 'A', 'B', 'C', 'D'].map(name).join(''),
            ['A', 'B', 'C', 'D'].map(name).join(''),
            name('S'),
          ]),
        base: 'parallelogram',
        topVertex: 'S',
        perpendicular: tr('боковое ребро SA перпендикулярно плоскости основания'),
        sideB: 'AD',
        angleLabel: '∠BAD',
        shape: 'pyramid',
        names: ['A', 'B', 'C', 'D', 'S'],
        defaultH: '4',
        defaultFoot: 'center',
      },
      {
        id: 'general-triangular-pyramid',
        title: tr('Произвольная треугольная пирамида'),
        group: tr('Пирамиды и тетраэдры'),
        note: tr('SABC, треугольное основание и положение вершины S.'),
        noteFor: (name) =>
          tr('{{0}}, треугольное основание и положение вершины {{1}}.', [['S', 'A', 'B', 'C'].map(name).join(''), name('S')]),
        base: 'triangle',
        topVertex: 'S',
        perpendicular: tr('боковое ребро SA перпендикулярно плоскости основания'),
        sideB: 'AC',
        angleLabel: '∠BAC',
        shape: 'pyramid',
        names: ['A', 'B', 'C', 'S'],
        defaultH: '4',
        defaultFoot: 'centroid',
      },
      {
        id: 'general-tetrahedron',
        title: tr('Произвольный тетраэдр'),
        group: tr('Пирамиды и тетраэдры'),
        note: tr('ABCD, основание ABC и положение вершины D либо шесть рёбер.'),
        noteFor: (name) =>
          tr('{{0}}, основание {{1}} и положение вершины {{2}} либо шесть рёбер.', [
            ['A', 'B', 'C', 'D'].map(name).join(''),
            ['A', 'B', 'C'].map(name).join(''),
            name('D'),
          ]),
        base: 'triangle',
        topVertex: 'D',
        perpendicular: tr('ребро DA перпендикулярно плоскости ABC'),
        sideB: 'AC',
        angleLabel: '∠BAC',
        shape: 'pyramid',
        names: ['A', 'B', 'C', 'D'],
        defaultH: '4',
        defaultFoot: 'centroid',
      },
    ] as GeneralBodySpec[]
  ).map((spec) => [spec.id, generalBodyTemplate(spec)]),
);
