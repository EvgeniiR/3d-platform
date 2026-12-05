import { polyhedronKindLabel, type PolyhedronKind } from '../geometry/polyhedronKind';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { radEq, radFromRat, radIsZero, radMul } from '../math/rad';
import { rat } from '../math/rational';
import { vLenSq, vSub } from '../math/vec3';
import { coordinateSymbols } from './dimensions';
import { abbreviatedLabel, abbreviatedName, equalityChainTex, factorTex, vectorTex } from './helpers';
import { prismBaseDivisions } from './prismBaseDivisions';
import { templateCoordinateSteps } from './templateCoordinates';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

const HALF = radFromRat(rat(1n, 2n));
const name = ({ name }: Pt) => escapeName(name);
const label = (points: readonly Pt[]) => abbreviatedLabel(points.map(({ name }) => displayName(name)));
const plane = (points: readonly Pt[]) => `(${abbreviatedName(points.map(name))})`;

function triangle(points: readonly Pt[], color: Cue['color']): Cue {
  return { kind: 'polygon', points: points.map(({ position }) => position), color, filled: true, label: label(points) };
}

function side(from: Pt, to: Pt, color: Cue['color']): Extract<Cue, { kind: 'segment' }> {
  return { kind: 'segment', from: from.position, to: to.position, color, label: label([from, to]) };
}

