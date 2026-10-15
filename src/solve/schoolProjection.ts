import { tr } from '../i18n/messages';
import { footOnLine, footOnPlane, type Plane } from '../geometry/section';
import { displayName, radToTex, rootValue, valueInContextTex } from '../math/format';
import {
  type Rad,
  radAbs,
  radAdd,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSub,
  radSquare as square,
} from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vMid, vScale, vSub } from '../math/vec3';
import { productSubstitutionTex, signedSumTex, substitutedTerm, substitutionLines } from './helpers';
import { SchoolProof } from './schoolProof';
import { type LengthFact } from './schoolProofState';
import { SchoolProofError } from './schoolProofError';
import { type Cue, type Pt, type SolutionStep } from './types';
import {
  planeOf,
  planeCue,
  texPlane,
  polygonPlain,
  polygonCue,
  texPointName,
  combineSteps,
  segmentCue,
  segmentTitle,
  texPoint,
  texSegment,
} from './schoolText';
import { parallelFacePairs } from './schoolParallel';
import { tryOnFork } from './schoolChoose';

/** The foot of a perpendicular from a point to a plane of the figure, by the shortest of the school arguments that apply. */

const ZERO = radFromInt(0);
const QUARTER = rat(1n, 4n);
const QUARTER_RAD = radMulRat(radFromInt(1), QUARTER);
export interface Projection {
  point: Pt;
  height: LengthFact;
  steps: SolutionStep[];
}

export function certifyPerpendicular(point: Pt, foot: Pt, plane: Plane): void {
  const exact = footOnPlane(point.position, plane);
  if (!exact || !vEq(exact, foot.position)) throw new SchoolProofError(tr('Построенный перпендикуляр не подтвердился в точной модели.'));
}

/**
 * Why the edge `point→foot` of a cube or a box is perpendicular to the plane of the face the
 * foot lies in: it is perpendicular to the two edges of that face that meet at the foot.
 * «Ребро, не лежащее в грани» would be wrong as a rule — the edge is parallel to four faces.
 */
