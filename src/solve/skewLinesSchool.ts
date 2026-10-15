import { footOnLine, planeFromPoints } from '../geometry/section';
import { type Argument, type RouteSpec } from './schoolChoose';
import { planned } from './schoolKinds';
import { solution, planeCue, texPlane, combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { getTaskSpec, type Pt, type SolutionStep } from './types';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { displayName, lengthAnswer, rootValue } from '../math/format';
import { distanceBetweenSkewLines } from './schoolRoutes';
import { distanceByPerpendicularPlane } from './skewProjection';
import { lineAngle, parallelProof } from './schoolAngle';
import { lineRelation } from './schoolParallel';
import { projection } from './schoolProjection';
import { radDiv, radFromInt, radIsZero, radMul, radSub } from '../math/rad';
import { skewVolumeSteps, volume } from './schoolVolume';
import { tr } from '../i18n/messages';
import { vCross, vDot, vEq, vIsZero, vParallel, vSub } from '../math/vec3';

/**
 * The distance between two lines: parallel lines (the distance from a point of one to the other),
 * lines in one plane (zero), the volume method (`6V = AB·CD·d·sin φ`), and for skew lines in the
 * general case four arguments that compete by length: the common perpendicular in a plane
 * section, a plane through one line parallel to the other, a segment of the figure parallel to
 * one line, and the plane perpendicular to one line.
 */

interface Question {
  l1: Pt[];
  l2: Pt[];
  a: Pt;
  b: Pt;
  c: Pt;
  d: Pt;
  parallel: boolean;
  coplanar: boolean;
}

const parallelLines: RouteSpec<Question> = {
  id: 'skew.parallel',
  build: ({ l1, l2, a, b, c, d }, proof, ctx) => {
    if (ctx.method === 'volume')
      throw new SchoolProofError(
        tr(
          'Прямые параллельны: тетраэдр на них вырождается, и тождество 6V = AB·CD·d·sinφ не определяет расстояние. Расстояние между параллельными прямыми находит геометрический метод.',
        ),
      );
    const foot = proof.footLine(c, a, b);
    const step = proof.step(
      tr('Параллельные прямые'),
      [`d=${texSegment(c, foot.foot)}=${rootValue(foot.height.sq).tex}`],
      tr('Расстояние между параллельными прямыми равно расстоянию от любой точки одной прямой до другой.'),
      [segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), segmentCue(c, foot.foot, 'result')],
    );
    // The figure's own parallel is one step; the cosine-rule chain that proved φ = 0 from
    // three lengths is what `parallelProof` falls back to only when it has to.
    let parallel: SolutionStep[];
    try {
      parallel = parallelProof(proof, a, b, c, d);
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
      parallel = lineAngle(proof, l1, l2).steps;
    }
    return { steps: combineSteps(parallel, foot.steps, [step]), answer: `d = ${lengthAnswer(rootValue(foot.height.sq))}`, cues: step.cues };
  },
};

const intersecting: RouteSpec<Question> = {
  id: 'skew.coplanar',
  build: ({ a, b, c, d }, proof) => {
    /*
     * The non-parallel case above has already been taken, so nothing here needs the angle
     * between the lines — and it used to be derived in full, a dozen steps of cosine rule
     * whose result the conclusion never reads. What the answer rests on is that the four
     * points are coplanar, which the degenerate tetrahedron states in one step.
     */
    /*
     * Coplanarity, proved once. Going through `volume` said it three times over — the
     * fourth point is in the plane of the other three, therefore the height is zero,
     * therefore the volume is zero, therefore the distance is zero — where the first of
     * those sentences is already the whole of the argument.
     */
    let coplanarSteps: SolutionStep[] | undefined;
    for (const [point, plane] of [
      [d, [a, b, c]],
      [c, [a, b, d]],
      [b, [a, c, d]],
      [a, [b, c, d]],
    ] as [Pt, Pt[]][]) {
      if (!planeFromPoints(plane[0].position, plane[1].position, plane[2].position)) continue;
      const membership = proof.planeMembership(point, plane);
      if (!membership) continue;
      if (!coplanarSteps || membership.length < coplanarSteps.length) coplanarSteps = membership;
    }
    const tetra = coplanarSteps ? { steps: coplanarSteps } : volume(proof, [a, b, c, d]);
    const step = proof.step(
      tr('Пересекающиеся прямые'),
      ['d=0'],
      tr(
        'Нулевой объём тетраэдра на четырёх точках означает, что все они лежат в одной плоскости. Прямые этой плоскости не параллельны, поэтому пересекаются, и расстояние между ними равно нулю.',
      ),
      [segmentCue(a, b, 'a'), segmentCue(c, d, 'b')],
    );
    return { steps: combineSteps(tetra.steps, [step]), answer: 'd = 0', cues: step.cues };
  },
};

