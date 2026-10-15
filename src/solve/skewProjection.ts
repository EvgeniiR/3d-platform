import { tr } from '../i18n/messages';
/**
 * The distance between skew lines the way a teacher does it with a cube, a box or a prism:
 * project both lines onto a plane perpendicular to one of them.
 *
 * The first line `PQ` runs parallel to a face (both its ends are in the plane of one face, across
 * a family of lateral edges). A plane `Π` perpendicular to it is drawn through the lateral edge
 * `Bw` that carries one end `X` of the second line: the perpendicular `BH` from `B` to `PQ` in
 * the face and the edge give two intersecting lines of `Π` that are perpendicular to `PQ`.
 * Projecting along `PQ`, the first line becomes the point `H`, the second line (`XY`, its end `Y`
 * lying in the face) becomes the line `XT` with `T` on `BH` and `YT ∥ PQ`. The perpendicular `HK`
 * from `H` to `XT` is the distance: it is perpendicular to `PQ` (it lies in `Π`) and to `XT`,
 * hence to the plane `XYT` that contains the second line and is parallel to the first. Two right
 * triangles, `XBT` and `HKT`, give its length. When `B` lies on `PQ` the plane is the one of the
 * figure through `B`, `w` and a vertex `T` of the face, and `H` is `B` itself.
 *
 * Two more shapes are short enough to be worth their own argument:
 * - the first line is the line of a lateral edge: it meets the face in a point, every other point
 *   is carried to the face along the family, and the distance is a plane problem in the face;
 * - the second line is horizontal in the face opposite to the first line's: the two lines lie in
 *   parallel planes and the distance is a lateral edge.
 * A pair that fits none of them returns `null`, and `skewLinesSchool.ts` keeps the general argument for it.
 * The exact distance is certified by vectors before an argument is returned; coordinates decide
 * nothing that is printed (D-091), they only rule out a mistaken construction.
 *
 * Every attempt is built on a fork of the proof (`SchoolProof.fork`), and only the one printed
 * is kept: the arguments tried after it neither read what it wrote nor lose a tie.
 */