/** A single vertical translation gives both the upper ring and the rightness of the prism. */
export function coordinatePrismDivisionKind(input: SolveInput, points: readonly Pt[], kind: PolyhedronKind): SolutionStep[] | null {
  if (kind.n !== 3 || (kind.code !== 'regular-prism' && kind.code !== 'right-prism')) return null;
  const divisions = prismBaseDivisions(input, points);
  if (!divisions) return null;
  const { source, lower, upper, pairs, shift } = divisions;
  if (!radIsZero(shift.x) || !radIsZero(shift.y) || !radEq(shift.z, source.height)) return null;
  if (lower.some(({ position }) => !radIsZero(position.z))) return null;
  const frame = templateCoordinateSteps(input, lower);
  if (!lower.every(({ id }) => frame.derivedIds.has(id))) return null;

  const bases = pairs.map(({ base }) => base.point);
  const tops = pairs.map(({ top }) => top.point);
  const midpoint = pairs.every(({ base }) => radEq(base.share, HALF));
  const z = coordinateSymbols(input.scale)[2];
  const lateralCues = pairs.map(({ base, top }) => side(base.point, top.point, 'result'));
  const baseCues = [triangle(bases, 'a'), triangle(tops, 'b')];
  const sides = bases.map((from, i) => [from, bases[(i + 1) % 3]] as const);
  const sideNames = sides.map(([from, to]) => name(from) + name(to));
  const displacements = sides.map(([from, to]) => vSub(to.position, from.position));
  const squares = displacements.map(vLenSq);
  const regular = kind.code === 'regular-prism';
  if (squares.every((square) => radEq(square, squares[0])) !== regular) return null;
  const average = (from: Pt, to: Pt) => `\\dfrac{${name(from)}+${name(to)}}{2}`;
  const [a, b, c] = lower.map(name);
  const [k, l] = bases.map(name);
  const halfSide = `\\tfrac12${vectorTex(lower[0], lower[2])}`;
  const sideLines = midpoint
    ? [
        equalityChainTex([vectorTex(bases[0], bases[1]), `${l}-${k}`, `\\dfrac{(${b}+${c})-(${a}+${b})}{2}`, halfSide]),
        ...sides.slice(1).map(([from, to], i) => `${vectorTex(from, to)}=\\tfrac12${vectorTex(lower[i + 1], lower[i])}`),
        `${sideNames.join('=')}=\\dfrac{${radToTex(source.side)}}{2}=${radToTex(radMul(source.side, HALF))}`,
      ]
    : displacements.map((displacement, i) =>
        equalityChainTex([
          `${sideNames[i]}^2`,
          `\\left\\lVert${vecToTex(displacement)}\\right\\rVert^2`,
          radToTex(squares[i]),
        ]),
      );

  const regularity = midpoint
    ? tr('При вычитании радиус-векторов соседних середин сокращается общий конец двух рёбер. Длины трёх новых сторон равны половине стороны исходного равностороннего треугольника.')
    : regular
      ? tr('Три равные стороны образуют правильный треугольник.')
      : tr('У основания есть стороны разной длины, поэтому основание и призма не являются правильными.');
  const h = radToTex(source.height);
  const translation = '\\vec d';
  const verticalEdge = vectorTex(lower[0], upper[0]);
  const perpendicular = `${translation}\\perp${plane(bases)}`;
  const levels = (height: string) => `${plane(bases)}:\\ ${z}=0,\\quad ${plane(tops)}:\\ ${z}=${height}`;
  const translated = ({ base }: (typeof pairs)[number]) => `${name(base.point)}+${translation}`;
  return [
    ...(midpoint ? [] : frame.steps),
    {
      id: 'prism-base-divisions',
      title: midpoint ? tr('Радиус-векторы середин') : tr('Координаты точек нижнего основания'),
      lines: midpoint
        ? [
            `${plane(lower)}:\\ ${z}=0`,
            ...pairs.map(({ base }, i) => `${name(base.point)}=${average(lower[i], lower[(i + 1) % 3])}`),
          ]
        : pairs.map(({ base }, i) => {
            const from = lower[i];
            const to = lower[(i + 1) % 3];
            const expression = `${name(from)}+${factorTex(base.share)}${vectorTex(from, to)}`;
            return equalityChainTex([name(base.point), expression, vecToTex(base.point.position)]);
          }),
      note: midpoint
        ? tr('Буквы в формулах обозначают радиус-векторы точек. Для середины берём полусумму радиус-векторов концов ребра. Три середины сторон основания образуют треугольник.')
        : tr('Делим расстояние от начала ребра до точки на длину всего ребра. Умножаем вектор ребра на эту долю и прибавляем к координатам его начала.'),
      cues: [
        ...(midpoint ? [{ kind: 'coordinate-frame', color: 'aux' } as const] : []),
        triangle(lower, 'aux'),
        triangle(bases, 'a'),
        ...bases.map((point): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'a' })),
      ],
    },
    {
      id: 'prism-vertical-translation',
      title: tr('Два основания призмы'),
      lines: midpoint
        ? [
            `${verticalEdge}=${translation}=(0;0;${h})`,
            equalityChainTex([
              name(tops[0]),
              average(upper[0], upper[1]),
              `\\dfrac{(${a}+${translation})+(${b}+${translation})}{2}`,
              translated(pairs[0]),
            ]),
            pairs.slice(1).map((pair) => `${name(pair.top.point)}=${translated(pair)}`).join(',\\qquad '),
            levels(h),
            perpendicular,
          ]
        : [
            `${verticalEdge}=${translation}=(0;0;h)`,
            `h=${h}`,
            equalityChainTex([...pairs.map(({ base, top }) => vectorTex(base.point, top.point)), translation]),
            levels('h'),
            perpendicular,
          ],
      note: midpoint
        ? tr(
            'Боковые рёбра исходной призмы задают один перенос на вектор d. Прибавляем d к каждому концу ребра, тогда та же прибавка получается у середины. Треугольники лежат на двух уровнях, а d перпендикулярен их плоскостям, поэтому их выпуклая оболочка — прямая призма.',
          )
        : tr(
            'Перенос на вектор d сохраняет долю на каждом ребре. Три точки внутри разных сторон образуют треугольник. Выпуклая оболочка этого треугольника и его образа — прямая призма, поскольку d перпендикулярен плоскостям оснований.',
          ),
      cues: [
        ...baseCues,
        side(lower[0], upper[0], 'aux'),
        ...lateralCues.map((cue) => ({ ...cue, kind: 'vector' as const })),
      ],
    },
    {
      id: 'kind-facts',
      title: tr('Правильность основания'),
      lines: sideLines,
      note: tr('{{0}} Многогранник {{1}} — {{2}}.', [
        regularity,
        label([...bases, ...tops]),
        polyhedronKindLabel(kind),
      ]),
      cues: [...baseCues, ...lateralCues, ...sides.map(([from, to]) => side(from, to, 'a'))],
    },
  ];
}
