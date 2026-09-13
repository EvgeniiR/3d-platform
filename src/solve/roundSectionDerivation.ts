/** Displayed radius and area arguments for the existing exact round sections. */
import type { MeasureScale } from '../math/dimension';
import { coordinateSymbols } from './dimensions';
import type { Plane } from '../geometry/section';
import { displayName, escapeName, lengthAnswer, radToTex, rootValue, simplifyDirection, valueInContextTex, vecToTex } from '../math/format';
import { radDiv, radFromInt, radIsZero, radSign, radSub } from '../math/rad';
import { vDot, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import type { BodyGeometry } from '../model/bodies';
import { factorTex } from './helpers';
import type { Cue, Pt, SolutionStep } from './types';

function normalEquation(plane: Plane, scale?: MeasureScale | null): { normal: V3; equation: string; constant: ReturnType<typeof vDot> } {
  let normal = simplifyDirection(plane.normal).vector;
  const first = (['x', 'y', 'z'] as const).find(axis => !radIsZero(normal[axis]))!;
  if (radSign(normal[first]) < 0) normal = vScale(normal, radFromInt(-1));
  const constant = vDot(normal, plane.point);
  const symbols = coordinateSymbols(scale);
  const terms = (['x', 'y', 'z'] as const).filter(axis => !radIsZero(normal[axis]))
    .map(axis => `${radToTex(normal[axis]) === '1' ? '' : radToTex(normal[axis]) === '-1' ? '-' : factorTex(normal[axis])}${symbols[(['x', 'y', 'z'] as const).indexOf(axis)]}`).join('+').replaceAll('+-', '-');
  return { normal, equation: `${terms}=${radToTex(constant)}`, constant };
}

function coordinateAxis(normal: V3): 'x' | 'y' | 'z' | null {
  const axes = (['x', 'y', 'z'] as const).filter(axis => !radIsZero(normal[axis]));
  return axes.length === 1 ? axes[0] : null;
}

/** A computed plane equation is an intermediate result, never an extra given. */
export function roundSectionPlaneStep(plane: Plane, selected: readonly Pt[], scale?: MeasureScale | null): SolutionStep {
  const { normal, equation } = normalEquation(plane, scale);
  const axis = coordinateAxis(normal);
  const axisLabel = axis ? coordinateSymbols(scale)[(['x', 'y', 'z'] as const).indexOf(axis)] : null;
  if (axis) return {
    id: 'body-section-plane', title: 'Плоскость сечения',
    lines: [`\\alpha:\\quad ${equation}`],
    note: `Все три неколлинеарные точки имеют одну и ту же координату ${axisLabel}, поэтому задают эту плоскость. Она перпендикулярна оси ${axisLabel}.`,
    cues: [{ kind: 'plane', plane, color: 'a', label: 'α' }],
  };
  const names = selected.map(point => escapeName(point.name));
  const cross = `\\overrightarrow{${names[0]}${names[1]}}\\times\\overrightarrow{${names[0]}${names[2]}}`;
  return {
    id: 'body-section-plane', title: 'Плоскость сечения',
    note: `Нормаль получаем из векторного произведения ${selected[0].name}${selected[1].name} и ${selected[0].name}${selected[2].name}, сокращая общий ненулевой множитель. В уравнение плоскости с этой нормалью подставляем координаты первой точки; две остальные точки также удовлетворяют полученному уравнению.`,
    cues: [{ kind: 'plane', plane, color: 'a', label: 'α' }],
    // Keep the semantic cross-product expression visible for arbitrary orientations.
    lines: [`\\vec n\\parallel ${cross}`, `\\vec n=${vecToTex(normal)}`, `\\alpha:\\quad ${equation}`],
  };
}

/** Prove a transverse radius before substituting it into the circle area. */
export function roundCircleRadiusSteps(
  body: BodyGeometry,
  plane: Plane,
  center: V3,
  centerName: string,
  radiusSq: BodyGeometry['radiusSq'],
  scale?: MeasureScale | null,
): SolutionStep[] | null {
  const { normal, constant } = normalEquation(plane);
  const coordinate = coordinateAxis(normal);
  const coordinateLabel = coordinate ? coordinateSymbols(scale)[(['x', 'y', 'z'] as const).indexOf(coordinate)] : null;
  const centerTex = escapeName(centerName);
  const centerCue: Cue = { kind: 'point', at: center, label: displayName(centerName), color: 'aux' };
  const planeCue: Cue = { kind: 'plane', plane, color: 'a', label: 'α' };
  const radius = rootValue(radiusSq), bodyRadius = rootValue(body.radiusSq);
  if (body.kind === 'sphere') {
    const gap = radSub(vDot(normal, body.center), constant);
    const distanceSq = vLenSq(vSub(body.center, center));
    const distance = rootValue(distanceSq);
    return [{
      id: 'body-section-distance', title: 'Расстояние от центра шара до плоскости',
      lines: coordinate ? [
        `\\vec c=${vecToTex(body.center)}`, `${centerTex}${vecToTex(center)}`,
        `d=|${factorTex(body.center[coordinate])}-${factorTex(center[coordinate])}|=${lengthAnswer(distance)}`,
        `d^2=${radToTex(distanceSq)}`,
      ] : [
        `\\vec c=${vecToTex(body.center)}`,
        `${centerTex}${vecToTex(center)}`,
        'd^2=\\dfrac{(\\vec n\\cdot\\vec c-k)^2}{|\\vec n|^2}',
        `d^2=\\dfrac{${valueInContextTex(gap, 'power-base')}^2}{${radToTex(vLenSq(normal))}}=${radToTex(distanceSq)}`,
        `d=${lengthAnswer(distance)}`,
      ],
      note: coordinate
        ? `Плоскость α перпендикулярна оси ${coordinateLabel}. Поэтому основание перпендикуляра ${displayName(centerName)} сохраняет две другие координаты центра шара, а его координата ${coordinateLabel} равна значению в уравнении α. Расстояние d — модуль разности этих координат. При d = 0 центры совпадают.`
        : `Здесь c — радиус-вектор центра шара, а k — правая часть найденного уравнения плоскости. ${displayName(centerName)} — основание перпендикуляра из центра шара на α: его координаты получаются из c − n(n·c − k)/|n|². Поэтому это центр круга сечения. Если d = 0, он совпадает с центром шара.`,
      cues: [planeCue, centerCue, { kind: 'segment', from: body.center, to: center, color: 'aux', label: 'd' }],
    }, {
      id: 'body-section-circle', title: radIsZero(distanceSq) ? 'Большой круг' : 'Радиус сечения по теореме Пифагора',
      lines: radIsZero(distanceSq) ? [`R=r=${lengthAnswer(bodyRadius)}`]
        : ['R^2=r^2-d^2', `R^2=${radToTex(body.radiusSq)}-${valueInContextTex(distanceSq, 'subtrahend')}=${radToTex(radiusSq)}`, `R=${lengthAnswer(radius)}`],
      note: radIsZero(distanceSq)
        ? 'Расстояние d = 0: плоскость проходит через центр шара. Её сечение — большой круг с тем же центром и радиусом r.'
        : 'Соединим любую точку окружности с центром шара и с основанием перпендикуляра. Так как d > 0, получаем невырожденный прямоугольный треугольник: гипотенуза r, катеты d и R.',
      cues: [planeCue, centerCue],
    }];
  }
  const far = body.kind === 'cylinder' ? body.top : body.apex;
  const axis = vSub(far, body.base);
  const numerator = vDot(normal, vSub(plane.point, body.base));
  const denominator = vDot(normal, axis);
  const t = radDiv(numerator, denominator);
  if (t === null) return null;
  const ratio = radSub(radFromInt(1), t);
  const h = rootValue(vLenSq(axis));
  const remaining = rootValue(vLenSq(vSub(far, center)));
  const location: SolutionStep = {
    id: 'body-section-axis-intersection', title: 'Положение сечения на оси',
    lines: coordinate ? [
      `${coordinateLabel}_{b}=${radToTex(body.base[coordinate])},\\quad ${coordinateLabel}_{f}=${radToTex(far[coordinate])}`,
      `t=\\dfrac{${factorTex(center[coordinate])}-${factorTex(body.base[coordinate])}}{${factorTex(far[coordinate])}-${factorTex(body.base[coordinate])}}=${radToTex(t)}`,
      `${centerTex}${vecToTex(center)}`,
    ] : [
      `\\vec b=${vecToTex(body.base)}`, `\\vec f=${vecToTex(far)}`,
      `\\vec ${coordinateSymbols(scale)[0]}=\\vec b+t(\\vec f-\\vec b)`,
      `t=\\dfrac{${radToTex(numerator)}}{${factorTex(denominator)}}=${radToTex(t)}`,
      `${centerTex}${vecToTex(center)}`,
    ],
    note: coordinate
      ? `Индексы b и f относятся к центру нижнего основания и ${body.kind === 'cone' ? 'вершине' : 'центру верхнего основания'}. Ось тела параллельна координатной оси ${coordinateLabel}, поэтому перпендикулярна α. Точка ${displayName(centerName)} имеет две неизменные координаты оси и координату ${coordinateLabel} из уравнения α. Доля t равна отношению направленных разностей координат: от нижнего центра до сечения и от нижнего до верхнего конца оси. Значение 0 ≤ t ≤ 1 подтверждает положение внутри тела.`
      : `b и f — радиус-векторы центра нижнего основания и ${body.kind === 'cone' ? 'вершины' : 'центра верхнего основания'}. Направление оси параллельно нормали n, поэтому α перпендикулярна оси. Подставляем прямую ${coordinateSymbols(scale)[0]} = b + t(f − b) в уравнение α: t = (k − n·b)/(n·(f − b)). Полученная точка ${displayName(centerName)} — центр сечения; 0 ≤ t ≤ 1 подтверждает положение внутри тела.`,
    cues: [planeCue, centerCue, { kind: 'segment', from: body.base, to: far, color: 'aux' }],
  };
  if (body.kind === 'cylinder') {
    const atBase = radIsZero(t), atTop = radIsZero(ratio);
    return [location, {
      id: 'body-section-circle', title: atBase || atTop ? 'Сечение совпадает с основанием' : 'Радиус параллельного сечения',
      lines: [`R = r = ${lengthAnswer(bodyRadius)}`],
      note: atBase || atTop
        ? `При t = ${atBase ? '0' : '1'} плоскость сечения совпадает с плоскостью ${atBase ? 'нижнего' : 'верхнего'} основания. Само сечение — это основание цилиндра, поэтому его радиус равен r.`
        : 'При 0 < t < 1 плоскость сечения строго между основаниями и параллельна им. Такое сечение прямого кругового цилиндра равно основанию.',
      cues: [planeCue, centerCue],
    }];
  }
  const baseSection = radIsZero(t);
  return [location, {
    id: 'body-section-circle', title: baseSection ? 'Сечение совпадает с основанием' : 'Радиус сечения из подобия',
    lines: baseSection ? [`R=r=${lengthAnswer(bodyRadius)}`] : [
      `h=${lengthAnswer(h)}`, `h_{\\text{мал}}=(1-t)h=${lengthAnswer(remaining)}`,
      `\\dfrac{R}{r}=\\dfrac{h_{\\text{мал}}}{h}=1-t=${radToTex(ratio)}`,
      `R^2=${valueInContextTex(body.radiusSq, 'factor')}\\cdot ${valueInContextTex(ratio, 'power-base')}^2=${radToTex(radiusSq)}`,
      `R=${lengthAnswer(radius)}`,
    ],
    note: baseSection ? 'При t = 0 плоскость сечения является плоскостью основания, поэтому высота конуса для площади этого сечения не нужна.'
      : 'Проведём осевую плоскость через радиус сечения. В ней радиусы основания и сечения параллельны, а ось перпендикулярна обоим. Прямоугольные треугольники с общей вершиной конуса подобны по двум углам. Поэтому радиусы относятся как высоты малого и исходного конусов; h малого конуса — расстояние от вершины до плоскости сечения.',
    cues: [planeCue, centerCue, { kind: 'segment', from: center, to: far, color: 'aux', label: 'h мал.' }],
  }];
}

export function roundAxialAreaLines(body: Exclude<BodyGeometry, { kind: 'sphere' }>, answer: string): string[] {
  const far = body.kind === 'cylinder' ? body.top : body.apex;
  const r = valueInContextTex(rootValue(body.radiusSq), 'factor');
  const h = valueInContextTex(rootValue(vLenSq(vSub(far, body.base))), 'factor');
  return body.kind === 'cylinder'
    ? ['S=(2r)h', `S=2\\cdot ${r}\\cdot ${h}=${answer}`]
    : ['S=\\dfrac12(2r)h=rh', `S=${r}\\cdot ${h}=${answer}`];
}