function boxEdgeNote(proof: SchoolProof, point: Pt, foot: Pt, planePoints: Pt[]): { note: string; cues: Cue[] } {
  const along = vSub(foot.position, point.position);
  const axis = (['x', 'y', 'z'] as const).find((key) => !radIsZero(along[key]));
  const corner = axis ? proof.facts.faceCorner(foot, axis) : null;
  if (!corner)
    return {
      note: tr('Ребро {{0}} прямоугольного параллелепипеда перпендикулярно плоскости грани {{1}}.', [
        segmentTitle(point, foot),
        polygonPlain(proof, planePoints),
      ]),
      cues: [],
    };
  const [first, second] = corner.neighbours;
  return {
    note: tr(
      'Ребро {{0}} прямоугольного параллелепипеда перпендикулярно рёбрам {{1}} и {{2}} грани {{3}}, которые пересекаются в точке {{4}}, поэтому перпендикулярно плоскости этой грани.',
      [
        segmentTitle(point, foot),
        segmentTitle(foot, first),
        segmentTitle(foot, second),
        polygonPlain(proof, corner.ring),
        displayName(foot.name),
      ],
    ),
    // What the sentence names, the drawing shows: the face and its two edges at the foot.
    cues: [polygonCue(corner.ring, 'aux'), segmentCue(foot, first), segmentCue(foot, second)],
  };
}
export function verticalHeight(proof: SchoolProof, point: Pt): { foot: Pt; base: Pt[]; height: LengthFact; steps: SolutionStep[] } | null {
  const vertical = proof.verticalFoot(point);
  if (!vertical) return null;
  const { foot, base } = vertical;
  const height = proof.length(point, foot);
  const names = [segmentTitle(point, foot), polygonPlain(proof, base), displayName(foot.name), displayName(point.name)];
  // A cube and a box are right prisms, and the vertical through a vertex is their lateral edge.
  const note =
    proof.templateId === 'pyramid'
      ? tr(
          'Высота {{0}} правильной пирамиды перпендикулярна плоскости основания {{1}}; её основание {{2}} — ортогональная проекция вершины {{3}}.',
          names,
        )
      : tr(
          'Боковое ребро {{0}} прямой призмы перпендикулярно плоскости основания {{1}}; его конец {{2}} — ортогональная проекция точки {{3}}.',
          names,
        );
  const step = proof.step(tr('Перпендикуляр к основанию'), [`${texSegment(point, foot)}\\perp (${texPlane(proof, base)})`], note, [
    planeCue(proof, base.slice(0, 3)),
    segmentCue(point, foot),
  ]);
  return { foot, base, height, steps: combineSteps(vertical.steps, height.steps, [step]) };
}
export function basePerpendicular(proof: SchoolProof, origin: Pt, a: Pt, b: Pt): SolutionStep[] | null {
  if (
    vEq(origin.position, a.position) ||
    vEq(origin.position, b.position) ||
    !radIsZero(vDot(vSub(a.position, origin.position), vSub(b.position, origin.position)))
  )
    return null;
  const templateRight = proof.templateRight(origin, a, b);
  if (templateRight) return [templateRight];
  const base = proof.regularBase;
  if (!base || ![origin, a, b].every((p) => base.vertices.some((q) => q.id === p.id))) return null;
  const i = base.vertices.findIndex((p) => p.id === a.id),
    j = base.vertices.findIndex((p) => p.id === b.id);
  if (base.vertices.length % 2 || Math.abs(i - j) !== base.vertices.length / 2) return null;
  return [
    proof.step(
      tr('Вписанный угол опирается на диаметр'),
      [`\\angle ${texPoint(a)}${texPoint(origin)}${texPoint(b)}=90^\\circ`],
      tr('{{0}} — диаметр описанной окружности основания, поэтому вписанный угол {{1}} прямой.', [
        segmentTitle(a, b),
        [a, origin, b].map((p) => displayName(p.name)).join(''),
      ]),
      [segmentCue(a, b), segmentCue(origin, a), segmentCue(origin, b)],
    ),
  ];
}
export function threePerpendicularDistance(proof: SchoolProof, point: Pt, a: Pt, b: Pt): ReturnType<SchoolProof['footLine']> | null {
  const vertical = verticalHeight(proof, point);
  if (!vertical || ![a, b].every((p) => proof.planeMembership(p, vertical.base.slice(0, 3)) !== null)) return null;
  let planar: ReturnType<SchoolProof['footLine']> | null = null;
  for (const [foot, other] of [
    [a, b],
    [b, a],
  ]) {
    const perpendicular = basePerpendicular(proof, foot, vertical.foot, other);
    if (!perpendicular) continue;
    const height = proof.length(vertical.foot, foot);
    planar = { foot, height, steps: combineSteps(height.steps, perpendicular) };
    break;
  }
  if (!planar) planar = proof.footLine(vertical.foot, a, b);
  const sq = radAdd(vertical.height.sq, planar.height.sq);
  const step = proof.step(
    radIsZero(planar.height.sq) ? tr('Перпендикуляр к прямой основания') : tr('Теорема о трёх перпендикулярах'),
    [
      `${texSegment(point, planar.foot)}\\perp ${texSegment(a, b)}`,
      `${texSegment(point, planar.foot)}^2=${texSegment(point, vertical.foot)}^2+${texSegment(vertical.foot, planar.foot)}^2=${signedSumTex([substitutedTerm(vertical.height.sq), substitutedTerm(planar.height.sq)])}=${radToTex(sq)}`,
      `${texSegment(point, planar.foot)}=${rootValue(sq).tex}`,
    ],
    radIsZero(planar.height.sq)
      ? tr('Основание высоты лежит на заданной прямой. Высота перпендикулярна всей плоскости основания, значит, и этой прямой.')
      : tr(
          'Прямая основания перпендикулярна проекции наклонной, поэтому по теореме о трёх перпендикулярах она перпендикулярна и наклонной. Высота фигуры и проекция наклонной — катеты прямоугольного треугольника; применяем теорему Пифагора.',
        ),
    [
      segmentCue(a, b, 'b'),
      segmentCue(point, vertical.foot),
      segmentCue(vertical.foot, planar.foot),
      segmentCue(point, planar.foot, 'result'),
    ],
  );
  const steps = combineSteps(vertical.steps, planar.steps, [step]);
  return { foot: planar.foot, height: proof.deriveLength(point, planar.foot, sq, steps), steps };
}

