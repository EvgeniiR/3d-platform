import { tr } from '../i18n/messages';
import { footOnLine } from '../geometry/section';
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
  const { source } = divisions;
  const otherShares = divisions.pairs.map(({ base }) => base.share).filter((share) => !radEq(share, HALF));
  const midpointSides = otherShares.length <= 1;
  // Place the point that may differ from a midpoint on the first side of the source triangle.
  const firstSide = midpointSides
    ? Math.max(
        0,
        divisions.pairs.findIndex(({ base }) => !radEq(base.share, HALF)),
      )
    : 0;
  const inOrder = <T>(cycle: readonly T[]): [T, T, T] => [cycle[firstSide], cycle[(firstSide + 1) % 3], cycle[(firstSide + 2) % 3]];
  const lower = inOrder(divisions.lower),
    [aTop] = inOrder(divisions.upper),
    pairs = inOrder(divisions.pairs);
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
  if (midpointSides && !radEq(ratio, radSquare(HALF))) return null;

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
  const areaLine = `${area(baseTriangle)}=${valueInContextTex(ratio, 'factor')}\\cdot${valueInContextTex(originalArea, 'factor')}=${radToTex(baseArea)}`;
  const allMidpoints = otherShares.length === 0;
  const feet =
    midpointSides && !allMidpoints ? [footOnLine(c.position, a.position, b.position), footOnLine(k.position, m.position, l.position)] : [];
  const heightCues: Cue[] = feet.flatMap((foot, index) =>
    foot ? [{ kind: 'segment', from: [c, k][index].position, to: foot, color: index === 0 ? 'b' : 'a' }] : [],
  );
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
          `${name(m)}${name(l)}\\parallel ${name(a)}${name(b)},\\quad ${name(m)}${name(l)}=\\tfrac12${name(a)}${name(b)}`,
          ...(allMidpoints
            ? [`\\triangle ${[k, l, m].map(name).join('')}\\sim\\triangle ${[c, a, b].map(name).join('')}`]
            : [`d(${name(k)},${name(m)}${name(l)})=\\tfrac12 d(${name(c)},${name(a)}${name(b)})`]),
          sourceAreaLine,
          areaLine,
        ],
        note: allMidpoints
          ? tr(
              'Три средние линии образуют треугольник, подобный исходному. Его стороны вдвое короче, а площадь составляет четверть исходной.',
            )
          : tr(
              'Средняя линия {{0}} параллельна {{1}}, вдвое короче и лежит на половине высоты исходного треугольника. Точка {{2}} лежит на {{1}}, поэтому у нового треугольника и основание, и высота вдвое меньше. Его площадь составляет четверть исходной.',
              [label([m, l]), label([a, b]), displayName(k.name)],
            ),
        cues: [triangle(lower, 'aux'), triangle(baseTriangle, 'a'), ...heightCues],
      }
    : {
        id: 'polyhedron-prism-division-area',
        title: tr('Площадь основания {{0}}', [label(baseTriangle)]),
        lines: [
          `${vectorTex(k, l)}:${pairTex(kl[0], kl[1])},\\quad ${vectorTex(k, m)}:${pairTex(km[0], km[1])}`,
          `\\frac{${area(baseTriangle)}}{${area(lower)}}=${determinant}=${radToTex(ratio)}`,
          sourceAreaLine,
          areaLine,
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
        `V=${area(baseTriangle)}h=${valueInContextTex(baseArea, 'factor')}\\cdot${valueInContextTex(source.height, 'factor')}=${radToTex(volume)}`,
      ],
      note: tr('Умножаем площадь основания на высоту призмы.'),
      cues: [triangle(baseTriangle, 'a'), triangle(topTriangle, 'b'), vector(a, aTop)],
    },
  ];
}
