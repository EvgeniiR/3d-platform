import { classifyPolygon } from '../geometry/polygonKind';
import { polygonAreaVector } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, rootValue, valueInContextTex, vecToTex, type RootValue } from '../math/format';
import { RAD_ONE, radAdd, radCmp, radDiv, radEq, radIsZero, radMul, radMulRat, radSign, radSquare, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCross, vDot, vEq, vLenSq, vScale, vSub } from '../math/vec3';
import type { CoordinateOperations } from './coordinateOperations';
import { coordinateCrossLines, lengthDerivation, vectorTex } from './helpers';
import { vectorLine } from './planeSteps';
import type { Cue, Pt } from './types';

type Side = readonly [Pt, Pt];

interface FaceAreaPresentation {
  lines: string[];
  note: string;
  cues: Cue[];
}

function sideName([a, b]: Side): string {
  return escapeName(a.name) + escapeName(b.name);
}

function sideVector([a, b]: Side) {
  return vSub(b.position, a.position);
}

function sideCue([a, b]: Side, color: 'a' | 'b'): Cue {
  return { kind: 'segment', from: a.position, to: b.position, color, label: displayName(a.name) + displayName(b.name) };
}

function rightCorner(first: Side, second: Side): Cue {
  return { kind: 'angle', at: first[0].position, toward1: first[1].position, toward2: second[1].position, color: 'b' };
}

export function vectorRatio(value: V3, reference: V3) {
  const component = (['x', 'y', 'z'] as const).find((axis) => !radIsZero(reference[axis]));
  const ratio = component && radDiv(value[component], reference[component]);
  return ratio && vEq(value, vScale(reference, ratio)) ? ratio : null;
}

/** A convex pentagon may leave three corners of a rectangle and one point on each extended side. */
export function clippedRectangleCompletion(corners: readonly Pt[], area: RootValue) {
  if (corners.length !== 5) return null;
  for (let i = 0; i < corners.length; i++) {
    const [a, b, e, f, d] = [0, 1, 2, 3, 4].map((offset) => corners[(i + offset) % 5]);
    const first: Side = [a, b];
    const second: Side = [a, d];
    const fringe1: Side = [b, e];
    const fringe2: Side = [d, f];
    const u = sideVector(first);
    const v = sideVector(second);
    if (!radIsZero(vDot(u, v))) continue;
    const k = vectorRatio(sideVector(fringe1), v);
    const l = vectorRatio(sideVector(fringe2), u);
    if (!k || !l || ![k, l].every((ratio) => radSign(ratio) > 0 && radCmp(ratio, RAD_ONE) < 0)) continue;
    const fraction = radSub(RAD_ONE, radMulRat(radMul(radSub(RAD_ONE, k), radSub(RAD_ONE, l)), rat(1n, 2n)));
    const firstSquared = vLenSq(u);
    const secondSquared = vLenSq(v);
    if (!radEq(area.underRoot, radMul(radSquare(fraction), radMul(firstSquared, secondSquared)))) continue;

    return { corners: [a, b, d], cuts: [e, f], missing: vAdd(b.position, v), first, second, fringe1, fringe2, u, v, k, l };
  }
  return null;
}