import { footOnLine } from '../geometry/section';
import { displayName, lengthAnswer, radToTex, rootValue } from '../math/format';
import { type Rad, radAbs, radAdd, radDiv, radEq, radIsZero, radMul, radSign, radSub } from '../math/rad';
import { v3int, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vSub } from '../math/vec3';
import { ratioSubstitutionTex, substitutedTerm, substitutionLines } from './helpers';
import { SchoolProof } from './schoolProof';
import { claimsStep, perpendicularClaim, perpendicularToPlane, type Line } from './schoolOrthogonality';
import { nativeParallel } from './schoolParallel';
import { planeCue, combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { Candidates, type Argument } from './schoolChoose';
import type { Cue, Pt, SolutionStep } from './types';

type Axis = 'x' | 'y' | 'z';
/** The face a line lies in and the opposite one, across the family of lateral edges along an axis. */
interface Faces {
  own: Pt[];
  opposite: Pt[];
}
/** A lateral edge `b`–`w` (`b` in the first face) and why a point lies on its line. */
interface Vertical {
  b: Pt;
  w: Pt;
  onEdge: SolutionStep[];
}

const name = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const written = (proof: SchoolProof, points: readonly Pt[]): string => name(proof.written(points));
const texWritten = (proof: SchoolProof, points: readonly Pt[]): string => proof.written(points).map(texPoint).join('');
const pointCue = (p: Pt): Cue => ({ kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' });
const unit = (axis: Axis) => v3int(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);

/** The face of the figure at `level` across `axis` and the face opposite to it. */
function facesAt(proof: SchoolProof, axis: Axis, level: Rad): Faces | null {
  const own = proof.vertices.filter((v) => radEq(v.position[axis], level));
  const opposite = proof.vertices.filter((v) => !radEq(v.position[axis], level));
  if (own.length < 3 || opposite.length !== own.length) return null;
  if (!opposite.every((v) => radEq(v.position[axis], opposite[0].position[axis]))) return null;
  return { own, opposite };
}
/** The vertex of the other face that stands over `vertex` along `axis`. */
const partner = (vertex: Pt, others: readonly Pt[], axis: Axis): Pt | undefined =>
  others.find((w) => (['x', 'y', 'z'] as const).every((k) => k === axis || radEq(w.position[k], vertex.position[k])));
/** Why `point` lies in the plane of `face` (three of its vertices), as steps; `null` when it does not. */
const inFace = (proof: SchoolProof, point: Pt, face: readonly Pt[]): SolutionStep[] | null =>
  proof.planeMembership(point, face.slice(0, 3));
/** The lateral edge whose line carries `point`, with the steps that put the point on it. */
function onVertical(proof: SchoolProof, axis: Axis, figure: Faces, point: Pt): Vertical | null {
  for (const b of figure.own) {
    const w = partner(b, figure.opposite, axis);
    if (!w || !vIsZero(vCross(vSub(point.position, b.position), vSub(w.position, b.position)))) continue;
    const onEdge = point.id === w.id || point.id === b.id ? [] : proof.lineMembership(point, b, w);
    if (onEdge) return { b, w, onEdge };
  }
  return null;
}

/**
 * The distance between two lines of the figure through the plane perpendicular to one of them.
 * Both lines are tried as the first one, along each axis a family of lateral edges can run on.
 */
export function distanceByPerpendicularPlane(proof: SchoolProof, first: Line, second: Line): Argument | null {
  if (!['cube', 'box', 'prism'].includes(proof.templateId)) return null;
  const exact = exactDistanceSq(first, second);
  if (!exact) return null;
  const axes: Axis[] = proof.templateId === 'prism' ? ['z'] : ['x', 'y', 'z'];
  const options = new Candidates<Argument>(proof);
  for (const [carrier, other] of [
    [first, second],
    [second, first],
  ] as [Line, Line][])
    for (const axis of axes) {
      options.attempt((proof) => projectOnto(proof, axis, carrier, other, exact));
      options.attempt((proof) => projectAlong(proof, axis, carrier, other, exact));
    }
  return options.best();
}

/** The exact squared distance between two lines by vectors: a certificate, not an argument. */
function exactDistanceSq([a, b]: Line, [c, d]: Line): Rad | null {
  const normal = vCross(vSub(b.position, a.position), vSub(d.position, c.position));
  if (vIsZero(normal)) return null;
  const along = vDot(normal, vSub(c.position, a.position));
  if (radIsZero(along)) return null;
  return radDiv(radMul(along, along), vLenSq(normal));
}

function projectOnto(proof: SchoolProof, axis: Axis, [p, q]: Line, [u, v]: Line, exact: Rad): Argument | null {
  if (!radEq(p.position[axis], q.position[axis])) return null;
  const level = p.position[axis];
  const figure = facesAt(proof, axis, level);
  if (!figure) return null;
  const onFirst = [inFace(proof, p, figure.own), inFace(proof, q, figure.own)];
  if (onFirst.some((found) => found === null)) return null;
  const memberships = combineSteps(...(onFirst as SolutionStep[][]));
  const levelU = radEq(u.position[axis], level),
    levelV = radEq(v.position[axis], level);
  if (levelU && levelV) return null;
  if (!levelU && !levelV) return betweenParallelPlanes(proof, axis, [p, q], [u, v], figure, memberships, exact);
  const [y, x] = levelU ? [u, v] : [v, u];
  return throughVerticalPlane(proof, axis, [p, q], x, y, [u, v], figure, memberships, exact);
}

/** Both ends of the second line in the plane of the opposite face: the distance between the two planes, a lateral edge. */
function betweenParallelPlanes(
  proof: SchoolProof,
  axis: Axis,
  [p, q]: Line,
  [u, v]: Line,
  figure: Faces,
  memberships: SolutionStep[],
  exact: Rad,
): Argument | null {
  if (!radEq(u.position[axis], v.position[axis])) return null;
  const onSecond = [inFace(proof, u, figure.opposite), inFace(proof, v, figure.opposite)];
  if (onSecond.some((found) => found === null)) return null;
  const foot = figure.own[0],
    top = partner(foot, figure.opposite, axis);
  if (!top) return null;
  const edge = proof.length(foot, top);
  if (!radEq(edge.sq, exact)) return null;
  const length = rootValue(edge.sq);
  const lower = figure.own.slice(0, 3),
    upper = figure.opposite.slice(0, 3);
  const step = proof.step(
    tr('Прямые в параллельных плоскостях'),
    [
      `${texSegment(p, q)}\\subset (${texWritten(proof, lower)}),\\qquad ${texSegment(u, v)}\\subset (${texWritten(proof, upper)})`,
      `(${texWritten(proof, lower)})\\parallel (${texWritten(proof, upper)}),\\qquad d=${texSegment(foot, top)}=${length.tex}`,
    ],
    tr(
      '{{0}} лежит в плоскости {{1}}, а {{2}} — в параллельной ей плоскости {{3}}: {{4}}. Общий перпендикуляр этих прямых перпендикулярен обеим плоскостям, а ребро {{5}} перпендикулярно им и соединяет их. Расстояние между прямыми равно длине {{5}}.',
      [
        name([p, q]),
        written(proof, lower),
        name([u, v]),
        written(proof, upper),
        proof.templateId === 'prism' ? tr('основания призмы параллельны') : tr('противоположные грани параллельны'),
        name([foot, top]),
      ],
    ),
    [
      planeCue(proof, lower, 'a'),
      planeCue(proof, upper, 'b'),
      segmentCue(p, q, 'a'),
      segmentCue(u, v, 'b'),
      segmentCue(foot, top, 'result'),
    ],
  );
  return {
    steps: combineSteps(memberships, ...(onSecond as SolutionStep[][]), edge.steps, [step]),
    answer: `d = ${lengthAnswer(length)}`,
    cues: step.cues,
  };
}

/**
 * `x` is the end of the second line off the plane of the first, `y` the end in it. The vertical
 * through `x` is the lateral edge `bw` of the figure; `h` is the foot of the perpendicular from
 * `b` to the first line, `t` the projection of `y` onto the line `bh` along the first line.
 */
function throughVerticalPlane(
  proof: SchoolProof,
  axis: Axis,
  [p, q]: Line,
  x: Pt,
  y: Pt,
  second: Line,
  figure: Faces,
  memberships: SolutionStep[],
  exact: Rad,
): Argument | null {
  const onY = inFace(proof, y, figure.own);
  const vertical = onVertical(proof, axis, figure, x);
  if (!onY || !vertical) return null;
  const { b, w } = vertical;
  const foot = footOnLine(y.position, p.position, q.position);
  if (!foot || vEq(foot, y.position)) return null;
  const atVertex = vIsZero(vCross(vSub(b.position, p.position), vSub(q.position, p.position)));

  let h: Pt,
    t: Pt,
    before: SolutionStep[],
    plane: Pt[],
    projectionLines: string[],
    projectionNote: string,
    htSq: Rad,
    btSq: Rad,
    defined: Pt | undefined;
  const lift = proof.length(x, b);
  const pq = name([p, q]),
    xy = name(second),
    faceName = written(proof, figure.own.slice(0, 3));
  if (atVertex) {
    // The first line becomes the point `b`. The plane is the one of the figure through the edge `bw`
    // and a vertex `t` of the face when `y` has a vertex over its projection; otherwise `t` is built.
    h = b;
    const position = vAdd(b.position, vSub(y.position, foot));
    const found = vEq(position, y.position) ? y : proof.vertices.find((vertex) => vEq(vertex.position, position));
    const parallel = found && (found.id === y.id ? [] : nativeParallel(proof, found, y, p, q));
    const perpendicular = found && parallel ? perpendicularToPlane(proof, [p, q], [b, w, found]) : null;
    if (found && parallel && perpendicular) {
      t = found;
      plane = [b, w, t];
      const length = proof.length(b, t);
      btSq = length.sq;
      before = combineSteps(memberships, onY, vertical.onEdge, perpendicular, parallel, lift.steps, length.steps);
    } else {
      const ny = proof.footLine(y, p, q);
      const claim = perpendicularClaim(proof, [b, w], [p, q]);
      if (radIsZero(ny.height.sq) || !claim) return null;
      t = proof.addPoint(position, 'T');
      plane = [b, w, t];
      btSq = ny.height.sq;
      const side = rootValue(btSq);
      const rectangle = proof.step(
        tr('Точка {{0}} в плоскости {{1}}', [displayName(t.name), faceName]),
        [
          `${texSegment(b, t)}\\perp ${texSegment(p, q)},\\qquad ${texSegment(y, t)}\\parallel ${texSegment(p, q)}`,
          `${texSegment(b, t)}=${texSegment(y, ny.foot)}=${side.tex}`,
        ],
        tr(
          'В плоскости {{5}} проводим {{0}} ⊥ {{1}} и {{2}} ∥ {{1}}. Четырёхугольник {{3}} — прямоугольник: {{4}} ⊥ {{1}}, {{0}} ⊥ {{1}}, {{2}} ∥ {{1}}. Поэтому {{0}} = {{4}}.',
          [name([b, t]), name([p, q]), name([y, t]), name([y, ny.foot, b, t]), name([y, ny.foot]), faceName],
        ),
        [
          planeCue(proof, figure.own.slice(0, 3), 'aux'),
          segmentCue(p, q, 'a'),
          segmentCue(b, t, 'b'),
          segmentCue(y, t, 'b'),
          segmentCue(y, ny.foot, 'b'),
          pointCue(t),
        ],
        { defines: t },
      );
      const planeSteps = claimsStep(proof, tr('Плоскость, перпендикулярная прямой {{0}}', [pq]), [claim], {
        lines: [`${texSegment(p, q)}\\perp (${texWritten(proof, plane)})`],
        note: tr(
          'Прямая {{0}} перпендикулярна двум пересекающимся прямым {{1}} и {{2}} плоскости {{3}}, поэтому перпендикулярна этой плоскости.',
          [pq, name([b, t]), name([b, w]), written(proof, plane)],
        ),
        cues: [planeCue(proof, plane), segmentCue(p, q, 'a'), segmentCue(b, t, 'b'), segmentCue(b, w, 'b')],
      });
      before = combineSteps(memberships, onY, vertical.onEdge, ny.positionSteps ?? [], ny.steps, [rectangle], planeSteps, lift.steps);
    }
    htSq = btSq;
    projectionLines =
      t.id === y.id
        ? [`${texSegment(x, y)}\\subset (${texWritten(proof, plane)})`]
        : [
            ...(x.id === w.id ? [] : [`${texPoint(x)}\\in ${texSegment(b, w)}\\subset (${texWritten(proof, plane)})`]),
            `${texSegment(y, t)}\\parallel ${texSegment(p, q)}`,
          ];
    projectionNote =
      t.id === y.id
        ? tr(
            'Проектируем вдоль {{0}}: она перпендикулярна плоскости {{1}}, и {{0}} переходит в точку {{2}}. {{3}} и {{4}} лежат в этой плоскости и остаются на месте, поэтому {{5}} проектируется в себя.',
            [pq, written(proof, plane), displayName(b.name), displayName(x.name), displayName(y.name), xy],
          )
        : tr(
            'Проектируем вдоль {{0}}: она перпендикулярна плоскости {{1}}, и {{0}} переходит в точку {{2}}. {{3}} лежит в этой плоскости и остаётся на месте; {{4}} переходит в {{5}}, так как {{6}} ∥ {{0}} и {{5}} лежит в плоскости. Поэтому {{7}} проектируется в {{8}}.',
            [
              pq,
              written(proof, plane),
              displayName(b.name),
              displayName(x.name),
              displayName(y.name),
              displayName(t.name),
              name([y, t]),
              xy,
              name([x, t]),
            ],
          );
    defined = undefined;
  } else {
    const bh = proof.footLine(b, p, q);
    const ny = proof.footLine(y, p, q);
    if (radIsZero(bh.height.sq) || radIsZero(ny.height.sq)) return null;
    h = bh.foot;
    // The projection of y along the first line onto the line bh: y itself when y stands over h.
    const onPerpendicular = vEq(ny.foot.position, h.position);
    const position = onPerpendicular ? y.position : vAdd(h.position, vSub(y.position, ny.foot.position));
    const bt = vSub(position, b.position);
    if (vIsZero(bt)) return null;
    const heightB = rootValue(bh.height.sq),
      heightY = rootValue(ny.height.sq);
    if (!heightB.exact || !heightY.exact) return null;
    const normal = vCross(unit(axis), vSub(q.position, p.position));
    const sideB = radSign(vDot(vSub(b.position, p.position), normal)),
      sideY = radSign(vDot(vSub(y.position, p.position), normal));
    if (sideB === 0 || sideY === 0) return null;
    const opposite = sideB !== sideY,
      longer = radSign(radSub(heightB.exact, heightY.exact)) > 0;
    const sum = opposite ? radAdd(heightB.exact, heightY.exact) : radAbs(radSub(heightB.exact, heightY.exact));
    btSq = vLenSq(bt);
    if (!radEq(radMul(sum, sum), btSq)) return null;
    htSq = ny.height.sq;
    t = onPerpendicular ? y : proof.addPoint(position, 'T');
    plane = [b, w, h];
    const claim = perpendicularClaim(proof, [b, w], [p, q]);
    if (!claim) return null;
    const perpendicular = claimsStep(proof, tr('Плоскость, перпендикулярная прямой {{0}}', [pq]), [claim], {
      opening: [`${texSegment(b, h)}\\perp ${texSegment(p, q)}`],
      lead: tr('{{0}} — высота треугольника {{1}}.', [name([b, h]), name(proof.written([p, b, q]))]),
      lines: [`${texSegment(p, q)}\\perp (${texWritten(proof, plane)})`],
      note: tr(
        'Прямая {{0}} перпендикулярна двум пересекающимся прямым {{1}} и {{2}} плоскости {{3}}, поэтому перпендикулярна этой плоскости.',
        [pq, name([b, h]), name([b, w]), written(proof, plane)],
      ),
      cues: [planeCue(proof, plane), segmentCue(p, q, 'a'), segmentCue(b, h, 'b'), segmentCue(b, w, 'b')],
    });
    before = combineSteps(
      memberships,
      onY,
      vertical.onEdge,
      bh.positionSteps ?? [],
      bh.steps,
      perpendicular,
      ny.positionSteps ?? [],
      ny.steps,
      lift.steps,
    );
    const sides = opposite
      ? tr('{{0}} и {{1}} лежат по разные стороны от {{2}}, поэтому {{3}} лежит между {{1}} и {{4}}: {{5}} = {{6}} + {{7}}.', [
          displayName(y.name),
          displayName(b.name),
          pq,
          displayName(h.name),
          displayName(t.name),
          name([b, t]),
          name([b, h]),
          name([h, t]),
        ])
      : longer
        ? tr('{{0}} и {{1}} лежат по одну сторону от {{2}}, поэтому {{3}} лежит между {{1}} и {{4}}: {{5}} = {{6}} − {{7}}.', [
            displayName(y.name),
            displayName(b.name),
            pq,
            displayName(t.name),
            displayName(h.name),
            name([b, t]),
            name([b, h]),
            name([h, t]),
          ])
        : tr('{{0}} и {{1}} лежат по одну сторону от {{2}}, поэтому {{1}} лежит между {{3}} и {{4}}: {{5}} = {{6}} − {{7}}.', [
            displayName(y.name),
            displayName(b.name),
            pq,
            displayName(t.name),
            displayName(h.name),
            name([b, t]),
            name([h, t]),
            name([b, h]),
          ]);
    const operation = opposite ? '+' : '-';
    const [one, two] = opposite || longer ? [texSegment(b, h), texSegment(h, t)] : [texSegment(h, t), texSegment(b, h)];
    const [valueOne, valueTwo] = opposite || longer ? [heightB.tex, heightY.tex] : [heightY.tex, heightB.tex];
    projectionLines = [
      ...(x.id === w.id ? [] : [`${texPoint(x)}\\in ${texSegment(b, w)}\\subset (${texWritten(proof, plane)})`]),
      ...(onPerpendicular
        ? [`${texPoint(y)}\\in ${texSegment(b, h)}`]
        : [
            `${texSegment(y, t)}\\parallel ${texSegment(p, q)},\\qquad ${texPoint(t)}\\in ${texSegment(b, h)}`,
            `${texSegment(h, t)}=${texSegment(y, ny.foot)}=${heightY.tex}`,
          ]),
      `${texSegment(b, t)}=${one}${operation}${two}=${valueOne}${operation}${valueTwo}=${rootValue(btSq).tex}`,
    ];
    projectionNote = onPerpendicular
      ? tr(
          'Проектируем вдоль {{0}}: она перпендикулярна плоскости {{1}}, и {{0}} переходит в точку {{2}}. {{3}} лежит в этой плоскости. {{4}} лежит на {{5}}: {{4}}{{2}} и {{5}} перпендикулярны {{0}} в плоскости {{8}}. Поэтому {{6}} проектируется в себя. {{7}}',
          [pq, written(proof, plane), displayName(h.name), displayName(x.name), displayName(y.name), name([b, h]), xy, sides, faceName],
        )
      : tr(
          'Проектируем вдоль {{0}}: она перпендикулярна плоскости {{1}}, и {{0}} переходит в точку {{2}}. {{3}} лежит в этой плоскости и остаётся на месте, {{4}} переходит в {{5}}, а {{6}} — в {{7}}. {{8}} — прямоугольник, поэтому {{9}} = {{10}}. {{11}}',
          [
            pq,
            written(proof, plane),
            displayName(h.name),
            displayName(x.name),
            displayName(y.name),
            displayName(t.name),
            xy,
            name([x, t]),
            name([y, ny.foot, h, t]),
            name([h, t]),
            name([y, ny.foot]),
            sides,
          ],
        );
    defined = onPerpendicular ? undefined : t;
  }

  const hypotenuseSq = radAdd(lift.sq, btSq);
  const distanceSq = radDiv(radMul(lift.sq, htSq), hypotenuseSq);
  if (!distanceSq || !radEq(distanceSq, exact)) return null;
  const kPosition = footOnLine(h.position, x.position, t.position);
  if (!kPosition) return null;
  const k = proof.addPoint(kPosition, 'K');
  const planeName = written(proof, plane);
  const ht = rootValue(htSq);

  const projection = proof.step(
    tr('Проекция прямой {{0}} на плоскость {{1}}', [xy, planeName]),
    projectionLines,
    projectionNote,
    [
      planeCue(proof, plane),
      segmentCue(p, q, 'a'),
      segmentCue(...second, 'b'),
      segmentCue(x, t),
      ...(defined ? [segmentCue(y, t), pointCue(t)] : []),
    ],
    defined ? { defines: defined } : {},
  );

  const lengthTex = rootValue(lift.sq),
    hypotenuse = rootValue(hypotenuseSq),
    distance = rootValue(distanceSq);
  const direct = t.id === y.id,
    centre = h.id === b.id;
  const note = centre
    ? direct
      ? tr(
          '{{0}} — перпендикуляр к {{1}} в плоскости {{2}}, поэтому {{0}} ⊥ {{3}}: это общий перпендикуляр прямых. В прямоугольном треугольнике {{4}} отрезок {{0}} — высота к гипотенузе: {{0}}·{{1}} = {{5}}·{{6}}.',
          [name([h, k]), xy, planeName, pq, name([x, b, t]), name([x, b]), name([b, t])],
        )
      : tr(
          '{{0}} — перпендикуляр к {{1}} в плоскости {{2}}, поэтому {{0}} ⊥ {{3}} и {{0}} ⊥ {{4}} ({{4}} ∥ {{3}}). Значит, {{0}} ⊥ плоскости {{5}}, которая содержит {{6}} и параллельна {{3}}: {{0}} — расстояние между прямыми. В прямоугольном треугольнике {{7}} отрезок {{0}} — высота к гипотенузе: {{0}}·{{1}} = {{8}}·{{9}}.',
          [
            name([h, k]),
            name([x, t]),
            planeName,
            pq,
            name([y, t]),
            written(proof, [x, y, t]),
            xy,
            name([x, b, t]),
            name([x, b]),
            name([b, t]),
          ],
        )
    : direct
      ? tr(
          '{{0}} — перпендикуляр к {{1}} в плоскости {{2}}, поэтому {{0}} ⊥ {{3}}: это общий перпендикуляр прямых. Треугольник {{4}} прямоугольный, {{5}} ⊥ плоскости {{8}}. Треугольники {{6}} и {{4}} подобны по общему углу {{7}}.',
          [name([h, k]), xy, planeName, pq, name([x, b, t]), name([x, b]), name([h, k, t]), displayName(t.name), faceName],
        )
      : tr(
          '{{0}} — перпендикуляр к {{1}} в плоскости {{2}}, поэтому {{0}} ⊥ {{3}} и {{0}} ⊥ {{4}} ({{4}} ∥ {{3}}). Значит, {{0}} ⊥ плоскости {{5}}, которая содержит {{6}} и параллельна {{3}}: {{0}} — расстояние между прямыми. Треугольник {{7}} прямоугольный, {{8}} ⊥ плоскости {{11}}. Треугольники {{9}} и {{7}} подобны по общему углу {{10}}.',
          [
            name([h, k]),
            name([x, t]),
            planeName,
            pq,
            name([y, t]),
            written(proof, [x, y, t]),
            xy,
            name([x, b, t]),
            name([x, b]),
            name([h, k, t]),
            displayName(t.name),
            faceName,
          ],
        );
  const closing = proof.step(
    tr('Расстояние между прямыми {{0}} и {{1}}', [pq, xy]),
    [
      `${texSegment(x, t)}^2=${texSegment(x, b)}^2+${texSegment(b, t)}^2`,
      ...substitutionLines(`${texSegment(x, t)}^2`, [substitutedTerm(lift.sq), substitutedTerm(btSq)], radToTex(hypotenuseSq)),
      `d=${texSegment(h, k)}=\\dfrac{${texSegment(x, b)}\\cdot ${texSegment(h, t)}}{${texSegment(x, t)}}=${ratioSubstitutionTex([lengthTex, ht], hypotenuse)}=${distance.tex}`,
    ],
    note,
    [planeCue(proof, plane), segmentCue(x, t), segmentCue(h, k, 'result'), pointCue(k), segmentCue(p, q, 'a')],
    { defines: k },
  );
  return { steps: combineSteps(before, [projection, closing]), answer: `d = ${lengthAnswer(distance)}`, cues: closing.cues };
}

/**
 * The first line is the line of a lateral edge `aw`: it meets the face in the point `a`. Every
 * point of the second line's ends is carried to the face along the family (the foot of the
 * vertical through it), the second line becomes the line of the face through the two feet, and
 * the distance is that from `a` to this line, a plane problem in the face.
 */
function projectAlong(proof: SchoolProof, axis: Axis, [p, q]: Line, [u, v]: Line, exact: Rad): Argument | null {
  const along = vSub(q.position, p.position);
  if (!(['x', 'y', 'z'] as const).every((k) => k === axis || radIsZero(along[k]))) return null;
  const levels = proof.vertices
    .filter((vertex, index) => proof.vertices.findIndex((other) => radEq(other.position[axis], vertex.position[axis])) === index)
    .map((vertex) => vertex.position[axis]);
  const options = new Candidates<Argument>(proof);
  for (const level of levels) {
    options.attempt((proof) => {
      const figure = facesAt(proof, axis, level);
      if (!figure) return null;
      const edge = onVertical(proof, axis, figure, p);
      const sameEdge = edge && (q.id === edge.w.id || q.id === edge.b.id ? [] : proof.lineMembership(q, edge.b, edge.w));
      if (!edge || !sameEdge) return null;
      const { b: a, w } = edge;
      const base = figure.own.slice(0, 3);
      const feet: { point: Pt; steps: SolutionStep[]; lifted: boolean }[] = [];
      for (const end of [u, v]) {
        const inside = inFace(proof, end, figure.own);
        if (inside) {
          feet.push({ point: end, steps: inside, lifted: false });
          continue;
        }
        const stands = onVertical(proof, axis, figure, end);
        if (!stands) break;
        feet.push({ point: stands.b, steps: stands.onEdge, lifted: true });
      }
      if (feet.length !== 2 || vEq(feet[0].point.position, feet[1].point.position)) return null;
      const [first, second] = [feet[0].point, feet[1].point];
      const perpendicular = perpendicularToPlane(proof, [a, w], base);
      if (!perpendicular) return null;
      const height = proof.footLine(a, first, second);
      if (radIsZero(height.height.sq) || !radEq(height.height.sq, exact)) return null;
      const distance = rootValue(height.height.sq);
      const flat = !feet[0].lifted && !feet[1].lifted;
      const planeName = written(proof, base);
      const pq = name([p, q]),
        xy = name([u, v]),
        line = name([first, second]),
        k = height.foot;
      const lifted = [0, 1].filter((index) => feet[index].lifted).map((index) => [index === 0 ? u : v, feet[index].point] as const);
      const step = proof.step(
        tr('Расстояние от точки {{0}} до прямой {{1}}', [displayName(a.name), flat ? xy : line]),
        [
          ...lifted.map(([end, carried]) => `${texSegment(end, carried)}\\parallel ${texSegment(a, w)}`),
          `${texSegment(a, k)}\\perp ${texSegment(first, second)},\\qquad d=${texSegment(a, k)}=${distance.tex}`,
        ],
        flat
          ? tr(
              '{{0}} перпендикулярна плоскости {{1}}, в которой лежит {{2}}. {{3}} — перпендикуляр к {{2}} в этой плоскости, поэтому и {{3}} ⊥ {{0}}: {{3}} — общий перпендикуляр прямых, и расстояние между ними равно {{3}}.',
              [pq, planeName, xy, name([a, k])],
            )
          : tr(
              'Проектируем на плоскость {{0}} вдоль {{1}}: {{1}} перпендикулярна ей и переходит в точку {{2}}, а {{3}} — в прямую {{4}}. Плоскость через {{3}} и {{4}} перпендикулярна плоскости {{0}} и параллельна {{1}}. {{5}} ⊥ {{4}} в плоскости {{0}}, поэтому {{5}} ⊥ {{1}} и {{5}} перпендикулярна этой плоскости: {{5}} — расстояние между прямыми.',
              [planeName, pq, displayName(a.name), xy, line, name([a, k])],
            ),
        [planeCue(proof, base), segmentCue(a, w, 'a'), segmentCue(u, v, 'b'), segmentCue(a, k, 'result'), segmentCue(first, second, 'b')],
      );
      return {
        steps: combineSteps(
          edge.onEdge,
          sameEdge,
          perpendicular,
          ...feet.map((foot) => foot.steps),
          height.positionSteps ?? [],
          height.steps,
          [step],
        ),
        answer: `d = ${lengthAnswer(distance)}`,
        cues: step.cues,
      };
    });
  }
  return options.best();
}
