/** Read two triangle side vectors from lateral face centres before substituting coordinates. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { type Rad, radFromRat, radMul, radIsZero } from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vEq, vIsZero, vScale, vSub } from '../math/vec3';
import { getTemplate } from '../model/templates';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { divisionParameterReading } from './constructedPoints';
import { parallelFaceIndices } from './figureParallels';
import { equalityChainTex, factorTex, vectorTex } from './helpers';
import { templateCoordinateSteps } from './templateCoordinates';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

type Triangle = readonly [Pt, Pt, Pt];
type Pair = readonly [Pt, Pt];
interface Centre {
  point: Pt;
  base: Pair;
  diagonal: Pair;
}
interface Side {
  point: Pt;
  centre: Centre;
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

export function coordinatePrismCentreTriangle(input: SolveInput, target: Triangle): { points: Triangle; steps: SolutionStep[] } | null {
  const scene = input.scene;
  const template = scene?.template && getTemplate(scene.template.id);
  if (!scene || !template || !input.allPoints) return null;
  const byId = new Map(scene.points.map((point) => [point.id, point]));
  if (!target.some((point) => byId.get(point.id)?.def.kind === 'face-center')) return null;
  const native = templateNativeSlots(template, scene);
  if (!native?.complete) return null;
  const rings = parallelFaceIndices(template.id, native.points.length, false)[0];
  if (!rings) return null;

  const supplied = new Map(input.allPoints.map((point) => [point.id, point]));
  const [base, top] = rings.map((ring) => ring.map((index) => supplied.get(native.points[index]!.id)));
  if (!base.every((point): point is Pt => point !== undefined) || !top.every((point): point is Pt => point !== undefined)) return null;
  const translation = vSub(top[0].position, base[0].position);
  if (vIsZero(translation) || !base.every((point, i) => vEq(vAdd(point.position, translation), top[i].position))) return null;
  if (base.some((point) => !radIsZero(point.position.z))) return null;

  const edges = base.map((point, i) => {
    const next = (i + 1) % base.length;
    return {
      base: [point, base[next]] as const,
      diagonal: [point, top[next]] as const,
      face: new Set([point.id, base[next].id, top[next].id, top[i].id]),
    };
  });

  function centre(point: Pt): Centre | undefined {
    const record = byId.get(point.id);
    const def = record?.def;
    if (
      record?.name !== point.name ||
      def?.kind !== 'face-center' ||
      def.definition !== 'parallelogram-diagonals' ||
      def.refs.length !== 4 ||
      new Set(def.refs).size !== 4
    )
      return undefined;
    const edge = edges.find((edge) => def.refs.every((id) => edge.face.has(id)));
    if (!edge || !vEq(point.position, vScale(vAdd(edge.diagonal[0].position, edge.diagonal[1].position), HALF))) return undefined;
    return { point, base: edge.base, diagonal: edge.diagonal };
  }

  function side(start: Centre, end: Pt): Side | undefined {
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
  const source = templateCoordinateSteps(input, base);
  if (!base.every((point) => source.derivedIds.has(point.id))) return null;

  const { start, first, second } = choice;
  const centres = [...new Map([start, first.centre, second.centre].map((item) => [item.point.id, item])).values()];
  const points = [start.point, first.point, second.point] as const;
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
