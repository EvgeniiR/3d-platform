/** The vector equation for equal shares from an apex, with strict separation from its opposite face. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex } from '../math/format';
import { RAD_ONE, radEq, radFromRat, radIsZero, radSign, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { vEq, vIsZero, vScale, vTriple } from '../math/vec3';
import { affineCoefficients, affineDivisionEndpoints, type AffineCoordinates, type AffinePlane } from './affineCoordinates';
import { vectorTex } from './helpers';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

const name = (point: Pt) => displayName(point.name);
const segment = (a: Pt, b: Pt) => `${escapeName(a.name)}${escapeName(b.name)}`;

export function affineMidlineLinePlane(
  input: SolveInput,
  frame: AffineCoordinates,
  carrier: AffinePlane,
  first: Pt,
  second: Pt,
  cues: readonly Cue[],
): { steps: SolutionStep[]; answer: string } | undefined {
  const given = carrier.given;
  if (frame.source !== 'tetrahedron' || given.form !== 'points' || given.through.length !== 3) return;
  const face = new Set(given.through.map(({ id }) => id));
  if (face.size !== 3 || !given.through.every(({ id }) => frame.basis.some((vertex) => vertex.id === id))) return;
  const apex = frame.basis.find(({ id }) => !face.has(id))!;
  const side = (point: Pt) => {
    const def = affineDivisionEndpoints(input, point.id);
    const other = def?.a === apex.id ? def.b : def?.b === apex.id ? def.a : undefined;
    if (!other) return;
    const endpoint = frame.at(other);
    const share = affineCoefficients([frame.vector(apex, endpoint)], frame.vector(apex, point))?.[0];
    if (!share || radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0) return;
    if (face.has(other)) return { endpoint, share };
    const edge = affineDivisionEndpoints(input, other);
    if (!edge || !face.has(edge.a) || !face.has(edge.b)) return;
    return { endpoint, share, edge: [frame.at(edge.a), frame.at(edge.b)] as const };
  };
  const a = side(first),
    b = side(second);
  if (!a || !b || !radEq(a.share, b.share)) return;
  const direction = frame.vector(a.endpoint, b.endpoint);
  if (
    vIsZero(direction) ||
    !vEq(frame.vector(first, second), vScale(direction, a.share)) ||
    ![a.endpoint, b.endpoint].every((point) => affineCoefficients(carrier.directions, frame.vector(carrier.origin, point))) ||
    [apex, first].some((point) => radIsZero(vTriple(...carrier.directions, frame.vector(carrier.origin, point))))
  )
    return;

  const plane = `(${given.name.tex})`;
  const length = radToTex(a.share);
  const u = vectorTex(apex, a.endpoint),
    v = vectorTex(apex, b.endpoint);
  const firstRay = vectorTex(apex, first),
    secondRay = vectorTex(apex, second);
  const witness = vectorTex(a.endpoint, b.endpoint);
  const target = vectorTex(first, second);
  const triangle = `${name(a.endpoint)}${name(apex)}${name(b.endpoint)}`;
  const off = `${escapeName(first.name)}\\notin ${plane}`;
  const support = [a.endpoint, b.endpoint, apex, first, second];
  const witnesses: Cue[] = [
    ...cues,
    { kind: 'segment', from: a.endpoint.position, to: b.endpoint.position, color: 'a', label: `${name(a.endpoint)}${name(b.endpoint)}` },
    ...support.map((point): Cue => ({ kind: 'point', at: point.position, label: name(point), color: 'aux' })),
  ];
  return {
    answer: `${target}=${length}\\,${witness},\\quad ${off}`,
    steps: [
      {
        id: 'affine-shared-division-direction',
        title: tr('Направление прямой {{0}}', [`${name(first)}${name(second)}`]),
        note: radEq(a.share, radFromRat(rat(1, 2)))
          ? tr('Точки {{0}} и {{1}} — середины сторон треугольника {{2}}. Вычитаем векторы с общим началом {{3}}.', [
              name(first),
              name(second),
              triangle,
              name(apex),
            ])
          : tr(
              'Точки {{0}} и {{1}} отсекают на двух сторонах треугольника {{2}} одинаковые доли от вершины {{3}}. Вычитаем векторы с этим общим началом.',
              [name(first), name(second), triangle, name(apex)],
            ),
        lines: [
          `${firstRay}=${length}\\,${u},\\quad ${secondRay}=${length}\\,${v}`,
          `${target}=${secondRay}-${firstRay}=${length}\\left(${v}-${u}\\right)`,
          `${target}=${length}\\,${witness},\\quad ${segment(first, second)}\\parallel ${segment(a.endpoint, b.endpoint)}`,
        ],
        cues: witnesses,
      },
      {
        id: 'affine-midline-plane-parallel',
        title: tr('Прямая параллельна плоскости'),
        note: tr(
          'Вершина {{0}} не лежит в плоскости противоположной грани. Прямая {{1}} пересекает эту плоскость только в {{2}}, поэтому {{3}} лежит вне плоскости. Применяем признак параллельности прямой и плоскости.',
          [name(apex), `${name(apex)}${name(a.endpoint)}`, name(a.endpoint), name(first)],
        ),
        lines: [
          ...[a, b].flatMap(({ endpoint, edge }) =>
            edge ? [`${escapeName(endpoint.name)}\\in ${segment(...edge)}\\subset ${plane}`] : [],
          ),
          `${segment(a.endpoint, b.endpoint)}\\subset ${plane}`,
          `${segment(apex, a.endpoint)}\\cap ${plane}=\\{${escapeName(a.endpoint.name)}\\},\\quad ${off}`,
          `${segment(first, second)}\\parallel ${plane}`,
        ],
        cues: witnesses,
      },
    ],
  };
}