/*
 * The feet of the perpendiculars from the two ends of one line to the other coincide: the
 * lines lie in the plane perpendicular to the second one through that foot, and the common
 * perpendicular is the height of a plane triangle. Either line may be the one the feet are
 * dropped on; each reading is a route of its own.
 */
function commonPerpendicular(proof: SchoolProof, [u, v, p, q]: Pt[]): Argument | null {
  const fp = footOnLine(p.position, u.position, v.position),
    fq = footOnLine(q.position, u.position, v.position);
  if (!fp || !fq || !vEq(fp, fq)) return null;
  const firstHeight = proof.footLine(p, u, v),
    secondHeight = proof.footLine(q, u, v),
    common = proof.footLine(firstHeight.foot, p, q);
  const step = proof.step(
    tr('Общий перпендикуляр в плоском сечении'),
    [
      `${texSegment(p, firstHeight.foot)}\\perp ${texSegment(u, v)},\\qquad ${texSegment(q, firstHeight.foot)}\\perp ${texSegment(u, v)}`,
      `${texSegment(firstHeight.foot, common.foot)}\\perp ${texSegment(p, q)},\\qquad d=${rootValue(common.height.sq).tex}`,
    ],
    tr(
      'Два доказанных перпендикуляра с общим основанием задают плоскость, перпендикулярную первой прямой. Вторая прямая лежит в этой плоскости. Высота из общего основания ко второй прямой лежит в той же плоскости, поэтому перпендикулярна обеим исходным прямым.',
    ),
    [
      segmentCue(u, v, 'a'),
      segmentCue(p, q, 'b'),
      segmentCue(firstHeight.foot, common.foot, 'result'),
      { kind: 'polygon', points: [firstHeight.foot.position, p.position, q.position], color: 'aux' },
    ],
  );
  return {
    steps: combineSteps(
      firstHeight.positionSteps ?? [],
      firstHeight.steps,
      secondHeight.positionSteps ?? [],
      secondHeight.steps,
      common.steps,
      [step],
    ),
    answer: `d = ${lengthAnswer(rootValue(common.height.sq))}`,
    cues: step.cues,
  };
}

const skewVolumeIdentity: RouteSpec<Question> = {
  id: 'skew.volume-identity',
  build: ({ l1, l2, a, b, c, d }, proof) => {
    /*
     * The angle is the one between the lines the task names, asked of that pair rather
     * than of the carried segment. They are equal by construction, but only the original
     * question reaches the perpendicularity a figure hands over: `AB ⊥ (CHD)` answers
     * `φ = 90°` in one step, where the carried segment ends on a constructed point and
     * leaves the metric chain — two median formulas, Stewart and the cosine rule — to
     * arrive at the same zero five steps later.
     */
    const transferred = proof.translate(a, c, d, 'K');
    const transfer = proof.translationStep(a, c, d, transferred);
    const v = volume(proof, [a, b, c, d]),
      angle = lineAngle(proof, l1, l2),
      ab = proof.length(a, b),
      cd = proof.length(c, d);
    if (!angle.cosSq) throw new SchoolProofError(tr('Тригонометрическое отношение не выражается точно.'));
    const sinSq = radSub(radFromInt(1), angle.cosSq);
    const squared = radDiv(radMul(radFromInt(36), v.sq), radMul(radMul(ab.sq, cd.sq), sinSq));
    if (!squared) throw new SchoolProofError(tr('Метод объёмов требует непараллельные прямые.'));
    const identity = skewVolumeSteps(proof, [a, b], [c, d], transferred, v.sq, sinSq, ab.sq, cd.sq, squared);
    /*
     * The carrying step stands before the angle that rests on it, and says more than the
     * parallel that angle may have realised on the very same segment: where `lineAngle`
     * picked this parallel out of the figure, its sentence is dropped rather than printed
     * beside the one that also states the equality the identity substitutes.
     */
    const carried = new Set(
      [
        [a, transferred],
        [transferred, a],
      ].flatMap(([p, q]) => [lineRelation(p, q, c, d), lineRelation(p, q, d, c)]),
    );
    const angleSteps = angle.steps.filter((step) => !(step.lines.length === 1 && carried.has(step.lines[0])));
    const strategy = proof.step(
      tr('Идея метода объёмов'),
      [`V=V_{${[a, b, c, d].map(texPoint).join('')}}`],
      tr(
        'Найдём объём тетраэдра {{0}} независимо от искомого расстояния. Затем через {{1}} проведём плоскость, параллельную {{2}}, и перенесём в неё равный объём. Высота нового тетраэдра будет равна искомому расстоянию.',
        [[a, b, c, d].map((p) => displayName(p.name)).join(''), segmentTitle(a, b), segmentTitle(c, d)],
      ),
      [segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), segmentCue(a, c), segmentCue(a, d), segmentCue(b, c), segmentCue(b, d)],
    );
    return {
      steps: combineSteps([strategy], v.steps, transfer, angleSteps, ab.steps, cd.steps, identity.steps),
      answer: `d = ${lengthAnswer(rootValue(squared))}`,
      cues: identity.cues,
    };
  },
};

