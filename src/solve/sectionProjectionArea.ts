import { tr } from '../i18n/messages';
import { polygonAreaVector } from '../geometry/section';
import { plainName, radToTex } from '../math/format';
import {
  RAD_ONE,
  RAD_ZERO,
  radAbs,
  radAdd,
  radCmp,
  radDiv,
  radEq,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSqrt,
  radSub,
  type Rad,
} from '../math/rad';
import { rat } from '../math/rational';
import { V3_ZERO, vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import type { PolygonLabel } from './helpers';
import { STEP_ROW_LIMIT } from './claim/stepRows';
import { lookAcross } from './stepViews';
import { fitNote, type Cue, type SolutionStep, type StepView } from './types';

const PROJECTIONS = [
  { axis: 'z', axes: ['x', 'y'] },
  { axis: 'x', axes: ['y', 'z'] },
  { axis: 'y', axes: ['z', 'x'] },
] as const;

type CoordinateAxis = keyof V3;

/** Put the two normal directions at one point, orienting the coordinate axis towards the acute angle. */
function projectionAnglePicture(
  polygon: readonly V3[],
  normal: V3,
  norm: Rad,
  axis: CoordinateAxis,
): { cues: Cue[]; view?: StepView } {
  const at = vCentroid(polygon);
  const spans = polygon.flatMap((point) => Object.values(vSub(point, at)).map(radAbs));
  const extent = spans.reduce((max, span) => (radCmp(max, span) >= 0 ? max : span), RAD_ZERO);
  const size = radMulRat(extent, rat(4n, 5n));
  const scale = radDiv(size, norm);
  if (!scale) return { cues: [] };
  const axisName = `O${axis}`;
  const axisVector = { ...V3_ZERO, [axis]: radSign(normal[axis]) < 0 ? radNeg(size) : size };
  const direction = vCross(normal, axisVector);
  const normalEnd = vAdd(at, vScale(normal, scale));
  if (vIsZero(direction)) return { cues: [{ kind: 'vector', from: at, to: normalEnd, label: `n ∥ ${axisName}`, color: 'b' }] };
  const axisEnd = vAdd(at, axisVector);
  return {
    cues: [
      { kind: 'vector', from: at, to: normalEnd, label: 'n', color: 'b' },
      { kind: 'vector', from: at, to: axisEnd, label: `∥ ${axisName}`, color: 'a' },
      { kind: 'angle', at, toward1: normalEnd, toward2: axisEnd, label: 'φ', color: 'result' },
      ...[at, normalEnd, axisEnd].map((point): Cue => ({ kind: 'point', at: point, color: 'aux' })),
    ],
    view: lookAcross(direction, tr('на угол между нормалями'), at, {
      full: tr('угол между нормалями'),
      short: `(n, ${axisName})`,
    }),
  };
}

/** Measure the projection by a fan of signed determinants and recover the area using the section normal. */
export function sectionProjectionAreaSteps(
  labels: readonly PolygonLabel[],
  polygon: readonly V3[],
  normal: V3,
  id: string,
  options: { normalProof?: { lines: string[]; cues: Cue[] }; occupiedNames?: readonly string[] } = {},
): SolutionStep[] | null {
  const projection = PROJECTIONS.find(({ axis }) => !radIsZero(normal[axis]));
  if (!projection || polygon.some((point) => !radIsZero(vDot(normal, vSub(point, polygon[0]))))) return null;
  const {
    axis,
    axes: [first, second],
  } = projection;
  const weight = radAbs(normal[axis]);
  const axes = first + second;
  const planeName = `O${axes}`;
  const axisDirection = { ...V3_ZERO, [axis]: RAD_ONE };
  const projected = polygon.map((point) => ({ ...point, [axis]: RAD_ZERO }));
  const transferred = projected.map((point, index) => !vEq(point, polygon[index]));
  const nameKey = (name: string) => plainName(name).replaceAll("'", '′');
  const occupied = new Set([...labels.map(({ display }) => display), ...(options.occupiedNames ?? [])].map(nameKey));
  const names = labels.map(({ display, tex }, index) => {
    if (!transferred[index]) return { display, tex };
    do {
      display += '′';
      tex += "'";
    } while (occupied.has(nameKey(display)));
    occupied.add(nameKey(display));
    return { display, tex };
  });
  const terms = projected.slice(1, -1).map((point, index) => {
    const u = vSub(point, projected[0]);
    const v = vSub(projected[index + 2], projected[0]);
    const name = `d_{${index + 1}}`;
    const triangle = `${names[0].tex}${names[index + 1].tex}${names[index + 2].tex}`;
    const value = radSub(radMul(u[first], v[second]), radMul(u[second], v[first]));
    const line = `\\underbrace{${name}}_{${triangle}}=\\begin{vmatrix}${radToTex(u[first])}&${radToTex(u[second])}\\\\${radToTex(v[first])}&${radToTex(v[second])}\\end{vmatrix}=${radToTex(value)}`;
    return { name, value, line };
  });
  const area = radMulRat(radAbs(terms.reduce((sum, { value }) => radAdd(sum, value), RAD_ZERO)), rat(1n, 2n));
  const norm = radSqrt(vLenSq(normal));
  if (!norm || radIsZero(area)) return null;
  const recovered = radDiv(radMul(area, norm), weight);
  if (!recovered || !radEq(radMulRat(radMul(recovered, recovered), rat(4n)), vLenSq(polygonAreaVector(polygon)))) return null;
  const areaTex = radToTex(area);
  const projectionPlane: Cue = { kind: 'plane', plane: { point: V3_ZERO, normal: axisDirection }, color: 'aux', label: planeName };
  const sectionPlane: Cue = { kind: 'plane', plane: { point: polygon[0], normal }, outline: [...polygon], color: 'aux' };
  const diagonalCues: Cue[] = projected.slice(2, -1).map((to, index) => ({
    kind: 'segment',
    from: projected[0],
    to,
    label: names[0].display + names[index + 2].display,
    color: 'b',
  }));
  const projectedCorners: Cue[] = projected.map((at, index) => ({ kind: 'point', at, label: names[index].display, color: 'result' }));
  const correspondence = names.flatMap(({ display }, index) =>
    transferred[index] ? [`${labels[index].display} → ${display}`] : [],
  );
  const fanNote = tr(
    'Треугольники из {{0}} заполняют проекцию. Определители по координатам {{1}} и {{2}} имеют один знак при общем обходе. Площадь — половина модуля их суммы.',
    [names[0].display, first, second],
  );
  const projectionNote = correspondence.length ? fitNote(
    tr('Проекции вершин: {{0}}.', [correspondence.join(', ')]) + ' ' + fanNote,
    tr('Перемещённые при проектировании вершины обозначаем штрихом.') + ' ' + fanNote,
  ) : fanNote;
  const angle = projectionAnglePicture(polygon, normal, norm, axis);
  // Each displayed determinant takes two rows. Keep room for the sum on the last card.
  const perStep = Math.floor((STEP_ROW_LIMIT - 1) / 2);
  const total = terms.length <= perStep + 1 ? terms.map(({ name }) => name).join('+') : `\\sum_{i=1}^{${terms.length}}d_i`;
  const determinantSteps: SolutionStep[] = [];
  for (let start = 0; start < terms.length; start += perStep) {
    const lines = terms.slice(start, start + perStep).map(({ line }) => line);
    if (start + perStep >= terms.length) lines.push(`S_{${axes}}=\\frac12\\left|${total}\\right|=${areaTex}`);
    determinantSteps.push({
      id: start === 0 ? id : `${id}-${start / perStep + 1}`,
      title: start === 0 ? tr('Площадь проекции сечения') : tr('Определители для проекции сечения'),
      ...(start === 0 ? { definedPoints: names.flatMap(({ display }, index) => transferred[index] ? [display] : []) } : {}),
      lines,
      note: start === 0 ? projectionNote : fanNote,
      cues: [
        projectionPlane,
        { kind: 'polygon', points: projected, color: 'result', filled: true },
        ...diagonalCues,
        ...projectedCorners,
      ],
      view: lookAcross(
        axisDirection,
        tr('на плоскость {{0}}', [planeName]),
        vCentroid(projected),
        { full: tr('проекция сечения на {{0}}', [planeName]), short: `(${planeName})` },
      ),
    });
  }
  return [
    ...determinantSteps,
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: [
        ...(options.normalProof?.lines ?? []),
        `\\cos\\varphi=\\frac{|n_${axis}|}{|\\vec n|}=\\frac{${radToTex(weight)}}{${radToTex(norm)}}`,
        `S=\\frac{S_{${axes}}}{\\cos\\varphi}=${areaTex}\\cdot\\frac{${radToTex(norm)}}{${radToTex(weight)}}=${radToTex(recovered)}`,
      ],
      note: tr(
        'Угол φ между секущей плоскостью и {{0}} равен меньшему углу между их нормалями. Одна нормаль — n, вторая параллельна оси {{1}}. При ортогональном проектировании площадь умножается на cos φ.',
        [planeName, `O${axis}`],
      ),
      cues: [sectionPlane, projectionPlane, ...(options.normalProof?.cues ?? []), ...angle.cues],
      ...(angle.view ? { view: angle.view } : {}),
    },
  ];
}
