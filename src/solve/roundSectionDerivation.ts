import { tr } from '../i18n/messages';
/** Displayed radius and area arguments for the existing exact round sections. */
import type { MeasureScale } from '../math/dimension';
import { coordinateSymbols } from './dimensions';
import type { Plane } from '../geometry/section';
import { displayName, escapeName, lengthAnswer, radToTex, rootValue, simplifyDirection, valueInContextTex, vecToTex } from '../math/format';
import { radDiv, radFromInt, radIsZero, radSign, radSub } from '../math/rad';
import { vAdd, vDot, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import type { BodyGeometry } from '../model/bodies';
import { factorTex } from './helpers';
import type { Cue, Pt, SolutionStep } from './types';
import { coneRadiusWitnessCues, sphereRadiusWitnessCues, type CircleRadiusWitness } from './roundSectionWitnesses';

function normalEquation(plane: Plane, scale?: MeasureScale | null): { normal: V3; equation: string; constant: ReturnType<typeof vDot> } {
  let normal = simplifyDirection(plane.normal).vector;
  const first = (['x', 'y', 'z'] as const).find((axis) => !radIsZero(normal[axis]))!;
  if (radSign(normal[first]) < 0) normal = vScale(normal, radFromInt(-1));
  const constant = vDot(normal, plane.point);
  const symbols = coordinateSymbols(scale);
  const terms = (['x', 'y', 'z'] as const)
    .filter((axis) => !radIsZero(normal[axis]))
    .map(
      (axis) =>
        `${radToTex(normal[axis]) === '1' ? '' : radToTex(normal[axis]) === '-1' ? '-' : factorTex(normal[axis])}${symbols[(['x', 'y', 'z'] as const).indexOf(axis)]}`,
    )
    .join('+')
    .replaceAll('+-', '-');
  return { normal, equation: `${terms}=${radToTex(constant)}`, constant };
}

function coordinateAxis(normal: V3): 'x' | 'y' | 'z' | null {
  const axes = (['x', 'y', 'z'] as const).filter((axis) => !radIsZero(normal[axis]));
  return axes.length === 1 ? axes[0] : null;
}

/** A computed plane equation is an intermediate result, never an extra given. */
export function roundSectionPlaneStep(plane: Plane, selected: readonly Pt[], scale?: MeasureScale | null): SolutionStep {
  const { normal, equation } = normalEquation(plane, scale);
  const axis = coordinateAxis(normal);
  const axisLabel = axis ? coordinateSymbols(scale)[(['x', 'y', 'z'] as const).indexOf(axis)] : null;
  if (axis)
    return {
      id: 'body-section-plane',
      title: tr('Плоскость сечения'),
      lines: [`\\alpha:\\quad ${equation}`],
      note: tr(
        'Все три неколлинеарные точки имеют одну и ту же координату {{0}}, поэтому задают эту плоскость. Она перпендикулярна оси {{1}}.',
        [axisLabel, axisLabel],
      ),
      cues: [{ kind: 'plane', plane, color: 'a', label: 'α' }],
    };
  const names = selected.map((point) => escapeName(point.name));
  const cross = `\\overrightarrow{${names[0]}${names[1]}}\\times\\overrightarrow{${names[0]}${names[2]}}`;
  return {
    id: 'body-section-plane',
    title: tr('Плоскость сечения'),
    note: tr(
      'Нормаль получаем из векторного произведения {{0}}{{1}} и {{2}}{{3}}, сокращая общий ненулевой множитель. В уравнение плоскости с этой нормалью подставляем координаты первой точки; две остальные точки также удовлетворяют полученному уравнению.',
      [selected[0].name, selected[1].name, selected[0].name, selected[2].name],
    ),
    cues: [
      { kind: 'plane', plane, color: 'a', label: 'α' },
      ...selected.map((point): Cue => ({ kind: 'point', at: point.position, color: 'aux', label: displayName(point.name) })),
      ...selected.slice(1).map((point): Cue => ({
        kind: 'vector',
        from: selected[0].position,
        to: point.position,
        color: 'a',
        label: displayName(selected[0].name) + displayName(point.name),
      })),
      { kind: 'vector', from: selected[0].position, to: vAdd(selected[0].position, normal), color: 'b', label: 'n' },
    ],
    // Keep the semantic cross-product expression visible for arbitrary orientations.
    lines: [`\\vec n\\parallel ${cross}`, `\\vec n=${vecToTex(normal)}`, `\\alpha:\\quad ${equation}`],
  };
}

/** The radius of a sphere section from the distance to its plane: a great circle at d = 0, else Pythagoras. */
export function sphereSectionRadiusStep(
  body: Extract<BodyGeometry, { kind: 'sphere' }>,
  radiusSq: BodyGeometry['radiusSq'],
  distanceSq: BodyGeometry['radiusSq'],
  planeCue: Cue,
  centerCue: Cue,
  center: V3,
  centerName: string,
  witness: CircleRadiusWitness | null,
  bodyCenterName?: string,
): SolutionStep {
  const radius = rootValue(radiusSq),
    bodyRadius = rootValue(body.radiusSq);
  return {
    id: 'body-section-circle',
    title: radIsZero(distanceSq) ? tr('Большой круг') : tr('Радиус сечения по теореме Пифагора'),
    ...(witness?.introduced ? { defines: displayName(witness.point.name) } : {}),
    lines: radIsZero(distanceSq)
      ? [`R=r=${lengthAnswer(bodyRadius)}`]
      : [
          'R^2=r^2-d^2',
          `R^2=${radToTex(body.radiusSq)}-${valueInContextTex(distanceSq, 'subtrahend')}=${radToTex(radiusSq)}`,
          `R=${lengthAnswer(radius)}`,
        ],
    note: radIsZero(distanceSq)
      ? tr('Расстояние d = 0: плоскость проходит через центр шара. Её сечение — большой круг с тем же центром и радиусом r.')
      : tr(
          'Для любой точки плоскости квадрат расстояния до центра шара равен d² плюс квадрат расстояния до {{0}} по теореме Пифагора. Поскольку d < r, точки шара в плоскости образуют круг с центром {{0}} и радиусом √(r² − d²). На рисунке этот радиус проведён к точке {{1}}.',
          [displayName(centerName), displayName(witness!.point.name)],
        ),
    cues: witness
      ? [{ ...planeCue, color: 'aux' }, ...sphereRadiusWitnessCues(body, center, centerName, witness, bodyCenterName)]
      : [planeCue, centerCue],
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
  witness?: CircleRadiusWitness | null,
  bodyCenterName?: string,
): SolutionStep[] | null {
  const { normal, constant } = normalEquation(plane);
  const coordinate = coordinateAxis(normal);
  const coordinateLabel = coordinate ? coordinateSymbols(scale)[(['x', 'y', 'z'] as const).indexOf(coordinate)] : null;
  const centerTex = escapeName(centerName);
  const centerCue: Cue = { kind: 'point', at: center, label: displayName(centerName), color: 'aux' };
  const planeCue: Cue = { kind: 'plane', plane, color: 'a', label: 'α' };
  const radius = rootValue(radiusSq),
    bodyRadius = rootValue(body.radiusSq);
  if (body.kind === 'sphere') {
    if (!witness && !radIsZero(vLenSq(vSub(body.center, center)))) return null;
    const gap = radSub(vDot(normal, body.center), constant);
    const distanceSq = vLenSq(vSub(body.center, center));
    const distance = rootValue(distanceSq);
    return [
      {
        id: 'body-section-distance',
        title: tr('Расстояние от центра шара до плоскости'),
        lines: coordinate
          ? [
              `\\vec c=${vecToTex(body.center)}`,
              `${centerTex}${vecToTex(center)}`,
              `d=|${factorTex(body.center[coordinate])}-${factorTex(center[coordinate])}|=${lengthAnswer(distance)}`,
              `d^2=${radToTex(distanceSq)}`,
            ]
          : [
              `\\vec c=${vecToTex(body.center)}`,
              `${centerTex}${vecToTex(center)}`,
              `\\alpha:\\quad \\vec n\\cdot(x;y;z)=k,\\quad k=${radToTex(constant)}`,
              'd^2=\\dfrac{(\\vec n\\cdot\\vec c-k)^2}{|\\vec n|^2}',
              `d^2=\\dfrac{${valueInContextTex(gap, 'power-base')}^2}{${radToTex(vLenSq(normal))}}=${radToTex(distanceSq)}`,
              `d=${lengthAnswer(distance)}`,
            ],
        note: coordinate
          ? tr(
              'Плоскость α перпендикулярна оси {{0}}. Поэтому основание перпендикуляра {{1}} сохраняет две другие координаты центра шара, а его координата {{2}} равна значению в уравнении α. Расстояние d — модуль разности этих координат. При d = 0 центры совпадают.',
              [coordinateLabel, displayName(centerName), coordinateLabel],
            )
          : tr(
              'Здесь c — радиус-вектор центра шара, а k — правая часть уравнения плоскости. Основание перпендикуляра {{0}} получаем из c − n(n·c − k)/|n|². Расстояние d равно длине этого перпендикуляра.',
              [displayName(centerName)],
            ),
        cues: [
          planeCue,
          centerCue,
          ...(!radIsZero(distanceSq) && bodyCenterName
            ? [{ kind: 'point' as const, at: body.center, label: displayName(bodyCenterName), color: 'aux' as const }]
            : []),
          { kind: 'segment', from: body.center, to: center, color: 'aux', label: 'd' },
        ],
      },
      sphereSectionRadiusStep(body, radiusSq, distanceSq, planeCue, centerCue, center, centerName, witness ?? null, bodyCenterName),
    ];
  }
  // The derivations are written for a cylinder, a cone and a sphere; a frustum has none (`solveBodySection` refuses it).
  if (body.kind === 'frustum') return null;
  const far = body.kind === 'cone' ? body.apex : body.top;
  const axis = vSub(far, body.base);
  const numerator = vDot(normal, vSub(plane.point, body.base));
  const denominator = vDot(normal, axis);
  const t = radDiv(numerator, denominator);
  if (t === null) return null;
  const ratio = radSub(radFromInt(1), t);
  const h = rootValue(vLenSq(axis));
  const remaining = rootValue(vLenSq(vSub(far, center)));
  const location: SolutionStep = {
    id: 'body-section-axis-intersection',
    title: tr('Положение сечения на оси'),
    lines: coordinate
      ? [
          `${coordinateLabel}_{b}=${radToTex(body.base[coordinate])},\\quad ${coordinateLabel}_{f}=${radToTex(far[coordinate])}`,
          `t=\\dfrac{${factorTex(center[coordinate])}-${factorTex(body.base[coordinate])}}{${factorTex(far[coordinate])}-${factorTex(body.base[coordinate])}}=${radToTex(t)}`,
          `${centerTex}${vecToTex(center)}`,
        ]
      : [
          `\\vec b=${vecToTex(body.base)}`,
          `\\vec f=${vecToTex(far)}`,
          `\\vec ${coordinateSymbols(scale)[0]}=\\vec b+t(\\vec f-\\vec b)`,
          `t=\\dfrac{${radToTex(numerator)}}{${factorTex(denominator)}}=${radToTex(t)}`,
          `${centerTex}${vecToTex(center)}`,
        ],
    note: coordinate
      ? tr(
          'b и f обозначают центр нижнего основания и {{0}}. Ось параллельна {{1}} и перпендикулярна α. У центра {{2}} две координаты постоянны, а {{3}} задана уравнением α. Доля t — отношение направленных разностей координат от b до сечения и от b до f. Неравенство 0 ≤ t ≤ 1 подтверждает положение внутри тела.',
          [
            body.kind === 'cone' ? tr('вершину конуса') : tr('центр верхнего основания'),
            coordinateLabel,
            displayName(centerName),
            coordinateLabel,
          ],
        )
      : tr(
          'b и f — радиус-векторы центра нижнего основания и {{0}}. Направление оси параллельно нормали n, поэтому α перпендикулярна оси. Подставляем прямую {{1}} = b + t(f − b) в уравнение α: t = (k − n·b)/(n·(f − b)). Полученная точка {{2}} — центр сечения; 0 ≤ t ≤ 1 подтверждает положение внутри тела.',
          [
            body.kind === 'cone' ? tr('вершины', [], undefined, 'cone.apex') : tr('центра верхнего основания'),
            coordinateSymbols(scale)[0],
            displayName(centerName),
          ],
        ),
    cues: [planeCue, centerCue, { kind: 'segment', from: body.base, to: far, color: 'aux' }],
  };
  if (body.kind === 'cylinder') {
    const atBase = radIsZero(t),
      atTop = radIsZero(ratio);
    return [
      location,
      {
        id: 'body-section-circle',
        title: atBase || atTop ? tr('Сечение совпадает с основанием') : tr('Радиус параллельного сечения'),
        lines: [`R = r = ${lengthAnswer(bodyRadius)}`],
        note:
          atBase || atTop
            ? tr(
                'При t = {{0}} плоскость сечения совпадает с плоскостью {{1}} основания. Само сечение — это основание цилиндра, поэтому его радиус равен r.',
                [atBase ? '0' : '1', atBase ? tr('нижнего') : tr('верхнего')],
              )
            : tr(
                'При 0 < t < 1 плоскость сечения строго между основаниями и параллельна им. Такое сечение прямого кругового цилиндра равно основанию.',
              ),
        cues: [planeCue, centerCue],
      },
    ];
  }
  const baseSection = radIsZero(t);
  if (!baseSection && !witness) return null;
  const similarityCues = baseSection ? null : coneRadiusWitnessCues(body, center, centerName, ratio, witness!);
  if (!baseSection && !similarityCues) return null;
  return [
    location,
    {
      id: 'body-section-circle',
      title: baseSection ? tr('Сечение совпадает с основанием') : tr('Радиус сечения из подобия'),
      ...(!baseSection
        ? { definedPoints: [...(witness!.introduced ? [displayName(witness!.point.name)] : []), displayName(witness!.basePointName)] }
        : {}),
      lines: baseSection
        ? [`R=r=${lengthAnswer(bodyRadius)}`]
        : [
            `h=${lengthAnswer(h)}`,
            `h_1=(1-t)h=${lengthAnswer(remaining)}`,
            `\\dfrac{R}{r}=\\dfrac{h_1}{h}=1-t=${radToTex(ratio)}`,
            `R^2=${valueInContextTex(body.radiusSq, 'factor')}\\cdot ${valueInContextTex(ratio, 'power-base')}^2=${radToTex(radiusSq)}`,
            `R=${lengthAnswer(radius)}`,
          ],
      note: baseSection
        ? tr('При t = 0 плоскость сечения является плоскостью основания, поэтому высота конуса для площади этого сечения не нужна.')
        : tr(
            'Через точку {{0}} сечения проводим образующую до точки {{1}} основания. В общей осевой плоскости радиусы параллельны и перпендикулярны оси. Прямоугольные треугольники подобны по двум углам, поэтому R : r = h₁ : h.',
            [displayName(witness!.point.name), displayName(witness!.basePointName)],
          ),
      cues: similarityCues ?? [planeCue, centerCue],
    },
  ];
}

/**
 * The area of a section of a round body is written `S_\alpha` after the cutting plane α the solution has
 * already named, never a bare `S`: the apex of a cone is usually named S, and `S=rh` would then equate a point
 * with a number. The subscript is a Greek letter and not a Russian abbreviation because step lines hold no
 * language (a test of the task book rejects Cyrillic in them).
 */
export function roundSectionAreaTex(): string {
  return 'S_{\\alpha}';
}

export function roundAxialAreaLines(body: Exclude<BodyGeometry, { kind: 'sphere' | 'frustum' }>, answer: string): string[] {
  const far = body.kind === 'cone' ? body.apex : body.top;
  const r = valueInContextTex(rootValue(body.radiusSq), 'factor');
  const h = valueInContextTex(rootValue(vLenSq(vSub(far, body.base))), 'factor');
  const area = roundSectionAreaTex();
  return body.kind === 'cylinder'
    ? [`${area}=(2r)h`, `${area}=2\\cdot ${r}\\cdot ${h}=${answer}`]
    : [`${area}=\\dfrac12(2r)h=rh`, `${area}=${r}\\cdot ${h}=${answer}`];
}
