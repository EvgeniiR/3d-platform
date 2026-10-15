import { vEq, vParallel, vSub, vCross, vDot, vIsZero } from '../math/vec3';
import { footOnLine } from '../geometry/section';
import { type Argument, type RouteSpec } from './schoolChoose';
import { planned } from './schoolKinds';
import { solution, planeCue, planeOf, texPlane, combineSteps, segmentTitle, texPoint, texSegment } from './schoolText';
import { getTaskSpec, type Pt, type SolutionStep } from './types';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { angleGivenByFigure, dihedralByFigure } from './schoolRoutes';
import { displayName } from '../math/format';
import { radSign } from '../math/rad';
import { tr } from '../i18n/messages';
import { triangleAngle } from './schoolAngle';

/**
 * The angle between two planes, or the dihedral angle at an edge: the linear angle at one point
 * of the edge, measured from perpendiculars proved by lengths, read off the perpendiculars the
 * figure gives, or the angle the figure's own definition states.
 */

interface Question {
  kind: 'angle-planes' | 'dihedral-edge';
  planes: Pt[][];
  edge: Pt[];
  /** The points whose half-planes the angle is between. */
  first: Pt;
  second: Pt;
  /** The proof that the points of the edge lie in both planes. */
  membership: SolutionStep[];
}

/**
 * The general argument for the linear angle of a dihedral angle: a perpendicular to the edge
 * from a point of each plane, both feet proved from lengths, the second perpendicular carried
 * to the first's foot when they differ. `dihedralByFigure` is tried beside it: where the figure
 * itself gives the perpendiculars at a vertex of the edge, nothing is measured to find a foot.
 */
function linearAngleByFeet(
  proof: SchoolProof,
  kind: 'angle-planes' | 'dihedral-edge',
  planes: Pt[][],
  edge: Pt[],
  first: Pt,
  second: Pt,
  membership: SolutionStep[],
): Argument {
  const direction = vSub(edge[1].position, edge[0].position);
  const candidates = (original: Pt, plane: Pt[]) =>
    proof.points.filter((point) => {
      if (vIsZero(vCross(vSub(point.position, edge[0].position), direction))) return false;
      if (
        kind === 'dihedral-edge' &&
        radSign(
          vDot(vCross(direction, vSub(point.position, edge[0].position)), vCross(direction, vSub(original.position, edge[0].position))),
        ) <= 0
      )
        return false;
      return proof.planeMembership(point, plane) !== null;
    });
  const originalFeet = [
    footOnLine(first.position, edge[0].position, edge[1].position),
    footOnLine(second.position, edge[0].position, edge[1].position),
  ];
  const obtuse =
    kind === 'angle-planes' &&
    originalFeet[0] &&
    originalFeet[1] &&
    radSign(vDot(vSub(first.position, originalFeet[0]), vSub(second.position, originalFeet[1]))) < 0;
  if (!originalFeet[0] || !originalFeet[1] || !vEq(originalFeet[0], originalFeet[1]) || obtuse) {
    let chosen = false;
    for (const a of candidates(first, planes[0]))
      for (const b of candidates(second, planes[1])) {
        if (chosen) continue;
        const fa = footOnLine(a.position, edge[0].position, edge[1].position),
          fb = footOnLine(b.position, edge[0].position, edge[1].position);
        if (!fa || !fb || !vEq(fa, fb)) continue;
        if (kind === 'angle-planes' && radSign(vDot(vSub(a.position, fa), vSub(b.position, fb))) < 0) continue;
        membership = combineSteps(membership, proof.planeMembership(a, planes[0]) ?? [], proof.planeMembership(b, planes[1]) ?? []);
        first = a;
        second = b;
        chosen = true;
      }
  }
  const p = proof.footLine(first, edge[0], edge[1]),
    q = proof.footLine(second, edge[0], edge[1]);
  const translated = proof.translate(p.foot, q.foot, second, 'K');
  const transfer = proof.translationStep(p.foot, q.foot, second, translated);
  const angle = triangleAngle(proof, p.foot, first, translated, kind === 'angle-planes');
  /*
   * The sentence says what this solution did, not what the construction can involve.
   *
   * Most of the time the two perpendiculars already meet the edge at one point and
   * `translationStep` returned nothing; a sentence about carrying one of them across
   * then describes a construction the class never saw. And the non-obtuse choice
   * belongs to the angle between planes alone: an oriented dihedral angle at an edge
   * keeps the angle of the half-planes it was given, obtuse included, which is exactly
   * the 109°28′ that `school-octahedron-obtuse-dihedral` answers with.
   */
  const drawn =
    transfer.length > 0
      ? tr('В каждой плоскости проводим перпендикуляр к общему ребру и параллельным перенесением совмещаем их основания.')
      : tr('В каждой плоскости проводим перпендикуляр к общему ребру из одной его точки.');
  const chosen =
    kind === 'angle-planes'
      ? tr(' Угол между плоскостями — не больший из двух смежных линейных углов.')
      : tr(' Он и есть двугранный угол между заданными полуплоскостями: смежным его не заменяют, даже если он тупой.');
  const common =
    kind === 'angle-planes'
      ? tr('{{0}} — линия пересечения плоскостей: обе содержат точки {{1}} и {{2}}. ', [
          segmentTitle(edge[0], edge[1]),
          displayName(edge[0].name),
          displayName(edge[1].name),
        ])
      : '';
  const linear = proof.step(
    tr('Линейный угол двугранного угла'),
    [
      ...(kind === 'angle-planes'
        ? [`(${texPlane(proof, planes[0])})\\cap (${texPlane(proof, planes[1])})=${texSegment(edge[0], edge[1])}`]
        : []),
      `${texSegment(p.foot, first)}\\perp ${texSegment(edge[0], edge[1])},\\qquad ${texSegment(p.foot, translated)}\\perp ${texSegment(edge[0], edge[1])}`,
      `${angle.supplementary ? '\\theta' : '\\varphi'}=\\angle ${texPoint(first)}${texPoint(p.foot)}${texPoint(translated)}`,
    ],
    tr('{{0}}{{1}} Угол этих перпендикуляров — линейный угол двугранного угла.{{2}}', [common, drawn, chosen]),
    [planeCue(proof, planes[0], 'a'), planeCue(proof, planes[1], 'b'), ...angle.cues],
  );
  return {
    steps: combineSteps(
      membership,
      p.positionSteps ?? [],
      p.steps,
      q.positionSteps ?? [],
      q.steps,
      transfer,
      angle.setupSteps ?? [],
      [linear],
      angle.steps,
    ),
    answer: angle.answer,
    cues: angle.cues,
  };
}

