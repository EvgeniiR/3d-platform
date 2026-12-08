import { polygonAreaVector } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, plainName, radToTex, simplifyDirection, valueInContextTex, vecToTex } from '../math/format';
import {
  RAD_ONE,
  RAD_ZERO,
  radAbs,
  radDiv,
  radEq,
  radIsZero,
  radMul,
  radMulRat,
  radSign,
  radSqrt,
  radSquare,
  radSub,
  type Rad,
} from '../math/rad';
import { rat } from '../math/rational';
import { V3_ZERO, vAdd, vCentroid, vCross, vEq, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import type { FigureReading } from './figureParallels';
import { coordsTex, vectorTex, type PolygonLabel } from './helpers';
import { STEP_ROW_LIMIT, physicalRows } from './claim/stepRows';
import { arrowTip, nonObtuseDirection } from './coordinateShared';
import { TRACE_PROJECTED_AREA_STEP } from './sectionCoordinates';
import { lookAcross } from './stepViews';
import { segmentCue } from './tracePrimitives';
import type { ConstructionRatios, ConstructionRoute } from './sectionVertexRatios';
import type { Cue, GivenPlane, SolutionStep, SolveInput } from './types';

const project = (at: V3): V3 => ({ ...at, z: RAD_ZERO });
const half = (value: Rad) => radMulRat(value, rat(1n, 2n));
const areaOnBase = (ring: readonly V3[]) => half(radAbs(polygonAreaVector(ring).z));

/** Measure the base contour by cutting off isolated corner triangles. Supports only corners justified by the trace. */
export function traceBaseProjection(
  input: SolveInput,
  figure: FigureReading | null,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): SolutionStep[] | null {
  const scene = input.scene;
  if (!scene?.template || !figure || given.form !== 'points' || proof.missing.length > 0 || !figureFollowsTemplate(scene)) return null;
  const rectangular = figure.templateId === 'cube' || figure.templateId === 'box';
  if (!rectangular && !(figure.templateId === 'prism' && figure.n === 3)) return null;
  // A direct substitution uses authored edge lengths. Other template givens go through the
  // existing coordinate continuation, which derives the lengths it needs.
  const { definition, baseMeasure, volumeUnknown } = scene.template.params;
  if (
    (definition && definition !== (figure.templateId === 'cube' ? 'edge' : 'edges')) ||
    (baseMeasure && baseMeasure !== 'side') ||
    (volumeUnknown && volumeUnknown !== 'none')
  )
    return null;
  const size = rectangular ? 4 : 3;
  const base = figure.vertices.slice(0, size);
  if (
    base.some(({ z }) => !radIsZero(z)) ||
    !figure.vertices.slice(size).every((at, index) => vEq(project(at), base[index])) ||
    !radIsZero(vLenSq(base[0])) ||
    !radIsZero(base[1].y) ||
    radSign(base[1].x) <= 0 ||
    radSign(base[size - 1].y) <= 0
  )
    return null;
  const basePoints = base.flatMap((at) => input.allPoints?.find((point) => vEq(at, point.position)) ?? []);
  if (basePoints.length !== size) return null;
  const names = basePoints.map(({ name }) => escapeName(name));
  const baseLabel = names.join('');
  const baseName = basePoints.map(({ name }) => displayName(name)).join('');
  const basePlane = [...baseName].length <= 9 ? `(${baseName})` : '(Oxy)';
  const baseArea = areaOnBase(base);
  const [a, b, c] = given.through;
  const raw = vCross(vSub(b.position, a.position), vSub(c.position, a.position));
  const { vector: normal } = simplifyDirection(raw);
  const weight = radAbs(normal.z);
  const norm = radSqrt(vLenSq(normal));
  if (!norm || radIsZero(weight)) return null;

  const authored = (at: V3) => route.known.find(({ point, how }) => vEq(at, point.position) && how.kind === 'given')?.how;
  const anchors = given.through.flatMap((point) => {
    const share = authored(point.position);
    if (share?.kind !== 'given') return [];
    const [start, end] = share.on;
    if (!vEq(point.position, vAdd(start.position, vScale(vSub(end.position, start.position), share.share)))) return [];
    return `\\dfrac{${escapeName(start.name)}${escapeName(point.name)}}{${escapeName(start.name)}${escapeName(end.name)}}=${radToTex(share.share)},\\quad ${coordsTex(point)}`;
  });
  if (anchors.length !== 3) return null;

  const contour = polygon.map(project);
  const cuts: { label: string; values: [Rad, Rad]; points: V3[] }[] = [];
  const baseSides = base.map((at, index) => [at, base[(index + 1) % size]]);
  const sideShares = contour.map((at, index) => {
    const entry = authored(polygon[index]);
    const derived = proof.ratios.find(({ corner }) => vEq(corner.position, polygon[index]));
    const placement = derived ? { on: derived.edge, share: derived.t } : entry?.kind === 'given' ? entry : null;
    if (!placement) return [];
    const [start, end] = placement.on.map(({ position }) => project(position));
    if (!vEq(at, vAdd(start, vScale(vSub(end, start), placement.share)))) return [];
    return baseSides.flatMap(([from, to], side) => {
      if (vEq(start, from) && vEq(end, to)) return [{ side, share: placement.share }];
      if (vEq(start, to) && vEq(end, from)) return [{ side, share: radSub(RAD_ONE, placement.share) }];
      return [];
    });
  });
  const atCorner = (index: number) => base.findIndex((at) => vEq(contour[index], at));
  const coveredSides = (index: number) => {
    const corner = atCorner(index);
    return corner < 0 ? sideShares[index].map(({ side }) => side) : [(corner + size - 1) % size, corner];
  };
  const projectedName = (index: number) => (vEq(polygon[index], contour[index]) ? labels[index].tex : `${labels[index].tex}'`);
  const cutCorners = new Set<number>();
  for (let index = 0; index < contour.length; index++) {
    const next = (index + 1) % contour.length;
    if (coveredSides(index).some((side) => coveredSides(next).includes(side))) continue;
    const first = sideShares[index][0];
    const second = sideShares[next][0];
    if (!first || !second) return null;
    const clockwise = (first.side + 1) % size === second.side;
    if (!clockwise && (second.side + 1) % size !== first.side) return null;
    const [enter, leave] = clockwise ? [first, second] : [second, first];
    const [i, j] = clockwise ? [index, next] : [next, index];
    const corner = leave.side;
    if (cutCorners.has(corner) || contour.some((at) => vEq(at, base[corner]))) return null;
    cutCorners.add(corner);
    cuts.push({
      label: `${names[corner]}${projectedName(i)}${projectedName(j)}`,
      values: [radSub(RAD_ONE, enter.share), leave.share],
      points: [base[corner], contour[i], contour[j]],
    });
  }
  if (cuts.length < 1 || cuts.length > 2 || base.some((at, index) => !cutCorners.has(index) && !contour.some((point) => vEq(point, at))))
    return null;
  // An incident corner triangle has area equal to the product of its two edge shares
  // times the triangle on the full sides. For a rectangle that full triangle is half the base.
  const wholeCorner = rectangular ? half(baseArea) : baseArea;
  const cutAreas = cuts.map(({ values: [u, v] }) => radMul(radMul(u, v), wholeCorner));
  if (cuts.some(({ points }, index) => !radEq(areaOnBase(points), cutAreas[index]))) return null;
  const area = cutAreas.reduce(radSub, baseArea);
  if (radSign(area) <= 0 || !radEq(area, areaOnBase(contour))) return null;
  const portion = radDiv(area, baseArea);
  const answer = radDiv(radMul(area, norm), weight);
  if (!portion || !answer || !radEq(radSquare(answer), radMulRat(vLenSq(polygonAreaVector(polygon)), rat(1n, 4n)))) return null;
  const lifts = contour.flatMap((at, index) => {
    if (vEq(polygon[index], at)) return [];
    const baseIndex = atCorner(index);
    return [{ at, index, baseIndex }];
  });
  const projectedLabels = lifts.filter(({ baseIndex }) => baseIndex < 0).map(({ index }) => `${labels[index].display}′`);
  if (projectedLabels.some((name) => input.allPoints?.some((point) => plainName(point.name) === plainName(name)))) return null;
  const projectionRows = lifts.map(
    ({ index, baseIndex }) => `\\pi(${labels[index].tex})=${baseIndex < 0 ? projectedName(index) : names[baseIndex]}`,
  );
  const outline: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  const normalAnchor = vCentroid(polygon);
  const normalTip = arrowTip(normalAnchor, normal, input.allPoints);
  const baseNormal = nonObtuseDirection(normal, { ...V3_ZERO, z: RAD_ONE }).direction;
  const baseNormalTip = arrowTip(normalAnchor, baseNormal, input.allPoints);
  const normalCue: Cue = { kind: 'vector', from: normalAnchor, to: normalTip, color: 'a', label: 'n' };
  const cornerFactor = rectangular ? '\\frac12\\cdot ' : '';
  const baseFormula = rectangular
    ? `${valueInContextTex(base[1].x, 'factor')}\\cdot ${valueInContextTex(base[2].y, 'factor')}`
    : `\\frac{${valueInContextTex(base[1].x, 'power-base')}^{2}\\sqrt3}{4}`;
  const steps: SolutionStep[] = [
    {
      id: TRACE_PROJECTED_AREA_STEP,
      title: tr('Площадь проекции сечения'),
      lines: [
        ...Array.from({ length: Math.ceil(projectionRows.length / 2) }, (_, row) =>
          projectionRows.slice(2 * row, 2 * row + 2).join(',\\quad '),
        ),
        ...cuts.map(({ label, values }) => `\\frac{S_{${label}}}{S_{${baseLabel}}}=${cornerFactor}${values.map(radToTex).join('\\cdot ')}`),
        `S_0=S_{${baseLabel}}${cuts.map(({ label }) => `-S_{${label}}`).join('')}=${radToTex(portion)}S_{${baseLabel}}`,
        `S_0=${radToTex(portion)}\\cdot ${baseFormula}=${radToTex(area)}`,
      ],
      note: rectangular
        ? tr(
            'Обозначим через π ортогональную проекцию на основание, а через S₀ её площадь. Проекция сохраняет доли на горизонтальных рёбрах. Из прямоугольника вычитаем угловые треугольники. Площадь каждого равна половине площади основания, умноженной на обе доли.',
          )
        : tr(
            'Обозначим через π ортогональную проекцию на основание, а через S₀ её площадь. Из основания вычитаем угловой треугольник. При общем угле отношение площадей равно произведению долей прилегающих сторон.',
          ),
      ...(projectedLabels.length ? { definedPoints: projectedLabels } : {}),
      cues: [
        { kind: 'polygon', points: base, color: 'aux', filled: false },
        { kind: 'polygon', points: contour, color: 'result', filled: false },
        ...cuts.map(({ points }, index): Cue => ({ kind: 'polygon', points, color: index === 0 ? 'a' : 'b', filled: true })),
        ...basePoints.map(({ position: at, name }): Cue => ({ kind: 'point', at, label: displayName(name), color: 'aux' })),
        ...contour.flatMap((at, index): Cue[] => {
          if (atCorner(index) >= 0) return [];
          const name = vEq(at, polygon[index]) ? labels[index].display : `${labels[index].display}′`;
          return [{ kind: 'point', at, label: name, color: 'result' }];
        }),
      ],
      view: lookAcross({ ...V3_ZERO, z: RAD_ONE }, tr('на плоскость {{0}}', [basePlane]), vCentroid(base), {
        full: tr('проекция сечения на {{0}}', [basePlane]),
        short: basePlane,
      }),
    },
    {
      id: 'traces-projection-normal',
      title: tr('Нормаль к секущей плоскости'),
      lines: [
        `${names[0]}=(0;0;0),\\quad Ox\\uparrow\\uparrow ${names[0]}${names[1]}`,
        ...anchors,
        `${vEq(raw, normal) ? '\\vec n=' : ''}${vectorTex(a, b)}\\times${vectorTex(a, c)}=${vecToTex(raw)}`,
        ...(!vEq(raw, normal) ? [`\\vec n=${vecToTex(normal)}`] : []),
      ],
      note: tr(
        'В плоскости Oxy лежит основание, ось Oz направлена вверх. {{0}} Координаты точек читаем по их долям на рёбрах. Векторное произведение двух направлений сечения даёт нормаль.',
        [
          rectangular
            ? tr('Ось Oy идёт вдоль {{0}}.', [displayName(basePoints[0].name) + displayName(basePoints[3].name)])
            : tr('Высота основания из {{0}} равна {{1}}·√3/2 и делит {{1}} пополам.', [
                displayName(basePoints[2].name),
                displayName(basePoints[0].name) + displayName(basePoints[1].name),
              ]),
        ],
      ),
      cues: [
        outline,
        segmentCue(a, b),
        segmentCue(a, c),
        normalCue,
        ...given.through.map(({ position: at, name }): Cue => ({ kind: 'point', at, label: displayName(name), color: 'aux' })),
      ],
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: [
        `\\vec n_0=${vecToTex(baseNormal)}`,
        `\\cos\\varphi=\\frac{|n_z|}{|\\vec n|}=\\frac{${radToTex(weight)}}{${radToTex(norm)}}`,
        `S=\\frac{S_0}{\\cos\\varphi}=${valueInContextTex(area, 'factor')}\\cdot\\frac{${radToTex(norm)}}{${radToTex(weight)}}=${radToTex(answer)}`,
      ],
      note: tr(
        'Выбираем нормаль n₀ к основанию так, чтобы угол φ с нормалью n к сечению был острым. При ортогональном проектировании площадь умножается на косинус этого угла.',
      ),
      cues: [
        outline,
        normalCue,
        { kind: 'vector', from: normalAnchor, to: baseNormalTip, color: 'b', label: 'n₀' },
        { kind: 'angle', at: normalAnchor, toward1: normalTip, toward2: baseNormalTip, color: 'result', label: 'φ' },
      ],
    },
  ];
  return steps.every(({ lines }) => physicalRows(lines) <= STEP_ROW_LIMIT) ? steps : null;
}