function clippedRectangleArea(corners: readonly Pt[], areaName: string, area: RootValue): FaceAreaPresentation | null {
  const shape = clippedRectangleCompletion(corners, area);
  if (!shape) return null;
  const {
    first,
    second,
    fringe1,
    fringe2,
    missing,
    u,
    v,
    k,
    l,
    cuts: [e, f],
  } = shape;
  const firstSquared = vLenSq(u);
  const secondSquared = vLenSq(v);
  const name1 = sideName(first);
  const name2 = sideName(second);
  const excess1 = `${name2}-${sideName(fringe1)}`;
  const excess2 = `${name1}-${sideName(fringe2)}`;
  const length = (squared: ReturnType<typeof vLenSq>) => valueInContextTex(rootValue(squared), 'factor');
  const number1 = length(firstSquared);
  const number2 = length(secondSquared);
  const missingLeg1 = length(vLenSq(vSub(missing, e.position)));
  const missingLeg2 = length(vLenSq(vSub(missing, f.position)));
  return {
    lines: [
      vectorLine(...first, u),
      vectorLine(...second, v),
      `${vectorTex(...first)}\\cdot ${vectorTex(...second)}=0`,
      `${vectorTex(...fringe1)}=${radToTex(k)}${vectorTex(...second)}`,
      `${vectorTex(...fringe2)}=${radToTex(l)}${vectorTex(...first)}`,
      `${areaName}=${name1}\\cdot ${name2}-\\dfrac{(${excess1})(${excess2})}2`,
      `${areaName}=${number1}\\cdot ${number2}-\\dfrac{${missingLeg1}\\cdot ${missingLeg2}}2=${area.tex}`,
    ],
    note: tr(
      'Достраиваем прямоугольник на двух перпендикулярных сторонах. Коэффициенты векторов между 0 и 1 помещают две другие вершины на его сторонах. Вычитаем площадь отсечённого прямоугольного треугольника.',
    ),
    cues: [
      sideCue(first, 'a'),
      sideCue(second, 'a'),
      rightCorner(first, second),
      ...[e.position, f.position].map((from): Cue => ({ kind: 'segment', from, to: missing, color: 'aux', dashed: true })),
    ],
  };
}