const feet: RouteSpec<Question> = {
  id: 'dihedral.feet',
  build: ({ kind, planes, edge, first, second, membership }, proof) =>
    linearAngleByFeet(proof, kind, planes, edge, first, second, membership),
};
const byFigure: RouteSpec<Question> = {
  id: 'dihedral.by-figure',
  build: ({ kind, planes, edge, first, second, membership }, proof) =>
    dihedralByFigure(proof, { kind, planes, edge, sides: [first, second], membership }),
};
const givenByFigure: RouteSpec<Question> = {
  id: 'dihedral.given-by-figure',
  build: ({ kind, planes, edge, first, second }, proof) =>
    angleGivenByFigure(
      proof,
      kind === 'angle-planes' ? { kind: 'planes', planes: [planes[0], planes[1]] } : { kind: 'dihedral', edge, sides: [first, second] },
    ),
};

export const dihedralSolver = planned<Question, Argument>({
  kinds: ['angle-planes', 'dihedral-edge'],
  question: (kind, input, proof) => {
    const s = input.slots;
    let edge: Pt[], first: Pt, second: Pt, planes: Pt[][];
    let membership: SolutionStep[] = [];
    if (kind === 'dihedral-edge') {
      edge = s.edge;
      first = s.p1[0];
      second = s.p2[0];
      planes = [
        [...edge, first],
        [...edge, second],
      ];
    } else {
      planes = [s.plane1, s.plane2];
      const p = planeOf(planes[0]),
        q = planeOf(planes[1]);
      if (vParallel(p.normal, q.normal)) {
        // A zero angle still needs a school derivation, so retain the explicit limit.
        throw new SchoolProofError(
          tr(
            'Для параллельных или совпадающих плоскостей используйте координатно-векторный метод: геометрическое доказательство их параллельности пока не построено.',
          ),
        );
      }
      const common = proof.points.filter(
        (point) => proof.planeMembership(point, planes[0]) !== null && proof.planeMembership(point, planes[1]) !== null,
      );
      if (common.length < 2)
        throw new SchoolProofError(
          tr(
            'Для линейного угла нужны две заданные точки линии пересечения плоскостей. Постройте их в сцене или выберите координатно-векторный метод.',
          ),
        );
      edge = [common[0], common.find((point) => !vEq(point.position, common[0].position))!];
      if (!edge[1]) throw new SchoolProofError(tr('Не удалось задать линию пересечения плоскостей двумя различными точками.'));
      membership = combineSteps(
        ...edge.flatMap((point) => [proof.planeMembership(point, planes[0]) ?? [], proof.planeMembership(point, planes[1]) ?? []]),
      );
      first = planes[0].find((point) => !vParallel(vSub(point.position, edge[0].position), vSub(edge[1].position, edge[0].position)))!;
      second = planes[1].find((point) => !vParallel(vSub(point.position, edge[0].position), vSub(edge[1].position, edge[0].position)))!;
    }
    planeOf(planes[0]);
    planeOf(planes[1]);
    return { kind: kind as Question['kind'], planes, edge, first, second, membership };
  },
  cases: [{ id: 'general', when: () => true, plan: { cheapest: [feet, byFigure, givenByFigure] } }],
  conclude: (kind, _q, result) => solution(getTaskSpec(kind).title, result.steps, result.answer, result.cues),
});