const commonPerpendicularRoute = (id: string, reversed: boolean): RouteSpec<Question> => ({
  id,
  build: ({ a, b, c, d }, proof) => commonPerpendicular(proof, reversed ? [c, d, a, b] : [a, b, c, d]),
});
const parallelPlane: RouteSpec<Question> = {
  id: 'skew.parallel-plane',
  build: ({ a, b, c, d }, proof) => {
    const translated = proof.translate(a, c, d, 'K'),
      transfer = proof.translationStep(a, c, d, translated);
    const base = [a, b, translated],
      height = projection(proof, c, base);
    const step = proof.step(
      tr('Плоскость, параллельная второй прямой'),
      [`${texSegment(c, d)}\\parallel (${texPlane(proof, base)}),\\qquad d=${rootValue(height.height.sq).tex}`],
      tr(
        'Плоскость содержит первую прямую и прямую, параллельную второй. Проекция второй прямой пересекает первую, поскольку их направления не параллельны. Через точку пересечения проходит общий перпендикуляр исходных прямых. Его длина равна расстоянию от второй прямой до построенной плоскости.',
      ),
      [planeCue(proof, base), segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), segmentCue(c, height.point, 'result')],
    );
    return {
      steps: combineSteps(transfer, height.steps, [step]),
      answer: `d = ${lengthAnswer(rootValue(height.height.sq))}`,
      cues: step.cues,
    };
  },
};
const segmentParallel: RouteSpec<Question> = {
  id: 'skew.segment-parallel',
  build: ({ a, b, c, d }, proof) => distanceBetweenSkewLines(proof, [a, b], [c, d]),
};
const perpendicularPlane: RouteSpec<Question> = {
  id: 'skew.perpendicular-plane',
  build: ({ a, b, c, d }, proof) => distanceByPerpendicularPlane(proof, [a, b], [c, d]),
};

export const skewLinesSolver = planned<Question, Argument>({
  kinds: ['distance-skew-lines'],
  question: (_kind, input) => {
    const [a, b] = input.slots.l1,
      [c, d] = input.slots.l2;
    const first = vSub(b.position, a.position),
      second = vSub(d.position, c.position);
    if (vIsZero(first) || vIsZero(second)) throw new SchoolProofError(tr('Точки прямой совпадают.'));
    return {
      l1: input.slots.l1,
      l2: input.slots.l2,
      a,
      b,
      c,
      d,
      parallel: vParallel(first, second),
      coplanar: radIsZero(vDot(vCross(first, second), vSub(c.position, a.position))),
    };
  },
  cases: [
    { id: 'parallel', when: (q) => q.parallel, plan: { first: [parallelLines] } },
    { id: 'coplanar', when: (q) => q.coplanar, plan: { first: [intersecting] } },
    { id: 'volume', when: (_q, ctx) => ctx.method === 'volume', plan: { first: [skewVolumeIdentity] } },
    // The common perpendicular in a plane section competes with the general routes and wins a tie.
    {
      id: 'general',
      when: () => true,
      plan: {
        cheapest: [
          commonPerpendicularRoute('skew.common-perpendicular', false),
          commonPerpendicularRoute('skew.common-perpendicular-reversed', true),
          parallelPlane,
          segmentParallel,
          perpendicularPlane,
        ],
      },
    },
  ],
  conclude: (kind, _q, result) => solution(getTaskSpec(kind).title, result.steps, result.answer, result.cues),
});
