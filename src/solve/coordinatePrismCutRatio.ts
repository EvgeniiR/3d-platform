/** The two bodies cut from a triangular prism by a plane crossing its three lateral edges. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { RAD_ONE, radAbs, radAdd, radCmp, radDiv, radEq, radFromInt, radIsZero, radMul, radMulRat, radSign, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vEq, vLenSq, vScale, vSub, vTriple, vDot, type V3 } from '../math/vec3';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { traversalForDisplay } from '../model/sceneNames';
import { coordinateSteps } from './constructedPoints';
import { equalityChainTex, factorTex, sumLines, vectorTex } from './helpers';
import type { Cue, Pt, SolveInput, SolveOutcome } from './types';

interface Body {
  readonly id: string;
  readonly faces: readonly (readonly V3[])[];
  readonly vertices: readonly Pt[];
  readonly volumeTex: string;
}

function samePoint(left: Pt, right: Pt): boolean {
  return left.id === right.id && vEq(left.position, right.position);
}

const label = (points: readonly Pt[]) => points.map((point) => displayName(point.name)).join('');
const name = (points: readonly Pt[]) => points.map((point) => escapeName(point.name)).join('');
const tetraVolume = (points: readonly Pt[]) => 'V_{' + name(points) + '}';
const segment = (from: Pt, to: Pt, color: 'a' | 'b' | 'aux'): Cue => ({
  kind: 'segment',
  from: from.position,
  to: to.position,
  color,
  label: label([from, to]),
});
const triangle = (points: readonly Pt[], color: 'a' | 'b' | 'aux'): Cue => ({
  kind: 'polygon',
  points: points.map(({ position }) => position),
  label: label(points),
  color,
  filled: true,
});

export function coordinatePrismCutRatio(input: SolveInput, first: Body, second: Body): SolveOutcome | null {
  if (first.vertices.length !== 6 || second.vertices.length !== 6) return null;
  const shared = first.vertices.filter((point) => second.vertices.some((other) => samePoint(point, other)));
  if (shared.length !== 3) return null;
  const outside = (body: Body) => body.vertices.filter((point) => !shared.some((other) => samePoint(point, other)));
  const base = traversalForDisplay(outside(first), ({ name, id }) => [name, id]);
  const upper = outside(second);
  const [a, b, c] = base;
  const u = vSub(b.position, a.position),
    v = vSub(c.position, a.position);
  const carriesExactly = (body: Body) =>
    body.vertices.every((point) => body.faces.some((face) => face.some((corner) => vEq(point.position, corner)))) &&
    body.faces.every((face) => face.every((corner) => body.vertices.some((point) => vEq(point.position, corner))));
  if (!carriesExactly(first) || !carriesExactly(second)) return null;
  for (const aTop of upper) {
    const shift = vSub(aTop.position, a.position);
    const determinant = vTriple(u, v, shift);
    if (radIsZero(determinant)) continue;
    const upperEnds = base.map((point) => upper.find((top) => vEq(top.position, vAdd(point.position, shift))));
    if (!upperEnds.every((point): point is Pt => point !== undefined)) continue;
    const shiftSquare = vLenSq(shift);
    const cuts = base.map((point) =>
      shared
        .map((end) => ({ point: end, offset: vSub(end.position, point.position) }))
        .find(({ offset }) => {
          const t = radDiv(vDot(offset, shift), shiftSquare);
          return t !== null && radSign(t) > 0 && radCmp(t, RAD_ONE) < 0 && vEq(offset, vScale(shift, t));
        }),
    );
    if (!cuts.every((cut) => cut !== undefined) || new Set(cuts.map(({ point }) => point.id)).size !== 3) continue;
    const cutPoints = cuts.map(({ point }) => point);
    const [m, n, p] = cutPoints;
    const shares = cuts.map(({ offset }) => radDiv(vDot(offset, shift), shiftSquare)!);
    const weight = shares.reduce(radAdd);
    const remaining = radSub(radFromInt(3), weight);
    const ratio = radDiv(weight, remaining);
    const tripleMagnitude = radAbs(determinant);
    const sixth = radMulRat(tripleMagnitude, rat(1n, 6n));
    const firstVolume = measuresOfPolyhedron(first.faces)?.volume;
    const secondVolume = measuresOfPolyhedron(second.faces)?.volume;
    if (
      !ratio ||
      !firstVolume ||
      !secondVolume ||
      !radEq(firstVolume, radMul(weight, sixth)) ||
      !radEq(secondVolume, radMul(remaining, sixth))
    )
      continue;

    const tetrahedra = [
      [a, b, c, p],
      [a, b, p, n],
      [a, m, n, p],
    ];
    const drawCut: Cue[] = [
      triangle(base, 'a'),
      triangle(upperEnds, 'b'),
      triangle(cutPoints, 'aux'),
      ...base.map((point, index) => segment(point, upperEnds[index], 'aux')),
    ];
    const bodies: Cue[] = [
      { kind: 'body', id: first.id, color: 'a' },
      { kind: 'body', id: second.id, color: 'b' },
    ];
    const drawTetrahedra: Cue[] = [
      triangle([b, c, p], 'a'),
      triangle([b, p, n], 'a'),
      triangle([m, n, p], 'b'),
      ...[b, c, p, m, n].map((point) => segment(a, point, 'aux')),
      { kind: 'point', at: a.position, label: displayName(a.name), color: 'a' },
    ];
    const answer = '\\dfrac{' + first.volumeTex + '}{' + second.volumeTex + '}=' + radToTex(ratio);
    const authored = [...base, ...upperEnds].every((point) =>
      input.scene?.points.some(({ id, def }) => id === point.id && def.kind === 'coords'),
    );
    const authoredCut = cutPoints.every((point) =>
      input.scene?.points.some(
        ({ id, def }) => id === point.id && (def.kind === 'ratio' || def.kind === 'midpoint' || def.kind === 'coords'),
      ),
    );
    return {
      ok: true,
      solution: {
        question: tr('Отношение объёмов'),
        steps: [
          ...(authored && authoredCut ? [] : coordinateSteps(input, [...base, ...upperEnds, ...cutPoints])),
          {
            id: 'prism-cut-ratio-edges',
            title: tr('Призма и секущая плоскость'),
            lines: [
              equalityChainTex(['\\vec w', ...base.map((point, index) => vectorTex(point, upperEnds[index])), vecToTex(shift)]),
              ...base.map(
                (point, index) =>
                  vectorTex(point, cutPoints[index]) + '=t_{' + (index + 1) + '}\\vec w=' + factorTex(shares[index]) + '\\vec w',
              ),
            ],
            note: tr(
              'Вычитание координат даёт один вектор переноса для всех трёх боковых рёбер. Параллельный перенос совмещает основания призмы. Доли рёбер задают три внутренние точки сечения.',
            ),
            cues: drawCut,
          },
          {
            id: 'prism-cut-ratio-determinants',
            title: tr('Общий определитель для трёх тетраэдров'),
            lines: [
              '\\vec u=' + vectorTex(a, b) + ',\\qquad \\vec v=' + vectorTex(a, c),
              '\\Delta=\\det(\\vec u,\\vec v,\\vec w)',
              vectorTex(a, m) + '=t_1\\vec w',
              vectorTex(a, n) + '=\\vec u+t_2\\vec w',
              vectorTex(a, p) + '=\\vec v+t_3\\vec w',
              ...tetrahedra.map((points, index) => tetraVolume(points) + '=t_' + (3 - index) + '\\dfrac{|\\Delta|}{6}'),
            ],
            note: tr(
              'Лучи из {{0}}, направленные внутрь части, выходят через грани {{1}} или {{2}}, которые не содержат {{0}}. Диагональ {{3}} делит боковую грань на два треугольника. Так получаем три тетраэдра без перекрытий. В определителях слагаемые с повторными векторами равны нулю.',
              [label([a]), label([b, c, p, n]), label([m, n, p]), label([b, p])],
            ),
            cues: drawTetrahedra,
          },
          {
            id: 'volume-ratio',
            title: tr('Отношение объёмов'),
            lines: [
              ...sumLines('t', ['t_1', 't_2', 't_3'], radToTex(weight)),
              first.volumeTex + '=t\\cdot\\dfrac{|\\Delta|}{6}',
              second.volumeTex + '=(3-t)\\cdot\\dfrac{|\\Delta|}{6}',
              '\\dfrac{' + first.volumeTex + '}{' + second.volumeTex + '}=\\dfrac{t}{3-t}',
              answer,
            ],
            note: tr(
              'Объём всей призмы равен половине модуля определителя. Вычитаем найденный объём из целого. Общий множитель сокращается в отношении.',
            ),
            cues: bodies,
          },
        ],
        answerTex: answer,
        cues: bodies,
        warnings: [],
      },
    };
  }
  return null;
}
