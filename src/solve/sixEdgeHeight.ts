import { tr } from '../i18n/messages';
/**
 * The height of a tetrahedron given by its six edges, from a vertex to the opposite face.
 *
 * The volume of such a tetrahedron has no school formula, so the height is found from the
 * edges by the textbook's own arguments, in this order:
 *
 *   R1  an edge perpendicular to the face — two Pythagorean triples at its foot;
 *   R2  a face perpendicular to the face — an edge perpendicular to the plane of a side face,
 *       the height of that side face is the height of the tetrahedron;
 *   R3  three equal edges from the vertex — the foot is the circumcentre of the face;
 *   R4  otherwise the general route: the altitudes of two side faces from a base vertex, the
 *       theorem of three perpendiculars, and the distance of the foot from that vertex as the
 *       diameter of the circle through the two feet of the altitudes.
 *
 * A route that reads the height off the edges (R1–R3) is always taken when it applies, even
 * where R4 would print fewer steps: it is the argument a teacher expects. R4 never competes.
 * Every number is an exact function of the squared edges; the printed height is certified
 * against the exact distance from the vertex to the plane (D-069).
 */
import { footOnLine, footOnPlane, planeFromPoints } from '../geometry/section';
import { displayName, radToTex, rootValue, valueInContextTex } from '../math/format';
import { type Rad, radAbs, radAdd, radDiv, radEq, radFromInt, radIsZero, radMul, radMulRat, radSign, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vCross, vEq, vIsZero, vLenSq, vSub } from '../math/vec3';
import { productSubstitutionTex, quotientSubstitutionTex, signedSumTex, substitutedTerm, substitutionLines } from './helpers';
import { type Argument, Candidates } from './schoolChoose';
import { triangleArea } from './schoolArea';
import { polygonCue, combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import type { Cue, Pt, SolutionStep } from './types';

/** The proof of one solution with the "Рёбра тетраэдра" step every height depends on. */
export interface SixEdgeContext {
  proof: SchoolProof;
  given: SolutionStep;
  vertices: readonly Pt[];
  /** The length of the edge between two vertices, as the condition gives it. */
  length(p: Pt, q: Pt): Rad;
}

/** What the height is for: the distance to the plane itself, or a height that a volume or an angle goes on with. */
export type HeightPurpose = 'distance' | 'height';

export interface Height {
  /** The steps that establish the foot and the length of the perpendicular. */
  steps: SolutionStep[];
  sq: Rad;
  foot: Pt;
  apex: Pt;
  cues: Cue[];
  /** Read off the edges (R1–R3) as against the general route. */
  visible: boolean;
  /** The closing steps for the purpose. */
  finish(purpose: HeightPurpose): SolutionStep[];
}

const TWO = radFromInt(2),
  FOUR = radFromInt(4);
const sq = (ctx: SixEdgeContext, p: Pt, q: Pt): Rad => {
  const l = ctx.length(p, q);
  return radMul(l, l);
};
const div = (a: Rad, b: Rad): Rad => {
  const q = radDiv(a, b);
  if (!q) throw new SchoolProofError(tr('Отношение не удаётся вычислить точно.'));
  return q;
};
const plain = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const tex = (points: readonly Pt[]): string => points.map(texPoint).join('');
const factor = (value: Rad): string => valueInContextTex(value, 'factor');
const lengthTex = (value: Rad): string => rootValue(value).tex;
/** A quotient of two printed values: a fraction, or a colon where one of them is a fraction already. */
export const divided = (numerator: string, denominator: string): string =>
  numerator.includes('\\dfrac') || denominator.includes('\\dfrac')
    ? `${numerator} : ${denominator}`
    : `\\dfrac{${numerator}}{${denominator}}`;

/** The squared distance from a vertex to the plane of three others, and the foot, from the coordinates. */
export function exactDistanceSq(apex: Pt, face: readonly Pt[]): { sq: Rad; foot: V3 } {
  const plane = planeFromPoints(face[0].position, face[1].position, face[2].position);
  const foot = plane && footOnPlane(apex.position, plane);
  if (!foot) throw new SchoolProofError(tr('Три точки плоскости лежат на одной прямой.'));
  return { sq: vLenSq(vSub(apex.position, foot)), foot };
}

function certify(apex: Pt, face: readonly Pt[], found: { sq: Rad; foot: Pt }): void {
  const exact = exactDistanceSq(apex, face);
  if (!radEq(exact.sq, found.sq) || !vEq(exact.foot, found.foot.position))
    throw new SchoolProofError(tr('Высота тетраэдра не подтвердилась в точной модели.'));
}

/** The closing step: the perpendicular's length as the answer of the kind or as a height. */
function closing(
  ctx: SixEdgeContext,
  purpose: HeightPurpose,
  apex: Pt,
  foot: Pt,
  valueSq: Rad,
  extra: { lines: string[]; note: string; dependsOn: string[]; cues: Cue[] },
): SolutionStep {
  const segment = texSegment(apex, foot);
  const value = rootValue(valueSq).tex;
  return ctx.proof.step(
    purpose === 'distance' ? tr('Расстояние до плоскости') : tr('Высота {{0}} тетраэдра', [segmentTitle(apex, foot)]),
    [...extra.lines, purpose === 'distance' ? `d=${segment}=${value}` : `${segment}=${value}`],
    extra.note,
    extra.cues,
    { dependsOn: extra.dependsOn },
  );
}

/** A vertex of the tetrahedron or a point an earlier step built, at a position. */
function pointAt(ctx: SixEdgeContext, position: V3, preferred: string): Pt {
  return ctx.vertices.find((v) => vEq(v.position, position)) ?? ctx.proof.addPoint(position, preferred);
}

/**
 * `edge ⊥ plane`: the edge `apex–vertex` is perpendicular to both other sides of a triangle
 * at `vertex`, each shown right by the converse of the Pythagorean theorem. `null` when the
 * edges do not make both angles right. `edge` is the edge as the step names it.
 */
function perpendicularToPlane(
  ctx: SixEdgeContext,
  apex: Pt,
  vertex: Pt,
  others: [Pt, Pt],
  plane: readonly Pt[],
  edge: [Pt, Pt] = [apex, vertex],
): SolutionStep | null {
  const sums = others.map((other) => ({ other, legs: [sq(ctx, apex, vertex), sq(ctx, vertex, other)], hypotenuse: sq(ctx, apex, other) }));
  if (!sums.every(({ legs, hypotenuse }) => radEq(radAdd(legs[0], legs[1]), hypotenuse))) return null;
  const { proof } = ctx;
  const lines = [
    ...sums.map(
      ({ other, legs, hypotenuse }) =>
        `${texSegment(...edge)}^2+${texSegment(vertex, other)}^2=${radToTex(legs[0])}+${radToTex(legs[1])}=${radToTex(hypotenuse)}=${texSegment(apex, other)}^2`,
    ),
    `${texSegment(...edge)}\\perp ${texSegment(vertex, others[0])},\\quad ${texSegment(...edge)}\\perp ${texSegment(vertex, others[1])}`,
  ];
  const named = proof.written(plane);
  return proof.step(
    tr('{{0}} ⊥ плоскости {{1}}', [segmentTitle(...edge), plain(named)]),
    lines,
    tr(
      'По теореме, обратной теореме Пифагора, треугольники {{0}} и {{1}} прямоугольные с прямым углом при {{2}}. Прямая {{3}} перпендикулярна двум пересекающимся прямым {{4}} и {{5}} плоскости {{6}}, поэтому перпендикулярна этой плоскости.',
      [
        plain([apex, vertex, others[0]]),
        plain([apex, vertex, others[1]]),
        displayName(vertex.name),
        segmentTitle(...edge),
        segmentTitle(vertex, others[0]),
        segmentTitle(vertex, others[1]),
        plain(named),
      ],
    ),
    [polygonCue(named, 'a'), segmentCue(...edge, 'result'), segmentCue(vertex, others[0], 'b'), segmentCue(vertex, others[1], 'b')],
    { dependsOn: [ctx.given.id] },
  );
}

export type Builder = () => Height;

/** R1: the edge from the vertex to a vertex of the face is perpendicular to the face. */
function edgePerpendicular(ctx: SixEdgeContext, apex: Pt, face: readonly Pt[], at: number): Builder | null {
  const vertex = face[at],
    others: [Pt, Pt] = [face[(at + 1) % 3], face[(at + 2) % 3]];
  const holds = others.every((other) => radEq(radAdd(sq(ctx, apex, vertex), sq(ctx, vertex, other)), sq(ctx, apex, other)));
  if (!holds) return null;
  return () => {
    const step = perpendicularToPlane(ctx, apex, vertex, others, face)!;
    const valueSq = sq(ctx, apex, vertex);
    const cues: Cue[] = [polygonCue(face), segmentCue(apex, vertex, 'result')];
    return {
      steps: combineSteps([ctx.given], [step]),
      sq: valueSq,
      foot: vertex,
      apex,
      cues,
      visible: true,
      finish: (purpose) =>
        purpose === 'height'
          ? []
          : [
              ctx.proof.step(
                tr('Расстояние до плоскости'),
                [`d=${texSegment(apex, vertex)}=${lengthTex(valueSq)}`],
                tr('Расстояние до плоскости — длина доказанного перпендикуляра.'),
                cues,
                { dependsOn: [step.id] },
              ),
            ],
    };
  };
}

/**
 * R2: an edge `vertex–end` of the face is perpendicular to the plane of the vertex, the apex and
 * the third vertex of the face, so the face is perpendicular to that plane and the height of the
 * side face over their common line is the height of the tetrahedron.
 */
function perpendicularFaces(ctx: SixEdgeContext, apex: Pt, face: readonly Pt[], at: number, endAt: number): Builder | null {
  const vertex = face[at],
    end = face[endAt],
    third = face.find((_, i) => i !== at && i !== endAt)!;
  const side = [vertex, third, apex];
  const holds =
    radEq(radAdd(sq(ctx, vertex, third), sq(ctx, vertex, end)), sq(ctx, third, end)) &&
    radEq(radAdd(sq(ctx, apex, vertex), sq(ctx, vertex, end)), sq(ctx, apex, end));
  if (!holds) return null;
  return () => {
    const { proof } = ctx;
    const perpendicular = perpendicularToPlane(ctx, end, vertex, [third, apex], side, [vertex, end])!;
    const faceName = proof.written(face),
      sideName = proof.written(side);
    const planes = proof.step(
      tr('Плоскости {{0}} и {{1}} перпендикулярны', [plain(faceName), plain(sideName)]),
      [
        `${texSegment(vertex, end)}\\subset(${tex(faceName)}),\\ ${texSegment(vertex, end)}\\perp(${tex(sideName)})`,
        `(${tex(faceName)})\\perp(${tex(sideName)}),\\quad (${tex(faceName)})\\cap(${tex(sideName)})=${texSegment(vertex, third)}`,
      ],
      tr(
        'Плоскость {{0}} проходит через прямую {{1}}, перпендикулярную плоскости {{2}}, поэтому эти плоскости перпендикулярны; они пересекаются по прямой {{3}}.',
        [plain(faceName), segmentTitle(vertex, end), plain(sideName), segmentTitle(vertex, third)],
      ),
      [polygonCue(faceName, 'a'), polygonCue(sideName, 'b'), segmentCue(vertex, end, 'aux')],
      { dependsOn: [perpendicular.id] },
    );
    const area = triangleArea(proof, side);
    const along = sq(ctx, vertex, third);
    const valueSq = div(radMul(FOUR, area.sq), along);
    const footAt = footOnLine(apex.position, vertex.position, third.position);
    if (!footAt) throw new SchoolProofError(tr('Три точки плоскости лежат на одной прямой.'));
    const foot = pointAt(ctx, footAt, 'H');
    const areaName = `S_{${tex(proof.written(side))}}`;
    const altitude = proof.step(
      tr('Высота {{0}} треугольника {{1}}', [segmentTitle(apex, foot), plain(proof.written(side))]),
      [
        `${texSegment(apex, foot)}=\\dfrac{2${areaName}}{${texSegment(vertex, third)}}=${divided(lengthTex(radMul(FOUR, area.sq)), valueInContextTex(rootValue(along), 'factor'))}=${lengthTex(valueSq)}`,
      ],
      tr('Высота треугольника равна удвоенной площади, делённой на сторону, к которой она проведена.'),
      [polygonCue(side, 'b'), segmentCue(vertex, third, 'aux'), segmentCue(apex, foot, 'result')],
      {
        dependsOn: [...area.steps.map((step) => step.id), planes.id],
        ...(ctx.vertices.some((v) => v.id === foot.id) ? {} : { defines: foot }),
      },
    );
    const cues: Cue[] = [polygonCue(face), segmentCue(apex, foot, 'result')];
    return {
      steps: combineSteps([ctx.given], [perpendicular, planes], area.steps, [altitude]),
      sq: valueSq,
      foot,
      apex,
      cues,
      visible: true,
      finish: (purpose) => [
        closing(ctx, purpose, apex, foot, valueSq, {
          lines: [
            `${texSegment(apex, foot)}\\perp ${texSegment(vertex, third)},\\ ${texSegment(apex, foot)}\\subset(${tex(sideName)})\\ \\Rightarrow\\ ${texSegment(apex, foot)}\\perp(${tex(faceName)})`,
          ],
          note: tr(
            'Прямая, проведённая в одной из двух перпендикулярных плоскостей перпендикулярно линии их пересечения, перпендикулярна другой плоскости.',
          ),
          dependsOn: [altitude.id],
          cues,
        }),
      ],
    };
  };
}

/** R3: three equal edges from the vertex; the foot of the height is the circumcentre of the face. */
function equalSlants(ctx: SixEdgeContext, apex: Pt, face: readonly Pt[]): Builder | null {
  const slant = sq(ctx, apex, face[0]);
  if (!face.every((p) => radEq(sq(ctx, apex, p), slant))) return null;
  return () => {
    const { proof } = ctx;
    const named = proof.written(face);
    const foot = pointAt(ctx, exactDistanceSq(apex, face).foot, 'O');
    const equal = proof.step(
      tr('Основание высоты — центр описанной окружности'),
      [`${named.map((p) => texSegment(apex, p)).join('=')}=${lengthTex(slant)}`, named.map((p) => texSegment(foot, p)).join('=')],
      tr(
        'Наклонные {{0}} равны, поэтому равны их проекции: основание {{1}} перпендикуляра равноудалено от {{2}} и является центром окружности, описанной около треугольника {{3}}.',
        [
          named.map((p) => segmentTitle(apex, p)).join(', '),
          displayName(foot.name),
          named.map((p) => displayName(p.name)).join(', '),
          plain(named),
        ],
      ),
      [polygonCue(named, 'a'), ...named.map((p) => segmentCue(apex, p, 'b')), segmentCue(apex, foot, 'result')],
      { dependsOn: [ctx.given.id], defines: foot },
    );
    const area = triangleArea(proof, named);
    const sides = [
      [named[0], named[1]],
      [named[1], named[2]],
      [named[2], named[0]],
    ] as [Pt, Pt][];
    const radiusSq = div(
      sides.reduce((all, [p, q]) => radMul(all, sq(ctx, p, q)), radFromInt(1)),
      radMulRat(area.sq, rat(16n)),
    );
    const radius = proof.step(
      tr('Радиус описанной окружности'),
      [
        `R=\\dfrac{${sides.map(([p, q]) => texSegment(p, q)).join('\\cdot ')}}{4S_{${tex(named)}}}=${quotientSubstitutionTex([{ tex: productSubstitutionTex(sides.map(([p, q]) => rootValue(sq(ctx, p, q)))) }], ['4', valueInContextTex(rootValue(area.sq), 'factor')])}=${lengthTex(radiusSq)}`,
      ],
      tr('Радиус окружности, описанной около треугольника, равен произведению его сторон, делённому на четыре площади.'),
      [polygonCue(named, 'a'), segmentCue(foot, named[0], 'aux')],
      { dependsOn: [equal.id, ...area.steps.map((step) => step.id)] },
    );
    const valueSq = radSub(slant, radiusSq);
    const cues: Cue[] = [polygonCue(face), segmentCue(apex, foot, 'result')];
    return {
      steps: combineSteps([ctx.given], [equal], area.steps, [radius]),
      sq: valueSq,
      foot,
      apex,
      cues,
      visible: true,
      finish: (purpose) => [
        closing(ctx, purpose, apex, foot, valueSq, {
          lines: [
            `${texSegment(apex, foot)}^2=${texSegment(apex, named[0])}^2-R^2=${signedSumTex([substitutedTerm(slant), substitutedTerm(radiusSq, radFromInt(-1))])}=${radToTex(valueSq)}`,
          ],
          note: tr('Треугольник {{0}} прямоугольный: {{1}} ⊥ {{2}}, а прямая {{3}} лежит в этой плоскости.', [
            plain([apex, foot, named[0]]),
            segmentTitle(apex, foot),
            `(${plain(named)})`,
            segmentTitle(foot, named[0]),
          ]),
          dependsOn: [radius.id],
          cues,
        }),
      ],
    };
  };
}

/** Every height read off the edges (R1–R3) for a face written in the task's order, as builders. */
export function visibleHeights(ctx: SixEdgeContext, apex: Pt, face: readonly Pt[]): Builder[] {
  const written = ctx.proof.written(face);
  const found: Builder[] = [];
  for (let at = 0; at < 3; at++) {
    const edge = edgePerpendicular(ctx, apex, written, at);
    if (edge) found.push(edge);
    for (let endAt = 0; endAt < 3; endAt++) {
      if (endAt === at) continue;
      const planes = perpendicularFaces(ctx, apex, written, at, endAt);
      if (planes) found.push(planes);
    }
  }
  const equal = equalSlants(ctx, apex, written);
  if (equal) found.push(equal);
  return found;
}

/** The vertex of the face the general route starts from, with the numbers it prints. */
interface Start {
  vertex: Pt;
  first: Pt;
  second: Pt;
  /**
   * The two feet of the altitudes of the side faces and the angle at the vertex, each as the
   * numerator of its cosine rule: `AB²+AD²−BD²`, `AC²+AD²−CD²`, `AB²+AC²−BC²`. The sign of the
   * first two says whether the foot is on the ray (positive) or beyond the vertex (negative).
   */
  u: Rad;
  w: Rad;
  c: Rad;
  /** Lower is better: foot off both side lines, right angle, both feet on the rays, then the written order. */
  rank: number[];
}

/** The vertices of the face from which the construction works: those where neither foot of an altitude is the vertex itself, best first. */
function startOptions(ctx: SixEdgeContext, apex: Pt, face: readonly Pt[]): Start[] {
  const { foot } = exactDistanceSq(apex, face);
  const collinear = (a: V3, b: V3, c: V3): boolean => vIsZero(vCross(vSub(c, a), vSub(b, a)));
  const options: Start[] = [];
  face.forEach((vertex, at) => {
    const first = face[(at + 1) % 3],
      second = face[(at + 2) % 3];
    const u = radSub(radAdd(sq(ctx, vertex, first), sq(ctx, vertex, apex)), sq(ctx, first, apex));
    const w = radSub(radAdd(sq(ctx, vertex, second), sq(ctx, vertex, apex)), sq(ctx, second, apex));
    const c = radSub(radAdd(sq(ctx, vertex, first), sq(ctx, vertex, second)), sq(ctx, first, second));
    // An altitude foot at the vertex itself leaves no triangle to circumscribe: that vertex is not usable.
    if (radIsZero(u) || radIsZero(w)) return;
    const onLine = collinear(vertex.position, first.position, foot) || collinear(vertex.position, second.position, foot);
    options.push({
      vertex,
      first,
      second,
      u,
      w,
      c,
      rank: [onLine ? 1 : 0, radIsZero(c) ? 0 : 1, radSign(u) > 0 && radSign(w) > 0 ? 0 : 1, at],
    });
  });
  return options.sort((x, y) => {
    for (let i = 0; i < x.rank.length; i++) if (x.rank[i] !== y.rank[i]) return x.rank[i] - y.rank[i];
    return 0;
  });
}

const footOnLineOrThrow = (point: Pt, a: Pt, b: Pt): V3 => {
  const foot = footOnLine(point.position, a.position, b.position);
  if (!foot) throw new SchoolProofError(tr('Три точки плоскости лежат на одной прямой.'));
  return foot;
};

/**
 * The general route, for a face and a vertex where no height is visible in the edges.
 *
 * At a vertex A of the face ABC with the apex D: the altitudes DK and DL of the side faces ABD
 * and ACD, and the perpendicular DH to the plane. Three perpendiculars give HK ⊥ AB and
 * HL ⊥ AC, so K and L lie on the circle with diameter AH, which is the circumcircle of the
 * triangle AKL, and KL = AH·sin∠KAL. Then DH² = AD² − AH². H may lie outside the triangle:
 * nothing here uses its position. The lengths AK and AL come from the law of cosines in the
 * side faces (`|u|/(2AB)`, `|w|/(2AC)`), and the signs of `u` and `w` tell whether K and L
 * lie on the rays AB and AC or beyond A.
 */
function generalHeight(ctx: SixEdgeContext, apex: Pt, face: readonly Pt[], start?: Pt): Height {
  const { proof } = ctx;
  const named = proof.written(face);
  const options = startOptions(ctx, apex, named);
  // Every face of a valid tetrahedron has a usable vertex unless an edge is perpendicular to it (swept in the tests).
  if (options.length === 0) throw new SchoolProofError(tr('Основание высоты тетраэдра по заданным рёбрам построить не удалось.'));
  const {
    vertex: a,
    first: b,
    second: c,
    u,
    w,
    c: cornerNumerator,
    rank,
  } = options.find((option) => option.vertex.id === start?.id) ?? options[0];
  const exactFoot = exactDistanceSq(apex, named).foot;
  // The foot on a side line of the corner: the foot of an altitude is then the foot of the perpendicular itself.
  const onSide = rank[0] === 1;
  const rectangle = radIsZero(cornerNumerator);
  const [ab, ac] = [ctx.length(a, b), ctx.length(a, c)];
  const squares = {
    ab: sq(ctx, a, b),
    ac: sq(ctx, a, c),
    bc: sq(ctx, b, c),
    ad: sq(ctx, a, apex),
    bd: sq(ctx, b, apex),
    cd: sq(ctx, c, apex),
  };
  const pk = radSign(u),
    pl = radSign(w);
  const ak = div(radAbs(u), radMul(TWO, ab)),
    al = div(radAbs(w), radMul(TWO, ac));
  const cosA = div(cornerNumerator, radMul(TWO, radMul(ab, ac)));
  // ∠KAL is ∠BAC when K and L are both on the rays or both beyond A (vertical angles), and its supplement otherwise.
  const cosKAL = pk * pl > 0 ? cosA : radSub(radFromInt(0), cosA);
  const sinSq = radSub(radFromInt(1), radMul(cosA, cosA));
  const akSq = radMul(ak, ak),
    alSq = radMul(al, al);
  const klSq = radSub(radAdd(akSq, alSq), radMul(TWO, radMul(radMul(ak, al), cosKAL)));
  const ahSq = rectangle ? radAdd(akSq, alSq) : div(klSq, sinSq);
  const valueSq = radSub(squares.ad, ahSq);
  if (radSign(valueSq) <= 0) throw new SchoolProofError(tr('Высота тетраэдра не подтвердилась в точной модели.'));

  const k = proof.addPoint(footOnLineOrThrow(apex, a, b), 'K'),
    l = proof.addPoint(footOnLineOrThrow(apex, a, c), 'L');
  const h = proof.addPoint(exactFoot, 'H');
  certify(apex, named, { sq: valueSq, foot: h });
  const faceNames = [plain(proof.written([a, b, apex])), plain(proof.written([a, c, apex]))];
  const planeTex = tex(named),
    planeName = plain(named);
  const marks: Cue[] = [k, l, h].map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'result' }));

  const construction = proof.step(
    tr('Основание высоты тетраэдра'),
    [
      `${texSegment(apex, k)}\\perp ${texSegment(a, b)},\\quad ${texSegment(apex, l)}\\perp ${texSegment(a, c)},\\quad ${texSegment(apex, h)}\\perp(${planeTex})`,
      ...(onSide ? [] : [`${texSegment(h, k)}\\perp ${texSegment(a, b)},\\quad ${texSegment(h, l)}\\perp ${texSegment(a, c)}`]),
    ],
    onSide
      ? tr(
          '{{0}} и {{1}} — высоты граней {{2}} и {{3}}, {{4}} — перпендикуляр к плоскости {{5}}. Основание перпендикуляра из {{6}} на прямую {{7}} — основание перпендикуляра из {{8}} на неё (по теореме о трёх перпендикулярах, а если {{6}} лежит на {{7}}, — потому что {{4}} ⊥ {{7}}); такой перпендикуляр единственный, значит, это {{9}}. Так же {{10}} — проекция {{6}} на {{11}}.',
          [
            segmentTitle(apex, k),
            segmentTitle(apex, l),
            faceNames[0],
            faceNames[1],
            segmentTitle(apex, h),
            planeName,
            displayName(h.name),
            segmentTitle(a, b),
            displayName(apex.name),
            displayName(k.name),
            displayName(l.name),
            segmentTitle(a, c),
          ],
        )
      : tr(
          '{{0}} и {{1}} — высоты граней {{2}} и {{3}}, {{4}} — перпендикуляр к плоскости {{5}}. Прямая {{6}} перпендикулярна наклонной {{0}} и проходит через её основание, поэтому по теореме о трёх перпендикулярах она перпендикулярна и проекции {{7}}. Так же {{8}} ⊥ {{9}}. Точка {{10}} может лежать и вне треугольника {{5}}.',
          [
            segmentTitle(apex, k),
            segmentTitle(apex, l),
            faceNames[0],
            faceNames[1],
            segmentTitle(apex, h),
            planeName,
            segmentTitle(a, b),
            segmentTitle(h, k),
            segmentTitle(a, c),
            segmentTitle(h, l),
            displayName(h.name),
          ],
        ),
    [
      polygonCue(named, 'a'),
      segmentCue(apex, k, 'b'),
      segmentCue(apex, l, 'b'),
      ...(onSide ? [] : [segmentCue(h, k, 'aux'), segmentCue(h, l, 'aux')]),
      segmentCue(apex, h, 'result'),
      ...marks,
    ],
    { defines: h, dependsOn: [ctx.given.id] },
  );

  // The foot of an altitude of a side face on the side of the corner: the cosine of the angle at the vertex, as the school writes it.
  const footLength = (foot: Pt, along: Pt, sign: number, farSq: Rad, value: Rad): string => {
    const nearSq = sq(ctx, a, along),
      slantSq = squares.ad;
    const terms =
      sign > 0
        ? [substitutedTerm(nearSq), substitutedTerm(slantSq), substitutedTerm(farSq, radFromInt(-1))]
        : [substitutedTerm(farSq), substitutedTerm(nearSq, radFromInt(-1)), substitutedTerm(slantSq, radFromInt(-1))];
    const symbols =
      sign > 0
        ? `${texSegment(a, along)}^2+${texSegment(a, apex)}^2-${texSegment(along, apex)}^2`
        : `${texSegment(along, apex)}^2-${texSegment(a, along)}^2-${texSegment(a, apex)}^2`;
    const angle = `\\angle ${tex([apex, a, along])}`;
    return `${texSegment(a, foot)}=${texSegment(a, apex)}${sign > 0 ? `\\cos ${angle}` : `\\,|\\cos ${angle}|`}=\\dfrac{${symbols}}{2\\,${texSegment(a, along)}}=${quotientSubstitutionTex(terms, ['2', factor(ctx.length(a, along))])}=${radToTex(value)}`;
  };
  const sideNote = (sign: number, foot: Pt, along: Pt): string =>
    sign > 0
      ? tr('Угол {{0}} острый, поэтому {{1}} лежит на луче {{2}}. ', [
          plain([apex, a, along]),
          displayName(foot.name),
          segmentTitle(a, along),
        ])
      : tr('Угол {{0}} тупой, поэтому {{1}} лежит на продолжении {{2}} за точку {{3}}. ', [
          plain([apex, a, along]),
          displayName(foot.name),
          segmentTitle(along, a),
          displayName(a.name),
        ]);
  const feet = proof.step(
    tr('Отрезки {{0}} и {{1}}', [segmentTitle(a, k), segmentTitle(a, l)]),
    [footLength(k, b, pk, squares.bd, ak), footLength(l, c, pl, squares.cd, al)],
    tr(
      'По теореме косинусов в гранях {{0}} и {{1}} находим косинусы углов при вершине {{2}}; в прямоугольных треугольниках {{3}} и {{4}} прилежащий катет равен гипотенузе {{5}}, умноженной на модуль косинуса. ',
      [faceNames[0], faceNames[1], displayName(a.name), plain([a, k, apex]), plain([a, l, apex]), segmentTitle(a, apex)],
    ) +
      sideNote(pk, k, b) +
      sideNote(pl, l, c),
    [segmentCue(a, k, 'b'), segmentCue(a, l, 'b'), segmentCue(apex, k, 'aux'), segmentCue(apex, l, 'aux')],
    { dependsOn: [construction.id] },
  );

  const cornerTex = tex([b, a, c]),
    keyTex = tex([k, a, l]);
  let diameter: SolutionStep;
  if (rectangle) {
    diameter = proof.step(
      tr('Прямоугольник {{0}}', [plain([a, k, h, l])]),
      [
        `${texSegment(a, b)}^2+${texSegment(a, c)}^2=${radToTex(squares.ab)}+${radToTex(squares.ac)}=${radToTex(squares.bc)}=${texSegment(b, c)}^2,\\quad\\angle ${cornerTex}=90^\\circ`,
        `${texSegment(a, h)}^2=${texSegment(a, k)}^2+${texSegment(a, l)}^2=${radToTex(akSq)}+${radToTex(alSq)}=${radToTex(ahSq)}`,
      ],
      tr(
        'По теореме, обратной теореме Пифагора, ∠{{0}} = 90°. У четырёхугольника {{1}} три прямых угла, значит, это прямоугольник, и его диагональ {{2}} находим по теореме Пифагора.',
        [plain([b, a, c]), plain([a, k, h, l]), segmentTitle(a, h)],
      ),
      [segmentCue(a, k, 'b'), segmentCue(a, l, 'b'), segmentCue(h, k, 'aux'), segmentCue(h, l, 'aux'), segmentCue(a, h, 'result')],
      { dependsOn: [feet.id] },
    );
  } else {
    const same = pk * pl > 0;
    const lines = [
      `\\cos\\angle ${cornerTex}=\\dfrac{${texSegment(a, b)}^2+${texSegment(a, c)}^2-${texSegment(b, c)}^2}{2\\,${texSegment(a, b)}\\cdot ${texSegment(a, c)}}=${quotientSubstitutionTex([substitutedTerm(squares.ab), substitutedTerm(squares.ac), substitutedTerm(squares.bc, radFromInt(-1))], ['2', factor(ab), factor(ac)])}=${radToTex(cosA)}`,
      ...(same ? [] : [`\\angle ${keyTex}=180^\\circ-\\angle ${cornerTex},\\quad\\cos\\angle ${keyTex}=${radToTex(cosKAL)}`]),
      `${texSegment(k, l)}^2=${texSegment(a, k)}^2+${texSegment(a, l)}^2-2\\,${texSegment(a, k)}\\cdot ${texSegment(a, l)}\\cos\\angle ${keyTex}`,
      ...substitutionLines(
        `${texSegment(k, l)}^2`,
        [
          substitutedTerm(akSq),
          substitutedTerm(alSq),
          { tex: `2\\cdot ${factor(ak)}\\cdot ${factor(al)}\\cdot ${factor(cosKAL)}`, negative: true },
        ],
        radToTex(klSq),
      ),
      `${texSegment(a, h)}^2=\\dfrac{${texSegment(k, l)}^2}{1-\\cos^2\\angle ${keyTex}}=${quotientSubstitutionTex([{ tex: radToTex(klSq) }], [radToTex(sinSq)])}=${radToTex(ahSq)},\\quad ${texSegment(a, h)}=${lengthTex(ahSq)}`,
    ];
    const circle = onSide
      ? tr(
          'Проекции {{0}} и {{1}} точки {{2}} лежат на окружности с диаметром {{3}}: из проекции, отличной от {{2}}, отрезок {{3}} виден под прямым углом, а проекция, совпавшая с {{2}}, — его конец. ',
          [displayName(k.name), displayName(l.name), displayName(h.name), segmentTitle(a, h)],
        )
      : tr('Углы {{0}} и {{1}} прямые, поэтому {{2}} и {{3}} лежат на окружности с диаметром {{4}}. ', [
          plain([a, k, h]),
          plain([a, l, h]),
          displayName(k.name),
          displayName(l.name),
          segmentTitle(a, h),
        ]);
    const sines = tr('Она описана около треугольника {{0}}, и по теореме синусов {{1}} = {{2}} · sin∠{{3}}. ', [
      plain([a, k, l]),
      segmentTitle(k, l),
      segmentTitle(a, h),
      plain([k, a, l]),
    ]);
    const angle = !same
      ? tr(
          'Одна из точек {{0}}, {{1}} лежит на луче стороны угла, другая — на продолжении другой стороны за {{2}}, поэтому ∠{{3}} = 180° − ∠{{4}}.',
          [displayName(k.name), displayName(l.name), displayName(a.name), plain([k, a, l]), plain([b, a, c])],
        )
      : pk > 0
        ? tr('Здесь ∠{{0}} = ∠{{1}}.', [plain([k, a, l]), plain([b, a, c])])
        : tr('Здесь ∠{{0}} = ∠{{1}} как вертикальные.', [plain([k, a, l]), plain([b, a, c])]);
    diameter = proof.step(
      tr('Отрезок {{0}} — диаметр окружности', [segmentTitle(a, h)]),
      lines,
      circle + sines + angle,
      [
        polygonCue(named, 'a'),
        segmentCue(a, k, 'b'),
        segmentCue(a, l, 'b'),
        ...(onSide ? [] : [segmentCue(h, k, 'aux'), segmentCue(h, l, 'aux')]),
        segmentCue(k, l, 'aux'),
        segmentCue(a, h, 'result'),
      ],
      { dependsOn: [feet.id] },
    );
  }
  const cues: Cue[] = [polygonCue(named, 'a'), segmentCue(apex, h, 'result'), segmentCue(a, h, 'aux')];
  return {
    steps: combineSteps([ctx.given], [construction, feet, diameter]),
    sq: valueSq,
    foot: h,
    apex,
    cues,
    visible: false,
    finish: (purpose) => [
      closing(ctx, purpose, apex, h, valueSq, {
        lines: [
          `${texSegment(apex, h)}^2=${texSegment(a, apex)}^2-${texSegment(a, h)}^2=${signedSumTex([substitutedTerm(squares.ad), substitutedTerm(ahSq, radFromInt(-1))])}=${radToTex(valueSq)}`,
        ],
        note: tr('Треугольник {{0}} прямоугольный: {{1}} ⊥ {{2}}, а прямая {{3}} лежит в этой плоскости.', [
          plain([a, h, apex]),
          segmentTitle(apex, h),
          `(${planeName})`,
          segmentTitle(a, h),
        ]),
        dependsOn: [diameter.id],
        cues,
      }),
    ],
  };
}

