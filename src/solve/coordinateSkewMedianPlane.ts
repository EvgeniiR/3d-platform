import { footOnLine } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, rootValue, valueInContextTex } from '../math/format';
import { radEq, radIsZero, radMul, radMulRat, radSign, radSqrt, radSqrtRat, radSquare } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vCentroid, vDot, vEq, vLenSq, vMid, vScaleRat, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { divideByRoot, freshPointName, valueAnswerTex, vectorTex } from './helpers';
import { checkedFigureSource } from './rules/figureSources';
import type { Cue, Pt, SolutionStep, SolveInput, SolveOutcome } from './types';

type Pair = readonly [Pt, Pt];

/** The normal section of a regular triangular pyramid through its apex and a median of the base. */
export function coordinateSkewMedianPlane(input: SolveInput, first: Pair, second: Pair): SolveOutcome | null {
  const { scene } = input;
  if (scene?.template?.id !== 'pyramid') return null;
  const source = checkedFigureSource(scene);
  if (source?.kind !== 'regular-pyramid' || source.base.length !== 3) return null;

  const points = [...first, ...second];
  if (new Set(points.map(({ id }) => id)).size !== 4) return null;
  const [edge, lateral] = first.some(({ id }) => id === source.apex) ? [second, first] : [first, second];
  const [a, b] = edge;
  const apex = lateral.find(({ id }) => id === source.apex);
  const vertex = lateral.find(({ id }) => id !== source.apex);
  if (!apex || !vertex || ![a, b, vertex].every(({ id }) => source.base.includes(id))) return null;

  const resolved = resolveScene(scene);
  const authored = (point: Pt) => {
    const record = resolved.byId.get(point.id);
    return record?.name === point.name && record.position && vEq(record.position, point.position);
  };
  if (!points.every(authored)) return null;
  const middle = vMid(a.position, b.position);
  const centre = vCentroid([a, b, vertex].map(({ position }) => position));
  const baseEdge = vSub(b.position, a.position);
  const median = vSub(vertex.position, middle);
  const rise = vSub(apex.position, centre);
  const height = radSqrt(vLenSq(rise));
  const medianLength = radMulRat(radMul(source.side, radSqrtRat(rat(3n))), rat(1n, 2n));
  const medianThird = radMulRat(medianLength, rat(1n, 3n));
  const radius = radMulRat(medianLength, rat(2n, 3n));
  const slant = rootValue(vLenSq(vSub(apex.position, vertex.position)));
  const projected = footOnLine(middle, vertex.position, apex.position);
  if (
    !height ||
    radSign(height) <= 0 ||
    !projected ||
    !vEq(vSub(centre, middle), vScaleRat(median, rat(1n, 3n))) ||
    !radEq(vLenSq(median), radSquare(medianLength)) ||
    ![vDot(baseEdge, median), vDot(baseEdge, rise), vDot(median, rise)].every(radIsZero) ||
    !radIsZero(vDot(baseEdge, vSub(projected, middle))) ||
    (source.mode === 'side-height' && !radEq(height, source.height)) ||
    (source.mode === 'side-lateral-edge' && !radEq(slant.underRoot, radSquare(source.lateralEdge))) ||
    (source.mode === 'side-apothem' && !radEq(vLenSq(vSub(apex.position, middle)), radSquare(source.apothem)))
  )
    return null;
  const doubleArea = radMul(medianLength, height);
  if (!radEq(radMul(vLenSq(vSub(projected, middle)), slant.underRoot), radSquare(doubleArea))) return null;
  const distance = divideByRoot(doubleArea, slant);

  const known = [...points, ...(input.allPoints ?? []).filter(authored)];
  const reserved: Pick<Pt, 'name'>[] = [...scene.points];
  const makePoint = (position: V3, preferred: string) => {
    const existing = known.find((point) => vEq(point.position, position));
    if (existing) return { point: existing };
    const name = freshPointName(reserved, [preferred]);
    const point: Pt = { id: name, name, position };
    reserved.push(point);
    return { point, introduced: displayName(name) };
  };
  const { point: m, introduced: introducedMidpoint } = makePoint(middle, 'M');
  const { point: o, introduced: introducedCentre } = makePoint(centre, 'O');
  const { point: h, introduced: introducedFoot } = makePoint(projected, 'H');
  const pointName = (point: Pt) => displayName(point.name);
  const label = (...roles: Pt[]) => roles.map(pointName).join('');
  const tex = (...roles: Pt[]) => roles.map(({ name }) => escapeName(name)).join('');
  const mark = (point: Pt): Cue => ({ kind: 'point', at: point.position, color: 'aux', label: pointName(point) });
  const segment = (from: Pt, to: Pt, color: Cue['color']): Cue => ({
    kind: 'segment',
    from: from.position,
    to: to.position,
    color,
    label: label(from, to),
  });
  const picture: Cue[] = [
    { kind: 'polygon', points: [m.position, vertex.position, apex.position], color: 'aux' },
    segment(a, b, 'a'),
    segment(vertex, apex, 'b'),
    segment(o, apex, 'aux'),
    mark(m),
    mark(o),
  ];
  const resultCues: Cue[] = [
    ...picture,
    mark(h),
    segment(m, h, 'result'),
    { kind: 'angle', at: m.position, toward1: a.position, toward2: h.position, color: 'result' },
    { kind: 'angle', at: h.position, toward1: vertex.position, toward2: m.position, color: 'result' },
  ];
  const sh = tex(apex, o),
    radiusName = tex(vertex, o),
    slantName = tex(vertex, apex),
    medianName = tex(vertex, m);
  const factor = (value: typeof height) => valueInContextTex(value, 'factor');
  const beforeHeight =
    source.mode === 'side-apothem'
      ? [
          `${tex(apex, m)}=${radToTex(source.apothem)},\\quad ${tex(o, m)}=\\tfrac13${medianName}=${radToTex(medianThird)}`,
          `${sh}=\\sqrt{${tex(apex, m)}^2-${tex(o, m)}^2}=${radToTex(height)}`,
        ]
      : source.mode === 'side-lateral-edge'
        ? [`${slantName}=${radToTex(source.lateralEdge)}`, `${sh}=\\sqrt{${slantName}^2-${radiusName}^2}=${radToTex(height)}`]
        : [`${sh}=${radToTex(height)}`];
  const lengths = [
    `${medianName}=\\dfrac{${tex(a, b)}\\sqrt{3}}{2}=\\dfrac{${factor(source.side)}\\sqrt{3}}{2}=${radToTex(medianLength)}`,
    `${radiusName}=\\tfrac23${medianName}=${radToTex(radius)}`,
    ...beforeHeight,
    ...(source.mode === 'side-lateral-edge' ? [] : [`${slantName}=\\sqrt{${sh}^2+${radiusName}^2}=${slant.tex}`]),
  ];
  const steps: SolutionStep[] = [
    {
      id: 'skew-median-plane',
      title: tr('Плоскость через медиану основания'),
      lines: [
        `${vectorTex(a, b)}\\cdot ${vectorTex(m, vertex)}=0,\\qquad ${vectorTex(a, b)}\\cdot ${vectorTex(o, apex)}=0`,
        `${tex(a, b)}\\perp (${tex(vertex, m, apex)})`,
      ],
      note: tr(
        'Пусть {{0}} — середина {{1}}, а {{2}} — центр основания на медиане {{3}}. Эта медиана равностороннего треугольника перпендикулярна {{1}}, как и высота {{4}}. Прямые {{3}} и {{4}} пересекаются в плоскости ({{5}}), поэтому {{1}} перпендикулярна этой плоскости.',
        [pointName(m), label(a, b), pointName(o), label(vertex, m), label(apex, o), label(vertex, m, apex)],
      ),
      definedPoints: [introducedMidpoint, introducedCentre].filter((name): name is string => !!name),
      cues: picture,
    },
    {
      id: 'skew-median-plane-foot',
      title: tr('Общий перпендикуляр'),
      lines: [`${tex(m, h)}\\perp ${slantName},\\quad ${tex(m, h)}\\perp ${tex(a, b)}`, `d=${tex(m, h)}`],
      note: tr(
        'Опустим из {{0}} перпендикуляр {{1}} на прямую {{2}}. Он лежит в плоскости ({{3}}), поэтому перпендикулярен и прямой {{4}}. Это общий перпендикуляр двух прямых.',
        [pointName(m), label(m, h), label(vertex, apex), label(vertex, m, apex), label(a, b)],
      ),
      ...(introducedFoot ? { definedPoints: [introducedFoot] } : {}),
      cues: resultCues,
    },
    {
      id: 'skew-median-plane-lengths',
      title: tr('Длины в осевом сечении'),
      lines: lengths,
      note: tr(
        'Длина медианы равностороннего треугольника равна стороне, умноженной на √3/2. Центр делит медиану в отношении 2 : 1 от вершины. Для неизвестных длин в сечении применяем теорему Пифагора.',
      ),
      cues: [
        ...picture,
        segment(vertex, m, 'a'),
        { kind: 'angle', at: o.position, toward1: vertex.position, toward2: apex.position, color: 'aux' },
      ],
    },
    {
      id: 'skew-median-plane-distance',
      title: tr('Расстояние через площадь треугольника'),
      lines: [
        `${medianName}\\cdot ${sh}=${slantName}\\cdot ${tex(m, h)}`,
        `d=${tex(m, h)}=\\dfrac{${medianName}\\cdot ${sh}}{${slantName}}=\\dfrac{${factor(medianLength)}\\cdot ${factor(height)}}{${slant.tex}}=${distance.tex}`,
      ],
      note: tr('Удвоенную площадь треугольника {{0}} выражаем через две пары основания и высоты.', [label(vertex, m, apex)]),
      cues: resultCues,
    },
  ];
  return {
    ok: true,
    solution: {
      question: tr('Расстояние между прямыми {{0}}{{1}} и {{2}}{{3}}', points.map(pointName)),
      steps,
      answerTex: `d = ${valueAnswerTex(distance)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}
