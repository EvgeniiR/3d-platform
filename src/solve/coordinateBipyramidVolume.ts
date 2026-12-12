/** Coordinate measurement of two pyramids on a common polygonal section. */
import { heightSymbols, pyramidSymbol } from './templates/symbolFigures';
import { polygonAreaVector } from '../geometry/section';
import { squarePolarFrame } from '../geometry/squareBipyramid';
import { tr } from '../i18n/messages';
import { displayName, escapeName, linearFormTex, radToTex, toSmallestIntegers, vecToTex } from '../math/format';
import {
  RAD_ONE,
  radAbs,
  radAdd,
  radCmp,
  radEq,
  radFromInt,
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
import { insideConvex, type V3, v3, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import { traversalForDisplay } from '../model/sceneNames';
import { affineCoefficients } from './affineCoordinates';
import { boxFaceCentreCoordinates, centredOctahedron } from './centredOctahedron';
import { coordinateSteps } from './constructedPoints';
import { vectorRatio } from './coordinateFaceArea';
import type { CoordinateOperations } from './coordinateOperations';
import { coordinateSymbols } from './dimensions';
import { coordinateCrossLines, equalityChainTex, factorTex, freshPointName, MEETING_POINT_NAMES, sumLines, vectorTex } from './helpers';
import { segmentMeetsPlane } from './segmentPlane';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

const axes = ['x', 'y', 'z'] as const;

/** In the centred box frame, a coordinate plane cuts the face centres into two pyramids on one rhombus. */
export function coordinateBoxFaceCentreVolume(
  input: SolveInput,
  points: readonly Pt[],
  indexedFaces: readonly number[][],
  volume: Rad,
): SolutionStep[] | null {
  const frame = centredOctahedron(
    points.map(({ position }) => position),
    indexedFaces,
  );
  if (!frame) return null;
  const centre = freshPointName(input.allPoints ?? points, ['O', 'T']);
  const box = boxFaceCentreCoordinates(input, points, frame, centre);
  if (!box) return null;

  const [a, b, height] = box.halfLengths.map((value) => radMulRat(value, rat(2n)));
  const area = radMulRat(radMul(a, b), rat(1n, 2n));
  if (!radEq(radMulRat(radMul(area, height), rat(1n, 3n)), volume)) return null;

  const name = ({ name }: Pt) => escapeName(name);
  const [[negativeX, positiveX], [negativeY, positiveY], [negativeZ, positiveZ]] = box.pairs;
  const equator = [positiveX, positiveY, negativeX, negativeY].map((end) => points[end]);
  const poles = [points[positiveZ], points[negativeZ]] as const;
  const z = box.symbols[2];
  const diagonal = (from: Pt, to: Pt) => name(from) + name(to);
  const axis = diagonal(...poles);
  const base = `S_{${equator.map(name).join('')}}`;
  const baseCue: Cue = { kind: 'polygon', points: equator.map(({ position }) => position), color: 'a', filled: true };
  const axisCue: Cue = { kind: 'segment', from: poles[0].position, to: poles[1].position, color: 'b' };
  const centreCue: Cue = { kind: 'point', at: frame.centre, label: displayName(centre), color: 'aux' };
  const bodyCues: Cue[] = [
    baseCue,
    axisCue,
    centreCue,
    ...poles.map(({ name, position }): Cue => ({ kind: 'point', at: position, label: displayName(name), color: 'b' })),
  ];
  return [
    box.step,
    {
      id: 'polyhedron-bipyramid-partition',
      title: tr('Две пирамиды с общим основанием'),
      lines: [
        `${z}=0:\\quad ${equator.map(name).join(',\\;')}`,
        `${z}_{${name(poles[0])}}=${radToTex(box.halfLengths[2])},\\quad ${z}_{${name(poles[1])}}=-${radToTex(box.halfLengths[2])}`,
      ],
      note: tr(
        'Четыре центра в плоскости {{0}} = 0 образуют ромб с диагоналями на осях. В выпуклой комбинации сначала объединяем два центра вне ромба в точку на отрезке между ними. Эта точка лежит на отрезке от начала координат до одной из двух вершин. Начало координат принадлежит ромбу, поэтому оболочка состоит из двух пирамид.',
        [z],
      ),
      cues: bodyCues,
    },
    {
      id: 'polyhedron-volume',
      symbolFigures: heightSymbols(frame.centre, poles),
      title: tr('Объём'),
      lines: [
        `${diagonal(equator[0], equator[2])}=${radToTex(a)},\\quad ${diagonal(equator[1], equator[3])}=${radToTex(b)},\\quad h_1+h_2=${axis}=${radToTex(height)}`,
        `${base}=\\dfrac{${factorTex(a)}\\cdot${factorTex(b)}}{2}=${radToTex(area)}`,
        `V=\\dfrac{${base}(h_1+h_2)}{3}=\\dfrac{${factorTex(area)}\\cdot${factorTex(height)}}{3}=${radToTex(volume)}`,
      ],
      note: tr(
        'Из координат находим длины двух перпендикулярных диагоналей ромба и расстояние между вершинами пирамид по оси {{0}}. Это расстояние равно сумме высот. Складываем объёмы пирамид, вынося общую площадь основания.',
        [z],
      ),
      cues: bodyCues,
    },
  ];
}

/** The two pyramids fill the convex hull exactly when the segment between the apices meets the common base. */
export function coordinateBipyramidVolume(
  input: SolveInput,
  points: readonly Pt[],
  volume: Rad,
  operations: CoordinateOperations,
  stepId: (id: string) => string,
): SolutionStep[] | null {
  if (points.length !== 5) return null;
  for (const [index, axis] of axes.entries()) {
    const level = points
      .map((point) => point.position[axis])
      .find((candidate) => points.filter((point) => radEq(point.position[axis], candidate)).length === 3);
    if (!level) continue;
    const base = points.filter((point) => radEq(point.position[axis], level));
    const [a, b, c] = base;
    const [s, t] = points.filter((point) => !radEq(point.position[axis], level));
    const u = vSub(b.position, a.position);
    const v = vSub(c.position, a.position);
    const normal = vCross(u, v);
    if (radIsZero(normal[axis])) continue;

    const plane = { normal, point: a.position };
    const meeting = segmentMeetsPlane(s.position, t.position, plane);
    if (!meeting.ok || meeting.where !== 'inside') continue;
    const coefficients = affineCoefficients([u, v], vSub(meeting.point, a.position));
    if (!coefficients || coefficients.some((coefficient) => radSign(coefficient) <= 0)) continue;
    const [alpha, beta] = coefficients;
    const sum = radAdd(alpha, beta);
    if (radCmp(sum, RAD_ONE) >= 0) continue;
    const heights = [s, t].map(({ position }) => radAbs(radSub(position[axis], level)));
    const twiceArea = radAbs(normal[axis]);
    const area = radMulRat(twiceArea, rat(1n, 2n));
    if (!radEq(radMulRat(radMul(area, radAdd(heights[0], heights[1])), rat(1n, 3n)), volume)) continue;

    const k: Pt = {
      id: 'bipyramid-equator-meeting',
      name: freshPointName(input.allPoints ?? points, MEETING_POINT_NAMES),
      position: meeting.point,
    };
    const name = (point: Pt) => escapeName(point.name);
    const baseName = base.map(name).join('');
    const baseLabel = base.map((point) => displayName(point.name)).join('');
    const symbol = coordinateSymbols(input.scale)[index];
    const segmentLabel = (from: Pt, to: Pt) => displayName(from.name) + displayName(to.name);
    const coord = (point: Pt) => `${symbol}_{${name(point)}}`;
    const baseCue: Cue = { kind: 'polygon', points: base.map((point) => point.position), color: 'a', label: baseLabel, filled: true };
    const pointCue = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    const partition: SolutionStep = {
      id: 'polyhedron-bipyramid-partition',
      title: tr('Две пирамиды с общим основанием'),
      defines: displayName(k.name),
      lines: [
        `${symbol}=${radToTex(level)},\\qquad t_0=\\dfrac{${coord(a)}-${coord(s)}}{${coord(t)}-${coord(s)}}=${radToTex(meeting.t)}`,
        `${name(k)}=${name(s)}+t_0${vectorTex(s, t)}=${vecToTex(meeting.point)}`,
        `${vectorTex(a, k)}=${factorTex(alpha)}${vectorTex(a, b)}+${factorTex(beta)}${vectorTex(a, c)}`,
        `0<${radToTex(alpha)},\\quad 0<${radToTex(beta)},\\quad ${radToTex(alpha)}+${radToTex(beta)}=${radToTex(sum)}<1`,
      ],
      note: tr(
        'Положительные коэффициенты с суммой меньше единицы помещают {{0}} внутрь основания. В выпуклой комбинации вершин можно сгруппировать две вершины вне основания, заменив их точкой на {{1}} или {{2}}. Поэтому оболочка состоит из двух пирамид по разные стороны основания.',
        [displayName(k.name), segmentLabel(s, k), segmentLabel(k, t)],
      ),
      cues: [
        baseCue,
        ...points.map(pointCue),
        pointCue(k),
        { kind: 'segment', from: s.position, to: t.position, color: 'b', label: segmentLabel(s, t) },
        ...[b, c, k].map((end): Cue => ({ kind: 'vector', from: a.position, to: end.position, color: 'aux', label: segmentLabel(a, end) })),
      ],
    };
    const owner = 'polyhedron-bipyramid-area';
    const cross = operations.cross([a, b], [a, c], stepId(owner));
    const areaName = `S_{${baseName}}`;
    operations.measureArea(base, cross.raw, stepId(owner), areaName);
    return [
      ...coordinateSteps(input, points),
      partition,
      {
        id: owner,
        title: tr('Площадь основания {{0}}', [baseLabel]),
        lines: [
          ...coordinateCrossLines(cross, cross.operation.symbol),
          equalityChainTex([areaName, `\\dfrac{${radToTex(twiceArea)}}{2}`, radToTex(area)]),
        ],
        note: tr('Площадь треугольника равна половине длины векторного произведения векторов двух его сторон.'),
        cues: [
          baseCue,
          ...base.map(pointCue),
          ...[b, c].map((end): Cue => ({ kind: 'vector', from: a.position, to: end.position, color: 'aux', label: segmentLabel(a, end) })),
        ],
      },
      {
        id: 'polyhedron-volume',
        title: tr('Объём'),
        lines: [
          ...[s, t].map((apex, i) => `h_{${i + 1}}=\\left|${coord(apex)}-${coord(a)}\\right|=${radToTex(heights[i])}`),
          `V=\\dfrac{${areaName}(h_1+h_2)}{3}`,
          `V=\\dfrac{${factorTex(area)}\\cdot(${heights.map(radToTex).join('+')})}{3}=${radToTex(volume)}`,
        ],
        note: tr('Высоты — расстояния от вершин до плоскости общего основания. Складываем объёмы пирамид, вынося общую площадь основания.'),
        cues: [
          baseCue,
          pointCue(s),
          pointCue(t),
          ...[s, t].map((apex, i): Cue => ({
            kind: 'segment',
            from: apex.position,
            to: { ...apex.position, [axis]: level },
            color: i ? 'b' : 'result',
            label: i ? 'h₂' : 'h₁',
            dashed: true,
          })),
        ],
      },
    ];
  }
  return null;
}

/** A convex equator shared by two pyramids, including oblique polygons in any coordinate plane. */
export function coordinatePolygonBipyramidVolume(
  input: SolveInput,
  points: readonly Pt[],
  faces: readonly (readonly V3[])[],
  volume: Rad,
): SolutionStep[] | null {
  const size = points.length - 2;
  if (size < 3 || size > 6 || faces.length !== 2 * size || faces.some((face) => face.length !== 3)) return null;
  const has = (face: readonly V3[], point: Pt) => face.some((corner) => vEq(corner, point.position));
  // Prefer the horizontal equator when a square bipyramid has several equally simple cuts.
  const equator =
    size === 4 ? points.find(({ position }) => points.filter((point) => radEq(position.z, point.position.z)).length === size) : undefined;
  const polesFirst = equator
    ? [
        ...points.filter((point) => !radEq(equator.position.z, point.position.z)),
        ...points.filter((point) => radEq(equator.position.z, point.position.z)),
      ]
    : points;
  let fallback: SolutionStep[] | null = null;
  for (const s of polesFirst) {
    const sides = faces.filter((face) => has(face, s));
    if (sides.length !== size) continue;
    for (const t of polesFirst.slice(polesFirst.indexOf(s) + 1)) {
      const otherSides = faces.filter((face) => has(face, t));
      if (otherSides.length !== size || otherSides.some((face) => has(face, s))) continue;
      const base = points.filter((point) => point !== s && point !== t);
      const edges = sides.map((face) => base.filter((point) => has(face, point)));
      if (
        !edges.every((edge) => edge.length === 2) ||
        !edges.every((edge) => otherSides.some((face) => edge.every((point) => has(face, point))))
      )
        continue;
      const ring: Pt[] = [base[0]];
      while (ring.length < size) {
        const edge = edges.find((pair) => pair.includes(ring.at(-1)!) && pair.some((point) => !ring.includes(point)));
        if (!edge) break;
        ring.push(edge.find((point) => !ring.includes(point))!);
      }
      if (ring.length !== size || !edges.some((pair) => pair.includes(ring[0]) && pair.includes(ring.at(-1)!))) continue;
      const cycle = traversalForDisplay(ring, ({ name, id }) => [name, id]);
      const [a, b, c] = cycle;
      const positions = cycle.map(({ position }) => position);
      const anchored = (point: Pt) => vSub(point.position, a.position);
      const normal = vCross(anchored(b), anchored(c));
      if (vIsZero(normal) || cycle.some((point) => !radIsZero(vDot(normal, anchored(point))))) continue;
      const areaVector = polygonAreaVector(positions);
      if (vIsZero(areaVector)) continue;
      const plane = { point: a.position, normal: areaVector };
      const meeting = segmentMeetsPlane(s.position, t.position, plane);
      if (!meeting.ok || meeting.where !== 'inside' || !insideConvex(positions, areaVector, meeting.point, { strict: true })) continue;
      const square = squareBipyramidVolume(input, points, cycle, s, t, meeting.point, volume);
      if (square) return square;
      if (fallback) continue;
      const heights = [s, t].map((point) => radAbs(vDot(areaVector, anchored(point))));
      if (!radEq(radMulRat(radAdd(heights[0], heights[1]), rat(1n, 6n)), volume)) continue;
      const coefficients = toSmallestIntegers([normal.x, normal.y, normal.z, radNeg(vDot(normal, a.position))]);
      if (!coefficients) continue;
      const rawNormal = v3(radFromInt(coefficients[0]), radFromInt(coefficients[1]), radFromInt(coefficients[2]));
      const signedNormal = vScale(rawNormal, radFromInt(radSign(vDot(areaVector, rawNormal))));
      const terms = cycle.map((point, index) => {
        const next = cycle[(index + 1) % size];
        return vDot(vCross(vSub(next.position, point.position), vSub(meeting.point, point.position)), signedNormal);
      });
      if (!terms.every((term) => radSign(term) > 0)) continue;

      const label = (vertices: readonly Pt[]) => vertices.map(({ name }) => displayName(name)).join('');
      const k: Pt = {
        id: 'bipyramid-equator-meeting',
        name: freshPointName(input.allPoints ?? points, MEETING_POINT_NAMES),
        position: meeting.point,
      };
      const baseCue: Cue = { kind: 'polygon', points: positions, color: 'a', label: label(cycle), filled: true };
      const mark = (point: Pt, color: 'a' | 'b' | 'aux'): Cue => ({ kind: 'point', at: point.position, label: label([point]), color });
      const segment = (from: Pt, to: Pt, color: 'a' | 'b' | 'aux'): Cue => ({
        kind: 'segment',
        from: from.position,
        to: to.position,
        label: label([from, to]),
        color,
      });
      const fan = cycle.slice(1, -1).map((from, index) => [from, cycle[index + 2]] as const);
      const product = (i: number) => '\\vec w_{' + (i + 1) + '}';
      const triple = (point: Pt) => '\\dfrac{\\left|\\vec W\\cdot' + vectorTex(a, point) + '\\right|}{6}';
      const authored = points.every((point) => input.scene?.points.some(({ id, def }) => id === point.id && def.kind === 'coords'));
      const steps: SolutionStep[] = [
        ...(authored ? [] : coordinateSteps(input, points)),
        {
          id: 'polyhedron-bipyramid-partition',
          title: tr('Две пирамиды с общим основанием'),
          definedPoints: [label([k])],
          lines: [
            linearFormTex(coefficients[0], coefficients[1], coefficients[2], coefficients[3], coordinateSymbols(input.scale)) + '=0',
            escapeName(k.name) + '=' + escapeName(s.name) + '+' + factorTex(meeting.t) + vectorTex(s, t) + '=' + vecToTex(k.position),
            '0<' + radToTex(meeting.t) + '<1',
            '\\vec n=' + vecToTex(signedNormal),
            'g_i=(\\overrightarrow{X_iX_{i+1}}\\times\\overrightarrow{X_i' + escapeName(k.name) + '})\\cdot\\vec n',
            '(g_1,\\ldots,g_' + size + ')=(' + terms.map(radToTex).join(';\\,') + ')',
          ],
          note: tr(
            'Подставляем отрезок {{0}} в уравнение плоскости {{1}}. Xᵢ — вершины основания по обходу. Все gᵢ положительны, поэтому {{2}} внутри. В выпуклой комбинации сгруппируем две вершины вне основания: их вклад лежит на {{0}}, в одной из пирамид. Остальные точки лежат в общем основании, значит, комбинация в той же пирамиде.',
            [label([s, t]), label(cycle), label([k])],
          ),
          cues: [baseCue, mark(s, 'a'), mark(t, 'b'), mark(k, 'aux'), segment(s, t, 'aux')],
        },
        {
          id: 'polyhedron-bipyramid-area',
          title: tr('Векторная площадь основания {{0}}', [label(cycle)]),
          lines: [
            ...fan.map(
              ([from, to], i) =>
                product(i) + '=' + vectorTex(a, from) + '\\times' + vectorTex(a, to) + '=' + vecToTex(vCross(anchored(from), anchored(to))),
            ),
            ...sumLines(
              '\\vec W',
              fan.map((_, i) => product(i)),
              vecToTex(areaVector),
            ),
          ],
          note: tr(
            'Диагонали из {{0}} делят выпуклое основание на треугольники с согласованным обходом. Их векторные произведения сонаправлены. Длина суммы равна удвоенной площади основания.',
            [label([a])],
          ),
          cues: [baseCue, ...cycle.map((point) => mark(point, 'a')), ...cycle.slice(2, -1).map((point) => segment(a, point, 'aux'))],
        },
        {
          id: 'polyhedron-volume',
          title: tr('Объём'),
          lines: [
            'V_1=' + triple(s) + '=\\dfrac{' + radToTex(heights[0]) + '}{6}',
            'V_2=' + triple(t) + '=\\dfrac{' + radToTex(heights[1]) + '}{6}',
            'V=V_1+V_2=' + radToTex(volume),
          ],
          note: tr(
            'Вектор W имеет длину вдвое больше площади основания. Его скалярное произведение с вектором от основания к вершине по модулю равно этой длине, умноженной на высоту. Делим на шесть и складываем.',
          ),
          cues: [baseCue, mark(a, 'a'), mark(s, 'a'), mark(t, 'b'), segment(a, s, 'a'), segment(a, t, 'b')],
          symbolFigures: [s, t].map((pole, i) =>
            pyramidSymbol(
              i + 1,
              cycle.map((p) => p.position),
              pole.position,
            ),
          ),
        },
      ];
      if (size !== 4) return steps;
      fallback = steps;
    }
  }
  return fallback;
}

/** Use the square and the two actual perpendicular heights when the polar line passes through its centre. */
function squareBipyramidVolume(
  input: SolveInput,
  points: readonly Pt[],
  cycle: readonly Pt[],
  s: Pt,
  t: Pt,
  centre: V3,
  volume: Rad,
): SolutionStep[] | null {
  if (
    !squarePolarFrame(
      cycle.map((point) => point.position),
      [s.position, t.position],
      centre,
    )
  )
    return null;
  const [a, b, c, d] = cycle;
  const u = vSub(b.position, a.position);
  const v = vSub(d.position, a.position);
  const first = vSub(s.position, centre);
  const second = vSub(t.position, centre);
  const h1 = radSqrt(vLenSq(first));
  const h2 = radSqrt(vLenSq(second));
  const ratio = vectorRatio(second, first);
  const area = vLenSq(u);
  if (!h1 || !h2 || !ratio || !radEq(radMulRat(radMul(area, radAdd(h1, h2)), rat(1n, 3n)), volume)) return null;

  const name = (point: Pt) => escapeName(point.name);
  const label = (vertices: readonly Pt[]) => vertices.map((point) => displayName(point.name)).join('');
  const k: Pt = {
    id: 'bipyramid-equator-meeting',
    name: freshPointName(input.allPoints ?? points, MEETING_POINT_NAMES),
    position: centre,
  };
  const areaName = `S_{${cycle.map(name).join('')}}`;
  const base: Cue = { kind: 'polygon', points: cycle.map((point) => point.position), color: 'a', label: label(cycle), filled: true };
  const mark = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: label([point]), color: 'aux' });
  const side = (end: Pt, label: string, color: 'a' | 'b'): Cue => ({
    kind: 'vector',
    from: a.position,
    to: end.position,
    label,
    color,
  });
  const height = (pole: Pt, color: 'a' | 'b'): Cue => ({
    kind: 'segment',
    from: k.position,
    to: pole.position,
    label: label([k, pole]),
    color,
  });
  const authored =
    !input.scene?.template && points.every((point) => input.scene?.points.some(({ id, def }) => id === point.id && def.kind === 'coords'));
  return [
    ...(authored ? [] : coordinateSteps(input, points)),
    {
      id: 'polyhedron-bipyramid-partition',
      title: tr('Две пирамиды на общем квадрате'),
      definedPoints: [label([k])],
      lines: [
        `\\vec u=${vectorTex(a, b)}=${vecToTex(u)}`,
        `\\vec v=${vectorTex(a, d)}=${vecToTex(v)}`,
        `${vectorTex(a, c)}=\\vec u+\\vec v`,
        `|\\vec u|^2=|\\vec v|^2,\\quad \\vec u\\cdot\\vec v=0`,
        `${vectorTex(a, k)}=\\dfrac12${vectorTex(a, c)},\\quad ${name(k)}=${vecToTex(centre)}`,
        `${vectorTex(k, s)}=${vecToTex(first)}`,
        `${vectorTex(k, t)}=${vecToTex(second)}=${factorTex(ratio)}${vectorTex(k, s)}`,
        `${vectorTex(k, s)}\\cdot\\vec u=${vectorTex(k, s)}\\cdot\\vec v=0`,
      ],
      note: tr(
        'Равные перпендикулярные стороны задают квадрат. Вершины пирамид лежат на нормали по разные стороны от его центра. В выпуклой комбинации вершин объединяем их вклад в точку отрезка {{0}}. Она лежит в одной из пирамид вместе с общим основанием, поэтому пирамиды заполняют многогранник.',
        [label([s, t])],
      ),
      cues: [base, ...points.map(mark), mark(k), side(b, 'u', 'a'), side(d, 'v', 'b'), height(s, 'a'), height(t, 'b')],
    },
    {
      id: 'polyhedron-volume',
      title: tr('Объём'),
      lines: [
        `${areaName}=|\\vec u|^2=${radToTex(area)}`,
        `h_1=|${vectorTex(k, s)}|=${radToTex(h1)},\\quad h_2=|${vectorTex(k, t)}|=${radToTex(h2)}`,
        `V=\\dfrac{${areaName}(h_1+h_2)}{3}`,
        `V=\\dfrac{${factorTex(area)}\\cdot(${radToTex(h1)}+${radToTex(h2)})}{3}=${radToTex(volume)}`,
      ],
      note: tr('Площадь квадрата равна квадрату стороны. У двух пирамид общее основание. Складываем их объёмы, используя длины высот.'),
      cues: [base, mark(k), mark(s), mark(t), side(b, 'u', 'a'), height(s, 'a'), height(t, 'b')],
      symbolFigures: heightSymbols(k.position, [s, t]),
    },
  ];
}