/** Route simple hull faces through their own area formula, checked against the exact contour. */
export function coordinateFaceArea(
  corners: readonly Pt[],
  areaName: string,
  area: RootValue,
  operations: CoordinateOperations,
  step: string,
): FaceAreaPresentation | null {
  if (corners.length < 3 || corners.length > 5) return null;
  const polygon = corners.map(({ position }) => position);
  const use = (presentation: FaceAreaPresentation): FaceAreaPresentation => {
    operations.measureArea(corners, polygonAreaVector(polygon), step, areaName);
    return presentation;
  };
  if (corners.length === 5) {
    const clipped = clippedRectangleArea(corners, areaName, area);
    return clipped && use(clipped);
  }
  const kind = classifyPolygon(polygon);
  const side = (i: number, offset: number): Side => [corners[i], corners[(i + offset + corners.length) % corners.length]];
  const productAndLength = (first: Side, second: Side) => {
    const product = operations.cross(first, second, step);
    const name = product.use.establishes ? product.operation.symbol : '\\vec w';
    const length = lengthDerivation(name, product.raw, true);
    return { name, length: length.value, lines: [...coordinateCrossLines(product, name), ...length.lines] };
  };
  const triangle = corners.length === 3;
  if (kind.rightAngles.length && (triangle || kind.code === 'rectangle' || kind.code === 'square')) {
    const at = kind.rightAngles[0];
    const first = side(at, 1);
    const second = side(at, -1);
    const u = sideVector(first);
    const v = sideVector(second);
    const firstSquared = vLenSq(u);
    const secondSquared = vLenSq(v);
    const squared = radMul(firstSquared, secondSquared);
    if (!radEq(area.underRoot, triangle ? radMulRat(squared, rat(1n, 4n)) : squared)) return null;
    const factor = (value: RootValue) => valueInContextTex(value, 'factor');
    const quantities = `${factor(rootValue(firstSquared))}\\cdot ${factor(rootValue(secondSquared))}`;
    const names = `${sideName(first)}\\cdot ${sideName(second)}`;
    return use({
      lines: [
        triangle ? vectorLine(...first, u) : `${vectorTex(...first)}=${vectorTex(...side((at + 3) % 4, -1))}=${vecToTex(u)}`,
        triangle ? vectorLine(...second, v) : `${vectorTex(...second)}=${vectorTex(...side((at + 1) % 4, 1))}=${vecToTex(v)}`,
        `${vectorTex(...first)}\\cdot ${vectorTex(...second)}=0`,
        triangle ? `${areaName}=\\dfrac{${names}}2=\\dfrac{${quantities}}2=${area.tex}` : `${areaName}=${names}=${quantities}=${area.tex}`,
      ],
      note: triangle
        ? tr(
            'Скалярное произведение векторов сторон равно нулю. Площадь прямоугольного треугольника равна половине произведения длин катетов.',
          )
        : tr(
            'Противоположные стороны попарно параллельны, а векторы соседних сторон перпендикулярны. Грань — прямоугольник, перемножаем длины соседних сторон.',
          ),
      cues: [sideCue(first, 'a'), sideCue(second, 'b'), rightCorner(first, second)],
    });
  }

  if (triangle) {
    const first = side(0, 1);
    const second = side(0, -1);
    const product = productAndLength(first, second);
    return use({
      lines: [...product.lines, `${areaName}=\\dfrac{\\left|${product.name}\\right|}{2}=\\dfrac{${product.length.tex}}{2}=${area.tex}`],
      note: tr('Площадь треугольника равна половине длины векторного произведения векторов двух его сторон.'),
      cues: [sideCue(first, 'a'), sideCue(second, 'b')],
    });
  }
  if (kind.parallelSides.length !== 1) return null;
  const [i, j] = kind.parallelSides[0];
  if (j !== i + 2) return null;
  const longFirst = radCmp(vLenSq(sideVector(side(i, 1))), vLenSq(sideVector(side(j, 1)))) >= 0;
  const start = longFirst ? i : j;
  const [a, b, c, d] = [0, 1, 2, 3].map((offset) => corners[(start + offset) % 4]);
  const long: Side = [a, b];
  const short: Side = [d, c];
  const u = sideVector(long);
  const v = sideVector(short);
  const ratio = vectorRatio(v, u);
  if (!ratio || radSign(ratio) <= 0) return null;
  const offset: Side = [a, d];
  const reach = sideVector(offset);
  const crossSquared = vLenSq(vCross(u, reach));
  const fraction = radMulRat(radAdd(RAD_ONE, ratio), rat(1n, 2n));
  if (!radEq(area.underRoot, radMul(radSquare(fraction), crossSquared))) return null;

  const ratioTex = radToTex(ratio);
  const bases = `${vectorTex(...short)}=${vecToTex(v)}=${ratioTex}${vectorTex(...long)}`;
  const baseCues = [sideCue(long, 'a'), sideCue(short, 'a')];
  const secondOffset: Side = [b, c];
  const perpendicular = radIsZero(vDot(u, reach)) ? offset : radIsZero(vDot(u, sideVector(secondOffset))) ? secondOffset : null;
  if (perpendicular) {
    const heightVector = sideVector(perpendicular);
    const heightBase: Side = perpendicular[0] === a ? long : [b, a];
    const longLength = rootValue(vLenSq(u));
    const shortLength = rootValue(vLenSq(v));
    const height = rootValue(vLenSq(heightVector));
    return use({
      lines: [
        vectorLine(...long, u),
        bases,
        vectorLine(...perpendicular, heightVector),
        `${vectorTex(...long)}\\cdot ${vectorTex(...perpendicular)}=0`,
        `${areaName}=\\dfrac{${sideName(long)}+${sideName(short)}}2\\cdot ${sideName(perpendicular)}`,
        `${areaName}=\\dfrac{${longLength.tex}+${shortLength.tex}}2\\cdot ${valueInContextTex(height, 'factor')}=${area.tex}`,
      ],
      note: tr(
        'Пропорциональные векторы задают параллельные основания трапеции. Перпендикулярная к ним боковая сторона — её высота. Умножаем полусумму оснований на высоту.',
      ),
      cues: [...baseCues, sideCue(perpendicular, 'b'), rightCorner(heightBase, perpendicular)],
    });
  }

  const product = productAndLength(long, offset);
  return use({
    lines: [
      bases,
      ...product.lines,
      `${areaName}=\\dfrac{1+${ratioTex}}2\\left|${product.name}\\right|=${radToTex(fraction)}\\cdot ${valueInContextTex(product.length, 'factor')}=${area.tex}`,
    ],
    note: tr(
      'Пропорциональные векторы задают основания трапеции. Длина векторного произведения равна произведению большего основания на высоту. В формуле площади берём полусумму оснований.',
    ),
    cues: [...baseCues, sideCue(offset, 'b')],
  });
}
