/** A common coordinate height reduces a ratio of prism volumes to a ratio of base areas. */
import { tr } from '../i18n/messages';
import { polygonAreaVector } from '../geometry/section';
import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { radAbs, radCmp, radDiv, radEq, radIsZero, radMul, radMulRat, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vEq, vSub, type V3 } from '../math/vec3';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { traversalForDisplay } from '../model/sceneNames';
import { coordinateSteps } from './constructedPoints';
import type { CoordinateOperations } from './coordinateOperations';
import { coordinateSymbols } from './dimensions';
import { equalityChainTex, factorTex, vectorTex } from './helpers';
import type { Cue, Pt, SolutionStep, SolveInput, SolveOutcome } from './types';

const axes = ['x', 'y', 'z'] as const;
type Axis = (typeof axes)[number];

interface Body {
  readonly id: string;
  readonly faces: readonly (readonly V3[])[];
  readonly vertices: readonly Pt[];
}

interface Prism {
  /** Base cycle in display order and its exact translate in corresponding order. */
  readonly base: readonly Pt[];
  readonly top: readonly Pt[];
  readonly shift: V3;
}

function parallelLayers(body: Body, axis: Axis): Prism | null {
  const size = body.vertices.length / 2;
  if (size !== 3 && size !== 4) return null;
  const layers = body.faces
    .filter((face) => face.length === size && face.every((point) => radEq(point[axis], face[0][axis])))
    .sort((left, right) => radCmp(left[0][axis], right[0][axis]));
  if (layers.length !== 2 || radEq(layers[0][0][axis], layers[1][0][axis])) return null;
  const named = (layer: readonly V3[]) => layer.map((corner) => body.vertices.find((point) => vEq(corner, point.position)));
  const lower = named(layers[0]);
  const upper = named(layers[1]);
  if (!lower.every((point) => point !== undefined) || !upper.every((point) => point !== undefined)) return null;
  const base = traversalForDisplay(lower, ({ name, id }) => [name, id]);
  for (const corner of upper) {
    const shift = vSub(corner.position, base[0].position);
    const top = base.map((point) => upper.find((candidate) => vEq(candidate.position, vAdd(point.position, shift))));
    if (top.every((point) => point !== undefined)) return { base, top, shift };
  }
  return null;
}

function baseArea(
  prism: Prism,
  body: Body,
  axis: Axis,
  order: number,
  operations: CoordinateOperations,
): { step: SolutionStep; area: Rad; name: string; mark: Cue } {
  const { base } = prism;
  const positions = base.map((point) => point.position);
  const [a, b, c, d] = base;
  const directions: [[Pt, Pt], [Pt, Pt]] = [[a, d ? c : b], d ? [b, d] : [a, c]];
  const [u, v] = directions.map(([from, to]) => vSub(to.position, from.position));
  const axisIndex = axes.indexOf(axis);
  const p = axes[(axisIndex + 1) % 3];
  const q = axes[(axisIndex + 2) % 3];
  const id = 'prism-ratio-base-' + order;
  const labelFor = (ring: readonly Pt[]) => ring.map((point) => displayName(point.name)).join('');
  const label = labelFor(base);
  const triangles = d
    ? [
        [a, b, c],
        [a, c, d],
      ]
    : [];
  const name = 'S_{' + base.map((point) => escapeName(point.name)).join('') + '}';
  const cross = operations.cross(directions[0], directions[1], id);
  const raw = cross.raw;
  // For ABCD the product AC × BD is the sum of the oriented products for ABC and ACD.
  if (!vEq(raw, polygonAreaVector(positions))) throw Error('Prism base cross does not match its oriented contour');
  operations.measureArea(base, raw, id, name);
  const twiceArea = radAbs(raw[axis]);
  const area = radMulRat(twiceArea, rat(1n, 2n));
  const mark: Cue = { kind: 'polygon', points: positions, color: order === 1 ? 'a' : 'b', label, filled: true };
  const half = '\\dfrac{' + radToTex(twiceArea) + '}{2}';
  const product =
    '\\left|' + factorTex(u[p]) + '\\cdot ' + factorTex(v[q]) + '-' + factorTex(u[q]) + '\\cdot ' + factorTex(v[p]) + '\\right|';
  return {
    area,
    name,
    mark,
    step: {
      id,
      title: tr('Площадь основания {{0}}', [label]),
      lines: [
        cross.operation.symbol + '=' + directions.map(([from, to]) => vectorTex(from, to)).join('\\times '),
        '\\left|' + cross.operation.symbol + '\\right|=' + product + '=' + radToTex(twiceArea),
        equalityChainTex([name, half, radToTex(area)]),
      ],
      note: d
        ? tr(
            'Векторное произведение диагональных векторов равно сумме произведений для треугольников {{0}} и {{1}}, на которые диагональ {{2}} делит основание. Их обход согласован, поэтому половина длины суммы даёт площадь.',
            [labelFor(triangles[0]), labelFor(triangles[1]), labelFor([a, c])],
          )
        : tr('Площадь треугольника равна половине длины векторного произведения векторов двух его сторон.'),
      cues: [
        { kind: 'body', id: body.id, color: 'aux' },
        ...(d
          ? triangles.map((triangle, i): Cue => ({
              kind: 'polygon',
              points: triangle.map((point) => point.position),
              color: i === 0 ? 'a' : 'b',
              label: labelFor(triangle),
              filled: true,
            }))
          : [mark]),
        ...base.map((point): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })),
        ...directions.map(([from, to], index): Cue => ({
          kind: 'vector',
          from: from.position,
          to: to.position,
          label: displayName(from.name) + displayName(to.name),
          color: index ? 'b' : 'a',
        })),
      ],
    },
  };
}