function orthogonalSectionProjection(proof: SchoolProof, point: Pt, planePoints: Pt[]): Projection | null {
  const priority = (i: number) => {
    const a = planePoints[i],
      b = planePoints[(i + 1) % 3],
      c = planePoints[(i + 2) % 3],
      foot = footOnLine(c.position, a.position, b.position);
    return !foot ? 3 : vEq(foot, a.position) || vEq(foot, b.position) ? 0 : vEq(foot, vMid(a.position, b.position)) ? 1 : 2;
  };
  for (const i of [0, 1, 2].sort((a, b) => priority(a) - priority(b))) {
    const a = planePoints[i],
      b = planePoints[(i + 1) % 3],
      c = planePoints[(i + 2) % 3];
    const e = footOnLine(c.position, a.position, b.position),
      f = footOnLine(point.position, a.position, b.position);
    if (!e || !f || !vEq(e, f)) continue;
    try {
      const first = proof.footLine(c, a, b),
        second = proof.footLine(point, a, b);
      const height = proof.footLine(point, first.foot, c);
      const step = proof.step(
        radIsZero(height.height.sq) ? tr('Точка в заданной плоскости') : tr('Перпендикулярное сечение'),
        radIsZero(height.height.sq)
          ? [`${texPoint(point)}\\in ${texSegment(first.foot, c)}\\subset (${texPlane(proof, planePoints)})`]
          : [
              `${texSegment(c, first.foot)}\\perp ${texSegment(a, b)},\\qquad ${texSegment(point, first.foot)}\\perp ${texSegment(a, b)}`,
              `${texSegment(point, height.foot)}\\perp ${texSegment(first.foot, c)},\\qquad ${texSegment(point, height.foot)}\\perp (${texPlane(proof, planePoints)})`,
            ],
        radIsZero(height.height.sq)
          ? tr('Найденные длины показывают, что точка лежит на прямой внутри заданной плоскости.')
          : tr(
              'Перпендикуляры {{0}} и {{1}} к прямой {{2}} имеют общее основание {{3}}, поэтому плоскость {{4}} перпендикулярна {{2}}. Проводим в ней {{5}} ⊥ {{6}}. Прямая {{5}} перпендикулярна и {{6}}, и {{2}} (она лежит в плоскости, перпендикулярной {{2}}): это две пересекающиеся прямые плоскости {{7}}, значит, {{5}} ⊥ {{7}}.',
              [
                segmentTitle(c, first.foot),
                segmentTitle(point, first.foot),
                segmentTitle(a, b),
                displayName(first.foot.name),
                [point, c, first.foot].map((p) => displayName(p.name)).join(''),
                segmentTitle(point, height.foot),
                segmentTitle(first.foot, c),
                polygonPlain(proof, planePoints),
              ],
            ),
        [
          planeCue(proof, planePoints),
          polygonCue([point, c, first.foot], 'aux'),
          segmentCue(a, b),
          segmentCue(point, first.foot),
          segmentCue(point, height.foot, 'result'),
          segmentCue(first.foot, c),
        ],
      );
      certifyPerpendicular(point, height.foot, planeOf(planePoints));
      return {
        point: height.foot,
        height: height.height,
        steps: combineSteps(first.positionSteps ?? [], first.steps, second.positionSteps ?? [], second.steps, height.steps, [step]),
      };
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
    }
  }
  return null;
}

/**
 * The perpendicular from `point` of the segment `anchor`–`other` to a plane, when `anchor` lies in it and the
 * perpendicular `other`–`top` is already proved: the line through `point` parallel to that perpendicular
 * meets the line `anchor`–`top` at `foot`, is perpendicular to the plane as a parallel of a perpendicular,
 * and the right triangles are similar. Every claim is argued in the order it is used — the line, its
 * foot, the perpendicularity, then the proportion — because the foot is not the foot of anything until
 * the parallel line has been drawn: a ratio of "heights" that names `foot` first asserts the very thing the step proves.
 * `share` is the positive ratio `anchor point : anchor other`; `sq` is the squared length of the perpendicular.
 */
export function perpendicularByShare(
  proof: SchoolProof,
  point: Pt,
  planePoints: Pt[],
  ray: { anchor: Pt; other: Pt },
  top: Pt,
  foot: Pt,
  share: Rad,
  tall: Rad,
  sq: Rad,
  outside: 'beyond-anchor' | 'beyond-other' | null,
): SolutionStep {
  const name = (points: readonly Pt[]) => points.map((p) => displayName(p.name)).join('');
  const perpendicular = name([point, foot]),
    height = name([ray.other, top]);
  // The equal angle at the anchor of the two right triangles: the same angle when the point is on the ray to `other`, vertical angles on the other side.
  const angle =
    outside === 'beyond-anchor'
      ? tr('по вертикальным углам при {{0}}', [displayName(ray.anchor.name)])
      : tr('по общему углу при {{0}}', [displayName(ray.anchor.name)]);
  return proof.step(
    tr('Перпендикуляр из {{0}}', [displayName(point.name)]),
    [
      `${texSegment(point, foot)}\\parallel ${texSegment(ray.other, top)},\\qquad ${texSegment(point, foot)}\\perp (${texPlane(proof, planePoints)})`,
      `${texSegment(point, foot)}=\\dfrac{${texSegment(ray.anchor, point)}}{${texSegment(ray.anchor, ray.other)}}\\cdot ${texSegment(ray.other, top)}=${valueInContextTex(radToTex(share), 'factor')}\\cdot ${valueInContextTex(rootValue(tall), 'factor')}=${rootValue(sq).tex}`,
    ],
    tr(
      'Через {{0}} проводим прямую, параллельную {{1}}: она лежит в плоскости {{11}} и пересекает прямую {{2}} в точке {{3}}. Прямая {{4}} параллельна перпендикуляру {{1}}, поэтому тоже перпендикулярна плоскости {{5}}. Прямоугольные треугольники {{6}} и {{7}} подобны ({{8}}), значит, {{4}} : {{1}} = {{9}} : {{10}}.',
      [
        displayName(point.name),
        height,
        name([ray.anchor, top]),
        displayName(foot.name),
        perpendicular,
        polygonPlain(proof, planePoints),
        name([ray.anchor, point, foot]),
        name([ray.anchor, ray.other, top]),
        angle,
        name([ray.anchor, point]),
        name([ray.anchor, ray.other]),
        name([ray.anchor, ray.other, top]),
      ],
    ),
    [planeCue(proof, planePoints), segmentCue(ray.other, top), segmentCue(ray.anchor, ray.other, 'a'), segmentCue(point, foot, 'result')],
  );
}

