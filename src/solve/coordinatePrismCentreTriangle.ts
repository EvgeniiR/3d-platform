/** Read a triangle formed by prism face centres before substituting all three coordinates. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { sinDeg } from '../math/parse';
import { type Rad, radEq, radFromRat, radMul, radMulRat, radIsZero, radSquare } from '../math/rad';
import { rat } from '../math/rational';
import { vCross, vEq, vLenSq, vMid, vScale, vSub } from '../math/vec3';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { getTemplate, templateBuildContext } from '../model/templates';
import { divisionParameterReading } from './constructedPoints';
import { equalityChainTex, factorTex, freshPointName, vectorTex } from './helpers';
import { prismFaceCentreFrame, type PrismFaceCentre } from './prismFaceCentreFrame';
import { templateCoordinateSteps } from './templateCoordinates';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

type Triangle = readonly [Pt, Pt, Pt];
type Pair = readonly [Pt, Pt];
interface Side {
  point: Pt;
  centre: PrismFaceCentre;
  base: Pair;
  scale: Rad;
  division?: { share: Rad; row: string; parts?: readonly [Rad, Rad] };
}

const HALF = radFromRat(rat(1n, 2n));
const vertex = (point: Pt) => escapeName(point.name);
const label = (from: Pt, to: Pt) => displayName(from.name) + displayName(to.name);
const pointCue = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
const vectorCue = ([from, to]: Pair, color: Cue['color'], name = label(from, to)): Cue => ({
  kind: 'vector',
  from: from.position,
  to: to.position,
  color,
  label: name,
});

function medialArea(
  input: SolveInput,
  [a, b, c]: Triangle,
  [aTop, bTop, cTop]: Triangle,
  centres: Triangle,
): { points: Triangle; steps: SolutionStep[]; area: Rad } | null {
  const { scene, allPoints } = input;
  if (!scene?.template || scene.template.id !== 'general-prism' || !allPoints || !figureFollowsTemplate(scene)) return null;
  const context = templateBuildContext(getTemplate(scene.template.id)!, scene.template.params);
  if (context.choice('baseMode') !== 'sas') return null;
  const first = context.value('a'),
    second = context.value('b'),
    degrees = context.choice('angle');
  const baseArea = radMul(HALF, radMul(radMul(first, second), sinDeg(rat(BigInt(degrees)))));
  const area = radMul(radSquare(HALF), baseArea);
  const [p, q, r] = centres;
  const cross = vCross(vSub(q.position, p.position), vSub(r.position, p.position));
  if (!radEq(vLenSq(cross), radSquare(radMulRat(area, rat(2n))))) return null;

  const known = [...allPoints];
  const midpoints = (
    [
      [a, aTop],
      [b, bTop],
      [c, cTop],
    ] as const
  ).map(([from, to]) => {
    const preferred = /^[A-Z]$/.test(from.name) ? [`${from.name}'`, 'P', 'Q', 'R'] : ['P', 'Q', 'R'];
    const name = freshPointName(known, preferred);
    const point = { id: `midpoint:${from.id}:${to.id}`, name, position: vMid(from.position, to.position) };
    known.push(point);
    return point;
  });
  const [u, v, w] = midpoints;
  const showName = (points: readonly Pt[]) => points.map((point) => displayName(point.name)).join('');
  const areaName = (points: readonly Pt[]) => `S_{${points.map(vertex).join('')}}`;
  const base = [a, b, c];
  const showArea = areaName(centres);
  const showBase = areaName(base);
  const triangle = (points: readonly Pt[], color: Cue['color']): Cue => ({
    kind: 'polygon',
    points: points.map((point) => point.position),
    label: showName(points),
    color,
  });
  return {
    points: centres,
    area,
    steps: [
      {
        id: 'prism-lateral-edge-midpoints',
        title: tr('Середины боковых рёбер'),
        lines: [`${vectorTex(a, u)}=\\tfrac12${vectorTex(a, aTop)}`],
        note: tr(
          'Обозначим через {{0}} середины рёбер {{1}}. Треугольник {{2}} получается из {{3}} параллельным переносом на показанный вектор. В каждом боковом параллелограмме отрезок между серединами боковых рёбер проходит через центр и делится им пополам.',
          [
            midpoints.map((point) => displayName(point.name)).join(', '),
            [label(a, aTop), label(b, bTop), label(c, cTop)].join(', '),
            showName(midpoints),
            showName(base),
          ],
        ),
        cues: [
          triangle(base, 'aux'),
          triangle(midpoints, 'b'),
          vectorCue([a, u], 'b'),
          ...midpoints.map(pointCue),
          ...centres.map(pointCue),
        ],
      },
      {
        id: 'prism-medial-triangle-area',
        title: tr('Площадь треугольника из середин сторон'),
        lines: [
          `${showArea}=\\tfrac14${areaName(midpoints)}=\\tfrac14${showBase}`,
          `${showBase}=\\tfrac12 ${vertex(a)}${vertex(b)}\\cdot ${vertex(a)}${vertex(c)}\\sin\\angle ${vertex(b)}${vertex(a)}${vertex(c)}`,
          `${showArea}=\\tfrac14\\cdot\\tfrac12\\cdot${factorTex(first)}\\cdot${factorTex(second)}\\sin ${degrees}^\\circ=${radToTex(area)}`,
        ],
        note: tr(
          'Точки {{0}} — середины сторон {{1}}. Три средние линии дают подобие с коэффициентом 1/2, поэтому отношение площадей равно 1/4. Площадь основания находим по двум сторонам и углу между ними.',
          [centres.map((point) => displayName(point.name)).join(', '), showName([u, v, w])],
        ),
        cues: [triangle(midpoints, 'b'), triangle(centres, 'a'), ...midpoints.map(pointCue), ...centres.map(pointCue)],
      },
    ],
  };
}

export function coordinatePrismCentreTriangle(
  input: SolveInput,
  target: Triangle,
): { points: Triangle; steps: SolutionStep[]; area?: Rad } | null {
  const frame = prismFaceCentreFrame(input, target);
  if (!frame) return null;
  const { byId, supplied, base, top, centre } = frame;
  if (base.some((point) => !radIsZero(point.position.z))) return null;

  function side(start: PrismFaceCentre, end: Pt): Side | undefined {
    let other = centre(end);
    let division: Side['division'];
    if (!other) {
      const record = byId.get(end.id);
      const def = record?.def;
      if (record?.name !== end.name || (def?.kind !== 'midpoint' && def?.kind !== 'ratio' && def?.kind !== 'on-line')) return undefined;
      if (def.kind === 'on-line' && def.axis !== undefined) return undefined;
      const reverse = def.b === start.point.id;
      if (!reverse && def.a !== start.point.id) return undefined;
      const remote = supplied.get(reverse ? def.a : def.b);
      if (!remote) return undefined;
      other = centre(remote);
      const reading = divisionParameterReading(def, reverse);
      if (!other || !reading) return undefined;
      if (radIsZero(reading.t)) return undefined;
      division = { share: reading.t, row: reading.row, parts: reading.parts };
    }

    // The common translation and the common base endpoint both cancel in the difference.
    const from = start.base.find((point) => !other.base.includes(point));
    const to = other.base.find((point) => !start.base.includes(point));
    if (!from || !to || !start.base.some((point) => other.base.includes(point))) return undefined;
    const scale = division ? radMul(HALF, division.share) : HALF;
    if (!vEq(vSub(end.position, start.point.position), vScale(vSub(to.position, from.position), scale))) return undefined;
    return { point: end, centre: other, base: [from, to], scale, division };
  }

  const choice = target
    .map((point, i) => {
      const start = centre(point);
      if (!start) return undefined;
      const first = side(start, target[(i + 1) % 3]);
      const second = side(start, target[(i + 2) % 3]);
      return first && second ? { start, first, second } : undefined;
    })
    .find((choice) => choice !== undefined);
  if (!choice) return null;
  const { start, first, second } = choice;
  const centres = [...new Map([start, first.centre, second.centre].map((item) => [item.point.id, item])).values()];
  const points = [start.point, first.point, second.point] as const;
  if (base.length === 3 && !first.division && !second.division && centres.length === 3 && frame.matchesNativePositions()) {
    const [a, b, c] = base;
    const [aTop, bTop, cTop] = top;
    const medial = medialArea(input, [a, b, c], [aTop, bTop, cTop], points);
    if (medial) return medial;
  }
  const source = templateCoordinateSteps(input, base);
  if (!base.every((point) => source.derivedIds.has(point.id))) return null;
  const centreRows = centres.map(({ point, base, diagonal }) =>
    equalityChainTex([vertex(point), `\\dfrac{${diagonal.map(vertex).join('+')}}2`, `\\dfrac{${base.map(vertex).join('+')}+\\vec{d}}2`]),
  );
  const sides = [first, second];
  const sideRows = sides.flatMap(({ point, centre, base, scale, division }) => {
    const centreVector = vectorTex(start.point, centre.point);
    const baseVector = vectorTex(...base);
    const named = vectorTex(start.point, point);
    const value = vecToTex(vSub(point.position, start.point.position));
    if (!division) return [equalityChainTex([named, `\\tfrac12${baseVector}`, value])];
    const parameter = `t_{${vertex(point)}}`;
    return [
      `${centreVector}=\\tfrac12${baseVector}`,
      ...(division.parts
        ? [`${vertex(start.point)}${vertex(point)}:${vertex(point)}${vertex(centre.point)}=${division.parts.map(radToTex).join(':')}`]
        : []),
      division.row.replace(/^t/, parameter),
      equalityChainTex([named, `${parameter}${centreVector}`, `${factorTex(scale)}${baseVector}`, value]),
    ];
  });

  return {
    points,
    steps: [
      ...source.steps,
      {
        id: 'prism-centre-midpoints',
        title: tr('Середины диагоналей боковых граней'),
        lines: [`\\vec{d}=${vectorTex(base[0], top[0])}`, ...centreRows],
        note: tr(
          'Верхнее основание получается переносом нижнего на вектор d. Центр боковой грани — середина её диагонали. В формулах буквами точек обозначены их радиус-векторы.',
        ),
        cues: [
          vectorCue([base[0], top[0]], 'b', 'd'),
          ...centres.flatMap(({ point, diagonal }) => [
            pointCue(point),
            {
              kind: 'segment' as const,
              from: diagonal[0].position,
              to: diagonal[1].position,
              label: label(...diagonal),
              color: 'a' as const,
            },
          ]),
        ],
      },
      {
        id: 'prism-centre-side-vectors',
        title: tr('Векторы сторон'),
        lines: sideRows,
        note:
          tr('В разности радиус-векторов центров сокращаются общий вектор переноса и общая вершина основания.') +
          (sides.some((side) => side.division) ? tr(' При делении отрезка умножаем его вектор на указанную долю.') : ''),
        cues: [
          { kind: 'polygon', points: points.map((point) => point.position), color: 'a', filled: true },
          ...points.map((point) => pointCue(point)),
          ...sides.flatMap((side, i) => {
            const color = i === 0 ? 'a' : 'b';
            return [
              vectorCue([start.point, side.point], color),
              vectorCue(side.base, color),
              ...(side.division ? [pointCue(side.centre.point), vectorCue([start.point, side.centre.point], 'aux')] : []),
            ];
          }),
        ],
      },
    ],
  };
}
