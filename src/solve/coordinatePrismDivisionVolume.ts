import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, valueInContextTex } from '../math/format';
import { RAD_ONE, RAD_ZERO, radAbs, radEq, radMul, radMulRat, radSign, radSqrtRat, radSquare, radSub, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { abbreviatedLabel, abbreviatedName, vectorTex } from './helpers';
import { prismBaseDivisions } from './prismBaseDivisions';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

const HALF = radMulRat(RAD_ONE, rat(1n, 2n));

/** A triangular prism from equal divisions of the corresponding edges of two native bases. */
export function coordinatePrismDivisionVolume(input: SolveInput, points: readonly Pt[], volume: Rad): SolutionStep[] | null {
  const divisions = prismBaseDivisions(input, points);
  if (!divisions) return null;
  const {
    source,
    lower,
    upper: [aTop],
    pairs,
  } = divisions;
  const [a, b, c] = lower;

  const [k, l, m] = pairs.map(({ base }) => base.point);
  const [t, u, v] = pairs.map(({ base }) => base.share);
  const baseTriangle = [k, l, m];
  const topTriangle = pairs.map(({ top }) => top.point);
  const kl = [radSub(radSub(RAD_ONE, u), t), u];
  const km = [radSub(RAD_ZERO, t), radSub(RAD_ONE, v)];
  const ratio = radAbs(radSub(radMul(kl[0], km[1]), radMul(kl[1], km[0])));
  const originalArea = radMulRat(radMul(radSquare(source.side), radSqrtRat(rat(3n))), rat(1n, 4n));
  const baseArea = radMul(ratio, originalArea);
  if (radSign(ratio) === 0 || !radEq(radMul(baseArea, source.height), volume)) return null;

  const name = (point: Pt) => escapeName(point.name);
  const label = (points: readonly Pt[]) => abbreviatedLabel(points.map((point) => displayName(point.name)));
  const area = (points: readonly Pt[]) => `S_{${abbreviatedName(points.map(name))}}`;
  const triangle = (points: readonly Pt[], color: 'a' | 'b' | 'aux'): Cue => ({
    kind: 'polygon',
    points: points.map(({ position }) => position),
    label: label(points),
    color,
  });
  const vector = (from: Pt, to: Pt): Cue => ({
    kind: 'vector',
    from: from.position,
    to: to.position,
    label: label([from, to]),
    color: 'aux',
  });
  const pairTex = (x: Rad, y: Rad) => `\\left(${radToTex(x)};\\,${radToTex(y)}\\right)`;
  const determinantRows = [kl, km].map((row) => row.map(radToTex).join('&')).join('\\\\');
  const determinant = `\\left|\\det\\begin{pmatrix}${determinantRows}\\end{pmatrix}\\right|`;
  const sourceAreaLine = `${area(lower)}=\\frac{\\sqrt{3}}4\\cdot${valueInContextTex(source.side, 'power-base')}^2=${radToTex(originalArea)}`;
  const midpointSides = radEq(u, HALF) && radEq(v, HALF);
  const coordinateFrame: SolutionStep = {
    id: 'polyhedron-prism-edge-divisions',
    title: tr('Координаты в плоскости основания'),
    lines: [
      `(\\vec e_1,\\vec e_2)=(${vectorTex(a, b)},${vectorTex(a, c)})`,
      `${name(k)}${pairTex(t, RAD_ZERO)},\\quad ${name(l)}${pairTex(radSub(RAD_ONE, u), u)}`,
      `${name(m)}${pairTex(RAD_ZERO, radSub(RAD_ONE, v))}`,
    ],
    note: tr(
      'Берём начало в {{0}} и два вектора вдоль сторон. У вершин исходного треугольника координаты (0; 0), (1; 0), (0; 1). Координаты каждой выбранной точки получаем делением соответствующей стороны в заданном отношении.',
      [displayName(a.name)],
    ),
    cues: [triangle(lower, 'aux'), triangle(baseTriangle, 'a'), vector(a, b), vector(a, c)],
  };
  const areaStep: SolutionStep = midpointSides
    ? {
        id: 'polyhedron-prism-division-area',
        title: tr('Площадь основания {{0}}', [label(baseTriangle)]),
        lines: [
          `${vectorTex(m, l)}=\\tfrac12${vectorTex(a, b)},\\qquad ${vectorTex(m, k)}=${valueInContextTex(t, 'factor')}${vectorTex(a, b)}-\\tfrac12${vectorTex(a, c)}`,
          `${vectorTex(m, l)}\\times${vectorTex(m, k)}=-\\tfrac14\\bigl(${vectorTex(a, b)}\\times${vectorTex(a, c)}\\bigr)`,
          sourceAreaLine,
        ],
        note: tr(
          'Две середины дают {{0}}, параллельный {{1}}. Составляющая {{2}} вдоль {{1}} в векторном произведении исчезает. Длина нового векторного произведения и площадь нового треугольника составляют четверть исходных.',
          [label([m, l]), label([a, b]), label([m, k])],
        ),
        cues: [triangle(lower, 'aux'), triangle(baseTriangle, 'a'), vector(m, l), vector(m, k), vector(a, b), vector(a, c)],
      }
    : {
        id: 'polyhedron-prism-division-area',
        title: tr('Площадь основания {{0}}', [label(baseTriangle)]),
        lines: [
          `${vectorTex(k, l)}:${pairTex(kl[0], kl[1])},\\quad ${vectorTex(k, m)}:${pairTex(km[0], km[1])}`,
          `\\frac{${area(baseTriangle)}}{${area(lower)}}=${determinant}=${radToTex(ratio)}`,
          sourceAreaLine,
        ],
        note: tr(
          'Векторное произведение базисных векторов умножается на определитель из координат двух сторон нового треугольника. Площади равны половинам длин этих произведений, поэтому их отношение равно модулю определителя.',
        ),
        cues: [triangle(lower, 'aux'), triangle(baseTriangle, 'a'), vector(k, l), vector(k, m)],
      };
  return [
    ...(midpointSides ? [] : [coordinateFrame]),
    {
      id: 'polyhedron-prism-matching-bases',
      title: tr('Два основания призмы'),
      lines: [
        `${[...pairs.map(({ base, top }) => vectorTex(base.point, top.point)), vectorTex(a, aTop)].join('=')}`,
        `h=${name(a)}${name(aTop)}=${radToTex(source.height)}`,
      ],
      note: tr(
        'Перенос из нижнего основания исходной призмы в верхнее сохраняет доли на соответствующих рёбрах. Он переводит {{0}} в {{1}}, поэтому их выпуклая оболочка — прямая призма той же высоты.',
        [label(baseTriangle), label(topTriangle)],
      ),
      cues: [
        triangle(baseTriangle, 'a'),
        triangle(topTriangle, 'b'),
        vector(a, aTop),
        ...pairs.map(({ base, top }) => vector(base.point, top.point)),
      ],
    },
    areaStep,
    {
      id: 'polyhedron-volume',
      title: tr('Объём'),
      lines: [
        `${area(baseTriangle)}=${valueInContextTex(ratio, 'factor')}\\cdot${valueInContextTex(originalArea, 'factor')}=${radToTex(baseArea)}`,
        `V=${area(baseTriangle)}h=${valueInContextTex(baseArea, 'factor')}\\cdot${valueInContextTex(source.height, 'factor')}=${radToTex(volume)}`,
      ],
      note: tr('Умножаем площадь основания на высоту призмы.'),
      cues: [triangle(baseTriangle, 'a'), triangle(topTriangle, 'b'), vector(a, aTop)],
    },
  ];
}