export function coordinatePrismRatio(
  input: SolveInput,
  first: Body,
  second: Body,
  quotient: string,
  operations: CoordinateOperations,
): SolveOutcome | null {
  for (const axis of axes) {
    const a = parallelLayers(first, axis);
    const b = parallelLayers(second, axis);
    if (
      !a ||
      !b ||
      !vEq(a.shift, b.shift) ||
      !radEq(a.base[0].position[axis], b.base[0].position[axis]) ||
      !radEq(a.top[0].position[axis], b.top[0].position[axis])
    )
      continue;

    const height = radAbs(a.shift[axis]);
    const areaOf = (prism: Prism) => radMulRat(radAbs(polygonAreaVector(prism.base.map((point) => point.position))[axis]), rat(1n, 2n));
    const baseAreas = [areaOf(a), areaOf(b)];
    if (baseAreas.some(radIsZero)) continue;
    const vFirst = measuresOfPolyhedron(first.faces)?.volume;
    const vSecond = measuresOfPolyhedron(second.faces)?.volume;
    if (!vFirst || !vSecond || !radEq(vFirst, radMul(baseAreas[0], height)) || !radEq(vSecond, radMul(baseAreas[1], height))) continue;
    const ratio = radDiv(baseAreas[0], baseAreas[1]);
    if (!ratio) continue;

    const cards = [baseArea(a, first, axis, 1, operations), baseArea(b, second, axis, 2, operations)];
    const pairs = [a, b]
      .flatMap((prism) => prism.base.map((point, index) => [point, prism.top[index]] as const))
      .filter(([from, to], index, all) => all.findIndex(([p, q]) => from.id === p.id && to.id === q.id) === index);
    const layerSymbol = coordinateSymbols(input.scale)[axes.indexOf(axis)];
    const sharedHeight: SolutionStep = {
      id: 'prism-ratio-layers',
      title: tr('Призмы с общей высотой'),
      lines: [
        equalityChainTex([...pairs.map(([from, to]) => vectorTex(from, to)), vecToTex(a.shift)]),
        layerSymbol + '=' + radToTex(a.base[0].position[axis]) + ',\\qquad ' + layerSymbol + '=' + radToTex(a.top[0].position[axis]),
      ],
      note: tr(
        'Один параллельный перенос переводит каждое основание в противоположное, поэтому оба тела — призмы. Их основания лежат в одних и тех же двух плоскостях, значит высота h общая.',
      ),
      cues: [
        ...[a, b].flatMap((prism, index) =>
          [prism.base, prism.top].map((ring): Cue => ({
            kind: 'polygon',
            points: ring.map((point) => point.position),
            color: index ? 'b' : 'a',
            label: ring.map((point) => displayName(point.name)).join(''),
          })),
        ),
        ...pairs.map(([from, to]): Cue => ({ kind: 'vector', from: from.position, to: to.position, color: 'aux' })),
      ],
    };
    const cues: Cue[] = [
      { kind: 'body', id: first.id, color: 'a' },
      { kind: 'body', id: second.id, color: 'b' },
    ];
    const answer = quotient + '=' + radToTex(ratio);
    return {
      ok: true,
      solution: {
        coordinateOperations: operations.evidence(),
        question: tr('Отношение объёмов'),
        steps: [
          ...coordinateSteps(input, [...pairs.map(([from]) => from), ...pairs.map(([, to]) => to)]),
          sharedHeight,
          ...cards.map(({ step }) => step),
          {
            id: 'volume-ratio',
            title: tr('Отношение объёмов'),
            lines: [
              quotient + '=\\dfrac{' + cards[0].name + '\\cdot h}{' + cards[1].name + '\\cdot h}',
              '\\dfrac{' + cards[0].name + '}{' + cards[1].name + '}=' + factorTex(cards[0].area) + ':' + factorTex(cards[1].area),
              answer,
            ],
            note: tr('Высота входит в оба объёма одним множителем и сокращается. Делим площади оснований в указанном порядке.'),
            cues: [...cues, ...cards.map(({ mark }) => mark)],
          },
        ],
        answerTex: answer,
        cues,
        warnings: [],
      },
    };
  }
  return null;
}