/** The same figure over another proof, a fork of this one: the builders made from it write only there. */
export const withProof = (ctx: SixEdgeContext, proof: SchoolProof): SixEdgeContext => ({ ...ctx, proof });

/**
 * The height of `apex` over the plane of the other three vertices (`face`, in the order the task
 * writes them), by a route that reads it off the edges where one applies, otherwise by the
 * general route. Where several visible routes apply, each is built on a fork of the proof and
 * the one that prints fewest steps is kept. `start` forces the vertex the general route works
 * from — for the tests, which reach by it the feet on different sides of the corner that the
 * ranking never picks.
 */
export function sixEdgeHeight(ctx: SixEdgeContext, apex: Pt, face: readonly Pt[], purpose: HeightPurpose = 'height', start?: Pt): Height {
  const visible = start ? 0 : visibleHeights(ctx, apex, face).length;
  const certified = (builder: Builder): Height => {
    const height = builder();
    certify(apex, face, height);
    return height;
  };
  if (visible === 0) return certified(() => generalHeight(ctx, apex, face, start));
  if (visible === 1) return certified(visibleHeights(ctx, apex, face)[0]);
  const candidates = new Candidates<Argument & { height: Height }>(ctx.proof);
  for (let index = 0; index < visible; index++) {
    candidates.attempt((fork) => {
      const height = certified(visibleHeights(withProof(ctx, fork), apex, face)[index]);
      // The closing steps are made once, here, where the argument is counted; the caller asks for them again.
      const closing = height.finish(purpose);
      return {
        steps: [...height.steps, ...closing],
        answer: '',
        cues: [],
        height: { ...height, finish: (asked) => (asked === purpose ? closing : height.finish(asked)) },
      };
    });
  }
  const best = candidates.best();
  if (!best) throw candidates.refusal!;
  return best.height;
}