function divisionProjection(proof: SchoolProof, point: Pt, planePoints: Pt[]): Projection | null {
  const plane = planeOf(planePoints);
  const division = proof.divisionOf(point);
  if (division)
    for (const ray of [
      { anchor: division.a, other: division.b, t: division.t },
      { anchor: division.b, other: division.a, t: radSub(radFromInt(1), division.t) },
    ]) {
      const sameNativeFace =
        proof.isNative(ray.anchor) &&
        planePoints.every((p) => proof.isNative(p)) &&
        (['x', 'y', 'z'] as const).some(
          (axis) =>
            planePoints.every((p) => radEq(p.position[axis], ray.anchor.position[axis])) &&
            (proof.templateId === 'cube' ||
              proof.templateId === 'box' ||
              (axis === 'z' && (proof.templateId === 'prism' || proof.templateId === 'pyramid'))),
        );
      if (!planePoints.some((p) => p.id === ray.anchor.id) && !sameNativeFace) continue;
      const previous = projection(proof, ray.other, planePoints);
      // The anchor is the foot of the perpendicular `previous` proved, so it lies in the plane by that proof; any other anchor is shown to lie in the plane, not read off the coordinates: a face is named by three of its vertices, and the anchor may be the fourth.
      const onPerpendicular = !radIsZero(previous.height.sq) && vEq(ray.anchor.position, previous.point.position);
      const anchored = onPerpendicular ? [] : proof.planeMembership(ray.anchor, planePoints);
      if (!anchored) continue;
      if (radIsZero(previous.height.sq)) {
        const step = proof.step(
          tr('Вся прямая лежит в плоскости'),
          [`${texPoint(point)}\\in (${texPlane(proof, planePoints)}),\\qquad d=0`],
          tr(
            'Оба конца определяющего отрезка лежат в плоскости. Поэтому вся прямая, включая её продолжения и заданную точку, лежит в этой плоскости.',
          ),
          [
            planeCue(proof, planePoints),
            segmentCue(ray.anchor, ray.other),
            { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' },
          ],
        );
        return {
          point,
          height: { a: point, b: point, sq: ZERO, steps: [] },
          steps: combineSteps(anchored, previous.steps, division.steps, [step]),
        };
      }
      const share = radAbs(ray.t);
      const foot = proof.divide(ray.anchor, previous.point, ray.t, 'H');
      const sq = radMul(square(ray.t), previous.height.sq);
      if (!onPerpendicular) {
        certifyPerpendicular(point, foot, plane);
        const step = perpendicularByShare(
          proof,
          point,
          planePoints,
          ray,
          previous.point,
          foot,
          share,
          previous.height.sq,
          sq,
          radSign(ray.t) < 0 ? 'beyond-anchor' : 'beyond-other',
        );
        const steps = combineSteps(previous.steps, anchored, division.steps, [step]);
        return { point: foot, height: { a: point, b: foot, sq, steps }, steps };
      }
      // A length the solution has already derived for the same segment is cited, not computed a second time: the share is then not evaluated either, since the step that derived the length shows it.
      let known: LengthFact | null = null;
      try {
        const found = proof.length(point, foot);
        if (radEq(found.sq, sq)) known = found;
      } catch (error) {
        if (!(error instanceof SchoolProofError)) throw error;
      }
      const step = proof.step(
        tr('Часть перпендикуляра {{0}}', [segmentTitle(ray.other, previous.point)]),
        [
          `\\dfrac{${texSegment(point, foot)}}{${texSegment(ray.other, previous.point)}}=\\left|\\dfrac{${texSegment(ray.anchor, point)}}{${texSegment(ray.anchor, ray.other)}}\\right|${known ? '' : `=${radToTex(share)}`}`,
          known
            ? `${texSegment(point, foot)}=${rootValue(sq).tex}`
            : `${texSegment(point, foot)}=${valueInContextTex(share, 'factor')}\\cdot ${valueInContextTex(rootValue(previous.height.sq), 'factor')}=${rootValue(sq).tex}`,
        ],
        tr(
          'Точка лежит на том же перпендикуляре к плоскости, что и другой конец отрезка. Расстояние равно длине части этого перпендикуляра; для продолжения берём модуль доли.',
        ),
        [planeCue(proof, planePoints), segmentCue(ray.other, previous.point), segmentCue(point, foot, 'result')],
      );
      certifyPerpendicular(point, foot, plane);
      const steps = combineSteps(previous.steps, division.steps, known?.steps ?? [], [step]);
      return { point: foot, height: { a: point, b: foot, sq, steps }, steps };
    }
  return null;
}

/*
 * A perpendicular the figure's own definition gives states its length in the same line as
 * the right angle, and the dimension it rests on is a single seeded step saying exactly
 * that. Keeping both would put «Высота пирамиды: OS=4» in front of «Высота к основанию:
 * SO⊥(ABCD), h=4» — one claim read out twice, in two steps of the counter. A derived
 * length keeps its derivation: only a dimension of the figure itself is dropped here.
 */
function givenLength(height: LengthFact): SolutionStep[] {
  return height.steps.length === 1 && height.steps[0].group ? [] : height.steps;
}

function parallelTemplateProjection(proof: SchoolProof, point: Pt, planePoints: Pt[]): Projection | null {
  const pairs = parallelFacePairs(proof);
  for (const pair of pairs)
    for (const [source, target] of [pair, [pair[1], pair[0]]]) {
      const targetMembership = planePoints.map((p) => proof.planeMembership(p, target.slice(0, 3)));
      if (targetMembership.some((w) => w === null)) continue;
      const membership = proof.planeMembership(point, source.slice(0, 3));
      if (!membership) continue;
      const nativeIndex = source.findIndex((p) => p.id === point.id);
      if (nativeIndex >= 0) {
        const foot = target[nativeIndex],
          height = proof.length(point, foot);
        const edgeNote = proof.templateId === 'prism' ? null : boxEdgeNote(proof, point, foot, planePoints);
        const step = proof.step(
          tr('Высота к основанию'),
          [
            `${texSegment(point, foot)}\\perp (${texPlane(proof, planePoints)}),\\qquad ${texSegment(point, foot)}=${rootValue(height.sq).tex}`,
          ],
          edgeNote ? edgeNote.note : tr('Боковое ребро прямой призмы перпендикулярно основанию и равно заданной высоте.'),
          [planeCue(proof, planePoints), segmentCue(point, foot, 'result'), ...(edgeNote?.cues ?? [])],
        );
        return { point: foot, height, steps: combineSteps(...(targetMembership as SolutionStep[][]), givenLength(height), [step]) };
      }
      const from = source[0],
        to = target[0],
        height = proof.length(from, to),
        exact = footOnPlane(point.position, planeOf(planePoints));
      if (!exact) continue;
      const foot = proof.candidatesAt(exact)[0] ?? proof.addPoint(exact, 'H');
      const cues: Cue[] = [
        planeCue(proof, source.slice(0, 3), 'a'),
        planeCue(proof, target.slice(0, 3), 'b'),
        segmentCue(from, to),
        segmentCue(point, foot, 'result'),
        { kind: 'point', at: foot.position, label: displayName(foot.name), color: 'result' },
      ];
      const step = proof.step(
        tr('Расстояние между параллельными плоскостями'),
        [
          `(${source.map(texPoint).join('')})\\parallel (${target.map(texPoint).join('')})`,
          `${texSegment(point, foot)}\\parallel ${texSegment(from, to)},\\qquad ${texSegment(point, foot)}\\perp (${texPlane(proof, planePoints)})`,
          `${texSegment(point, foot)}=${texSegment(from, to)}=${rootValue(height.sq).tex}`,
        ],
        tr(
          '{{0}} Через заданную точку проводим прямую, параллельную известному перпендикуляру, до второй плоскости. Перпендикуляры между двумя параллельными плоскостями равны: они образуют противоположные стороны прямоугольника. Это верно и вне самих граней.',
          [proof.facts.parallelFacesSentence(source)],
        ),
        cues,
      );
      const steps = combineSteps(membership, ...(targetMembership as SolutionStep[][]), height.steps, [step]);
      certifyPerpendicular(point, foot, planeOf(planePoints));
      return { point: foot, height: proof.deriveLength(point, foot, height.sq, steps), steps };
    }
  return null;
}

/** The circumcentre argument supplies perpendicularity independently of a metric foot. */
function tetrahedronCentreProjection(proof: SchoolProof, point: Pt, base: Pt[]): Projection | null {
  if (
    proof.templateId !== 'tetrahedron' ||
    new Set([point, ...base].map((p) => p.id)).size !== 4 ||
    ![point, ...base].every((p) => proof.isNative(p))
  )
    return null;
  const [b, c, a] = base;
  const ab = proof.length(a, b),
    bc = proof.length(b, c),
    ca = proof.length(c, a);
  const da = proof.length(point, a),
    db = proof.length(point, b),
    dc = proof.length(point, c);
  const middle = proof.divide(b, c, radMulRat(radFromInt(1), rat(1n, 2n)), 'M');
  const center = proof.divide(a, middle, radMulRat(radFromInt(2), rat(1n, 3n)), 'O');
  const medianSq = radMulRat(ab.sq, rat(3n, 4n)),
    radiusSq = radMulRat(ab.sq, rat(1n, 3n)),
    heightSq = radSub(da.sq, radiusSq);
  const construction = proof.step(
    tr('Центр равностороннего основания'),
    [
      `${texSegment(a, b)}=${texSegment(b, c)}=${texSegment(c, a)},\\qquad ${texSegment(b, middle)}=${texSegment(middle, c)}`,
      `${texSegment(a, middle)}\\perp ${texSegment(b, c)},\\qquad ${texSegment(center, a)}=${texSegment(center, b)}=${texSegment(center, c)}`,
      `${texSegment(a, center)}=\\dfrac23${texSegment(a, middle)}`,
    ],
    tr(
      '{{0}} — середина стороны {{1}}{{2}}. В равностороннем треугольнике медианы являются высотами и серединными перпендикулярами. Их точка пересечения {{3}} — центр описанной окружности; она делит медиану в отношении 2:1 от вершины.',
      [displayName(middle.name), displayName(b.name), displayName(c.name), displayName(center.name)],
    ),
    [
      planeCue(proof, base),
      segmentCue(b, c),
      segmentCue(a, middle),
      { kind: 'point', at: center.position, label: displayName(center.name), color: 'aux' },
    ],
  );
  const perpendicular = proof.step(
    tr('Высота проходит через центр основания'),
    [
      `${texSegment(point, a)}=${texSegment(point, b)}=${texSegment(point, c)},\\qquad ${texSegment(point, center)}\\perp (${texPlane(proof, base)})`,
    ],
    tr(
      'Вершина равноудалена от трёх вершин основания. Её ортогональная проекция на основание тоже равноудалена от них: по теореме Пифагора из равных квадратов наклонных вычитается один квадрат высоты. Такая точка единственна — это центр описанной окружности основания. Поэтому перпендикуляр проходит через построенный центр.',
    ),
    [
      planeCue(proof, base),
      segmentCue(point, center, 'result'),
      { kind: 'point', at: center.position, label: displayName(center.name), color: 'aux' },
    ],
  );
  const radius = proof.step(
    tr('Радиус основания по медиане'),
    [
      `${texSegment(a, middle)}^2=${texSegment(a, b)}^2-\\left(\\dfrac{${texSegment(b, c)}}2\\right)^2`,
      substitutionLines(
        `${texSegment(a, middle)}^2`,
        [substitutedTerm(ab.sq), substitutedTerm(bc.sq, radNeg(QUARTER_RAD))],
        radToTex(medianSq),
      )[0],
      `${texSegment(a, center)}=\\dfrac23${texSegment(a, middle)}=${productSubstitutionTex([radMulRat(radFromInt(2), rat(1n, 3n)), rootValue(medianSq)])}=${rootValue(radiusSq).tex}`,
    ],
    tr(
      'Высота равностороннего основания — катет прямоугольного треугольника с гипотенузой, равной ребру, и другим катетом, равным половине ребра. Радиус описанной окружности равен двум третям этой высоты.',
    ),
    [segmentCue(a, b), segmentCue(a, middle), segmentCue(b, middle), segmentCue(a, center, 'result')],
  );
  const height = proof.step(
    tr('Теорема Пифагора для высоты тетраэдра'),
    [
      `${texSegment(point, center)}^2=${texSegment(point, a)}^2-${texSegment(a, center)}^2=${radToTex(da.sq)}-${valueInContextTex(radiusSq, 'subtrahend')}=${radToTex(heightSq)}`,
      `${texSegment(point, center)}=${rootValue(heightSq).tex}`,
    ],
    tr(
      'Высота тетраэдра перпендикулярна основанию, поэтому высота и радиус основания — катеты прямоугольного треугольника с боковым ребром в качестве гипотенузы.',
    ),
    [segmentCue(point, a), segmentCue(a, center), segmentCue(point, center, 'result')],
  );
  const steps = combineSteps(ab.steps, bc.steps, ca.steps, da.steps, db.steps, dc.steps, [construction, perpendicular, radius, height]);
  certifyPerpendicular(point, center, planeOf(base));
  return { point: center, height: proof.deriveLength(point, center, heightSq, steps), steps };
}

/**
 * Where the perpendicular from `point` lands, as a point of the proof: one it already has, the midpoint of two
 * points it has, or the centroid of a regular triangle (medians, 2:1). Points are built on `proof`, so it is
 * called on a fork that is kept only if the argument that needs the foot is the one printed.
 */
function footCandidate(proof: SchoolProof, point: Pt, planePoints: Pt[], exactFoot: V3): Pt | undefined {
  let candidate = !vEq(point.position, exactFoot) ? proof.candidatesAt(exactFoot)[0] : undefined;
  const original = proof.points.filter((p) => proof.provedPoint(p));
  if (!candidate && !vEq(point.position, exactFoot)) {
    for (let i = 0; i < original.length && !candidate; i++)
      for (let j = i + 1; j < original.length && !candidate; j++) {
        if (vEq(vMid(original[i].position, original[j].position), exactFoot))
          candidate = proof.divide(original[i], original[j], radMulRat(radFromInt(1), rat(1n, 2n)), 'H');
      }
  }
  // A regular triangular face's centroid is a school construction: medians, 2:1.
  if (!candidate && !vEq(point.position, exactFoot)) {
    const [a, b, c] = planePoints;
    const centroid = vScale(vAdd(vAdd(a.position, b.position), c.position), radMulRat(radFromInt(1), rat(1n, 3n)));
    if (vEq(centroid, exactFoot)) {
      const middle = proof.divide(a, b, radMulRat(radFromInt(1), rat(1n, 2n)), 'M');
      candidate = proof.divide(c, middle, radMulRat(radFromInt(2), rat(1n, 3n)), 'H');
    }
  }
  return candidate;
}

/** The foot over a point of a regular figure's base or of a box: the figure's own height, by its definition. */
function figureHeightProjection(proof: SchoolProof, point: Pt, planePoints: Pt[], exactFoot: V3): Projection | null {
  const candidate = footCandidate(proof, point, planePoints, exactFoot);
  if (candidate && planePoints.every((p) => proof.isNative(p))) {
    const axis = (['x', 'y', 'z'] as const).find((key) => planePoints.every((p) => radEq(p.position[key], planePoints[0].position[key])));
    const isBox = proof.templateId === 'cube' || proof.templateId === 'box';
    const isBase = (proof.templateId === 'prism' || proof.templateId === 'pyramid') && axis === 'z';
    if (axis && (isBox || isBase) && proof.isNative(point)) {
      const height = proof.length(point, candidate);
      const edgeNote = isBox ? boxEdgeNote(proof, point, candidate, planePoints) : null;
      const step = proof.step(
        tr('Высота к основанию'),
        [`${texSegment(point, candidate)}\\perp (${texPlane(proof, planePoints)}),\\qquad h=${rootValue(height.sq).tex}`],
        edgeNote
          ? edgeNote.note
          : proof.templateId === 'pyramid'
            ? tr('Высота правильной пирамиды перпендикулярна плоскости основания и проходит через его центр по определению фигуры.')
            : tr('Боковые рёбра правильной призмы перпендикулярны плоскости основания по определению фигуры.'),
        [planeCue(proof, planePoints), segmentCue(point, candidate, 'result'), ...(edgeNote?.cues ?? [])],
      );
      return { point: candidate, height, steps: combineSteps(givenLength(height), [step]) };
    }
  }
  return null;
}

/** The foot found among the points of the proof is the foot of the perpendicular once the Pythagorean theorem converse says so. */
function measuredFootProjection(proof: SchoolProof, point: Pt, planePoints: Pt[], exactFoot: V3): Projection | null {
  const candidate = footCandidate(proof, point, planePoints, exactFoot);
  const plane = planeOf(planePoints);
  if (candidate) {
    try {
      const height = proof.length(point, candidate);
      const lengths = planePoints
        .filter((p) => !vEq(p.position, candidate!.position))
        .map((p) => ({ p, from: proof.length(point, p), to: proof.length(candidate!, p) }));
      // The foot is a point of the plane only once that is shown; the two lines the argument names are lines of the plane through it.
      const membership = proof.planeMembership(candidate, planePoints);
      const pair = lengths
        .flatMap((f, i) => lengths.slice(i + 1).map((g) => [f, g] as const))
        .find(([f, g]) => !vIsZero(vCross(vSub(f.p.position, candidate!.position), vSub(g.p.position, candidate!.position))));
      if (membership && pair && !radIsZero(height.sq) && lengths.every((f) => radEq(radAdd(height.sq, f.to.sq), f.from.sq))) {
        const step = proof.step(
          tr('{{0}}{{1}} ⊥ плоскости {{2}}', [texPointName(point), texPointName(candidate!), polygonPlain(proof, planePoints)]),
          lengths.map(
            (f) =>
              `${texSegment(point, candidate!)}^2+${texSegment(candidate!, f.p)}^2=${radToTex(height.sq)}+${radToTex(f.to.sq)}=${radToTex(f.from.sq)}=${texSegment(point, f.p)}^2`,
          ),
          tr(
            'По теореме, обратной теореме Пифагора, {{0}} ⊥ {{1}} и {{0}} ⊥ {{2}}; прямые {{1}} и {{2}} лежат в плоскости {{3}} и пересекаются в {{4}}, поэтому {{0}} ⊥ ({{3}}).',
            [
              segmentTitle(point, candidate!),
              segmentTitle(candidate!, pair[0].p),
              segmentTitle(candidate!, pair[1].p),
              polygonPlain(proof, planePoints),
              displayName(candidate!.name),
            ],
          ),
          [planeCue(proof, planePoints), segmentCue(point, candidate, 'result')],
        );
        certifyPerpendicular(point, candidate, plane);
        return {
          point: candidate,
          height,
          steps: combineSteps(membership, height.steps, ...lengths.flatMap((f) => [f.from.steps, f.to.steps]), [step]),
        };
      }
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
    }
  }
  return null;
}

export function projection(proof: SchoolProof, point: Pt, planePoints: Pt[]): Projection {
  const canonical = planePoints.map((p) => proof.canonicalPoint(p));
  if (canonical.some((p, i) => p.point.id !== planePoints[i].id)) {
    const result = projection(
      proof,
      point,
      canonical.map((p) => p.point),
    );
    return { ...result, steps: combineSteps(...canonical.map((p) => p.steps), result.steps) };
  }
  const plane = planeOf(planePoints);
  const alias = proof.aliasOf(point);
  if (alias) {
    const result = projection(proof, alias.point, planePoints);
    return { ...result, steps: combineSteps(alias.steps, result.steps) };
  }
  if (planePoints.some((p) => p.id === point.id)) return { point, height: { a: point, b: point, sq: ZERO, steps: [] }, steps: [] };
  const incidence = proof.planeMembership(point, planePoints);
  if (incidence) return { point, height: { a: point, b: point, sq: ZERO, steps: incidence }, steps: incidence };
  const parallel = parallelTemplateProjection(proof, point, planePoints);
  if (parallel) return parallel;
  const tetrahedron = tetrahedronCentreProjection(proof, point, planePoints);
  if (tetrahedron) return tetrahedron;
  const exactFoot = footOnPlane(point.position, plane);
  if (!exactFoot) throw new SchoolProofError(tr('Основание перпендикуляра не выражается в поддерживаемых точных числах.'));
  const figureHeight = tryOnFork(proof, (fork) => figureHeightProjection(fork, point, planePoints, exactFoot));
  if (figureHeight) return figureHeight;
  // Each way is tried on a fork of the proof: the one that gives up leaves no point, letter or fact behind.
  const byDivision = (): Projection | null => tryOnFork(proof, (fork) => divisionProjection(fork, point, planePoints));
  const simple = proof.isSimpleTemplatePlane(planePoints);
  if (simple) {
    const divided = byDivision();
    if (divided) return divided;
  }
  const section = tryOnFork(proof, (fork) => orthogonalSectionProjection(fork, point, planePoints));
  if (section) return section;
  if (!simple) {
    const divided = byDivision();
    if (divided) return divided;
  }
  const measured = tryOnFork(proof, (fork) => measuredFootProjection(fork, point, planePoints, exactFoot));
  if (measured) return measured;
  const [a, b, c] = planePoints;
  const first = proof.footLine(c, a, b),
    second = proof.footLine(point, a, b);
  if (radIsZero(second.height.sq)) return { point, height: second.height, steps: second.steps };
  // Translate the in-plane perpendicular to the foot of the other perpendicular.
  const translated = proof.translate(second.foot, first.foot, c, 'K');
  const transfer = proof.translationStep(second.foot, first.foot, c, translated);
  const last = proof.footLine(point, second.foot, translated);
  certifyPerpendicular(point, last.foot, plane);
  if (radIsZero(last.height.sq)) {
    const step = proof.step(
      tr('Точка лежит в плоскости'),
      [`${texPoint(point)}\\in (${texPlane(proof, planePoints)}),\\qquad d=0`],
      tr(
        'Последнее построение показало, что точка лежит на проведённой в заданной плоскости прямой. Поэтому расстояние до плоскости равно нулю.',
      ),
      [planeCue(proof, planePoints), { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' }],
    );
    return { point, height: last.height, steps: combineSteps(first.steps, second.steps, transfer, last.steps, [step]) };
  }
  const step = proof.step(
    tr('Два перпендикуляра к плоскости'),
    [
      `${texSegment(second.foot, translated)}\\parallel ${texSegment(first.foot, c)},\\quad ${texSegment(second.foot, translated)}\\perp ${texSegment(a, b)}`,
      `${texSegment(point, last.foot)}\\perp ${texSegment(second.foot, translated)},\\quad ${texSegment(point, last.foot)}\\perp (${texPlane(proof, planePoints)})`,
    ],
    tr(
      'Через основание {{0}} первого перпендикуляра проводим в заданной плоскости прямую {{1}}, перпендикулярную {{2}}. Плоскость, перпендикулярная прямой {{2}}, проходит через оба перпендикуляра. В ней опускаем второй перпендикуляр {{3}}: он перпендикулярен двум пересекающимся прямым заданной плоскости, {{1}} и {{2}}, значит, является искомой высотой.',
      [displayName(second.foot.name), segmentTitle(second.foot, translated), segmentTitle(a, b), segmentTitle(point, last.foot)],
    ),
    [planeCue(proof, planePoints), segmentCue(a, b), segmentCue(second.foot, translated), segmentCue(point, last.foot, 'result')],
  );
  return { point: last.foot, height: last.height, steps: combineSteps(first.steps, second.steps, transfer, last.steps, [step]) };
}
