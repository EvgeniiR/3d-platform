import { vDot, vSub, vEq } from '../math/vec3';
import { angleByPerpendicularPlane, angleGivenByFigure, angleThroughNormal } from './schoolRoutes';
import { type Argument, type RouteSpec } from './schoolChoose';
import { planned } from './schoolKinds';
import {
  solution,
  planeCue,
  planeOf,
  polygonPlain,
  texPlane,
  combineSteps,
  segmentCue,
  segmentTitle,
  texPoint,
  texSegment,
} from './schoolText';
import { getTaskSpec, type Pt, type Cue, type SolutionStep, type SolveInput } from './types';

import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { VOLUME_ANGLE_ROUTES, angleByVolume } from './schoolVolume';
import { angleFromValue, divideRoots, tangentLines, tangentNote } from './helpers';
import { claimProof } from './parallelProof';
import { displayName, preferredAngle, rootValue } from '../math/format';
import { printedShape } from './schoolFinish';
import { projection } from './schoolProjection';
import { radEq, radIsZero } from '../math/rad';
import { tr } from '../i18n/messages';

/**
 * The angle of a line with a plane: the right triangle of the line, its projection and the
 * perpendicular; shorter arguments through a perpendicular of the figure or a plane of it; the
 * parallel line, whose angle is zero. The volume method finds it as `sin φ = d : PQ`.
 */

interface Question {
  line: Pt[];
  plane: Pt[];
  input: SolveInput;
}

/**
 * The general argument for the angle of a line with a plane: the line is carried to meet the
 * plane at a vertex when it does not, the foot of the perpendicular from its far end is
 * proved, and the angle is read in the right triangle that foot makes. The shorter arguments
 * of `schoolRoutes.ts` are tried beside it (`cheapestArgument`).
 */
function lineAndPlaneAngle(proof: SchoolProof, line: Pt[], base: Pt[]): Argument {
  let [a, b] = line;
  const plane = planeOf(base);
  let setup: SolutionStep[] = [];
  if (base.some((p) => p.id === b.id)) [a, b] = [b, a];
  if (!base.some((p) => p.id === a.id)) {
    const origin = base[0],
      translated = proof.translate(origin, a, b, 'K');
    setup = proof.translationStep(origin, a, b, translated);
    a = origin;
    b = translated;
  }
  const height = projection(proof, b, base);
  // Both points are in the plane (the carried end by membership): the line lies in it. The angle is 0° and no projection, length or sine is measured.
  if (radIsZero(height.height.sq)) {
    const cues: Cue[] = [planeCue(proof, base), segmentCue(a, b, 'a')];
    const lies = proof.step(
      tr('Прямая {{0}} лежит в плоскости {{1}}', [segmentTitle(a, b), polygonPlain(proof, base)]),
      [`${texPoint(a)},${texPoint(b)}\\in(${texPlane(proof, base)})`, '\\varphi=0^\\circ'],
      tr('Точки {{0}} и {{1}} лежат в плоскости {{2}}, поэтому прямая {{3}} лежит в этой плоскости, и угол между ними равен 0°.', [
        displayName(a.name),
        displayName(b.name),
        polygonPlain(proof, base),
        segmentTitle(a, b),
      ]),
      cues,
    );
    return { steps: combineSteps(setup, height.steps, [lies]), answer: '\\varphi = 0^\\circ', cues };
  }
  const length = proof.length(a, b);
  const sine = divideRoots(rootValue(height.height.sq), rootValue(length.sq));
  const cues: Cue[] = [planeCue(proof, base), segmentCue(a, b, 'a'), segmentCue(a, height.point), segmentCue(b, height.point, 'result')];
  if (!vEq(a.position, height.point.position))
    cues.push({ kind: 'angle', at: a.position, toward1: b.position, toward2: height.point.position, color: 'result', label: 'φ' });
  /*
   * The ratio of the two lengths, where writing it out is worth a reading.
   *
   * A length that prints as a fraction of its own would leave a fraction inside a
   * fraction — two bars stacked over one another, which is not how the quotient is
   * written on a board — and a ratio that already coincides with the answer has nothing
   * to show between the letters and it.
   */
  const opposite = rootValue(height.height.sq),
    hypotenuse = rootValue(length.sq);
  const ratio = `\\dfrac{${opposite.tex}}{${hypotenuse.tex}}`;
  const written = [opposite.tex, hypotenuse.tex].every((part) => !part.includes('\\dfrac')) && ratio !== sine.tex;
  const perpendicular = radEq(height.height.sq, length.sq);
  /*
   * The angle is named before it is measured: the perpendicular from the far end, its foot
   * (the projection of the line is the segment from `a` to that foot), and the angle at `a` of
   * the right triangle they close. A line translated to a vertex is first tied to the given
   * one, because the question asks about the given line.
   */
  const triangleName = `${displayName(a.name)}${displayName(b.name)}${displayName(height.point.name)}`;
  const identification = tr(
    '{{0}} ⊥ ({{1}}), поэтому {{2}} — проекция прямой {{3}} на плоскость, и угол между прямой и плоскостью равен углу {{4}}. ',
    [
      segmentTitle(b, height.point),
      polygonPlain(proof, base),
      segmentTitle(a, height.point),
      segmentTitle(a, b),
      `${displayName(b.name)}${displayName(a.name)}${displayName(height.point.name)}`,
    ],
  );
  const step = proof.step(
    tr('Угол прямой с её проекцией'),
    perpendicular
      ? [`\\sin\\varphi=\\dfrac{${texSegment(b, height.point)}}{${texSegment(a, b)}}${written ? `=${ratio}` : ''}=${sine.tex}`]
      : [
          `${texSegment(b, height.point)}\\perp (${texPlane(proof, base)})`,
          `\\varphi=\\angle ${texPoint(b)}${texPoint(a)}${texPoint(height.point)}`,
          `\\sin\\varphi=\\dfrac{${texSegment(b, height.point)}}{${texSegment(a, b)}}${written ? `=${ratio}` : ''}=${sine.tex}`,
          ...tangentLines('arcsin', sine),
        ],
    perpendicular
      ? tr('Проекция прямой выродилась в точку: прямая перпендикулярна плоскости, угол равен 90°.')
      : (setup.length
          ? tr('{{0}} ∥ {{1}}, поэтому искомый угол — угол прямой {{0}} с плоскостью. ', [
              segmentTitle(a, b),
              segmentTitle(line[0], line[1]),
            ])
          : '') +
          identification +
          tr('В прямоугольном треугольнике {{0}}: sin φ = {{1}} : {{2}}.', [
            triangleName,
            segmentTitle(b, height.point),
            segmentTitle(a, b),
          ]) +
          tangentNote('arcsin', sine),
    cues,
  );
  void plane;
  // The perpendicular comes first: the length of the line is read from the right triangle it closes.
  const viaSine: Argument = {
    steps: combineSteps(setup, height.steps, length.steps, [step]),
    answer: `\\varphi = ${angleFromValue('arcsin', sine).tex}`,
    cues,
  };
  /*
   * An answer written with arctg (`preferredAngle`) is argued by the tangent of the same right
   * triangle when its legs are shorter to find than the hypotenuse: the projection `AH` and the
   * perpendicular `BH` give tg φ = BH : AH with no length of the line itself. The sine route,
   * closed by `tangentLines`, stays when it prints fewer steps.
   */
  if (perpendicular || !sine.exact || preferredAngle('arcsin', sine.exact).fn !== 'arctg') return viaSine;
  // The tangent route is built on a fork: if it does not print fewer steps, the lengths it proved and the letters it took are not left in the proof.
  const fork = proof.fork();
  try {
    const adjacent = fork.length(a, height.point);
    const rise = rootValue(height.height.sq),
      run = rootValue(adjacent.sq);
    const tangent = divideRoots(rise, run);
    const tangentRatio = `\\dfrac{${rise.tex}}{${run.tex}}`;
    const tangentWritten = [rise.tex, run.tex].every((part) => !part.includes('\\dfrac')) && tangentRatio !== tangent.tex;
    const tangentStep = fork.step(
      tr('Угол прямой с её проекцией'),
      [
        `${texSegment(b, height.point)}\\perp (${texPlane(fork, base)})`,
        `\\varphi=\\angle ${texPoint(b)}${texPoint(a)}${texPoint(height.point)}`,
        `\\operatorname{tg}\\varphi=\\dfrac{${texSegment(b, height.point)}}{${texSegment(a, height.point)}}${tangentWritten ? `=${tangentRatio}` : ''}=${tangent.tex}`,
      ],
      (setup.length
        ? tr('{{0}} ∥ {{1}}, поэтому искомый угол — угол прямой {{0}} с плоскостью. ', [segmentTitle(a, b), segmentTitle(line[0], line[1])])
        : '') +
        identification +
        tr('В прямоугольном треугольнике {{0}}: tg φ = {{1}} : {{2}}.', [
          triangleName,
          segmentTitle(b, height.point),
          segmentTitle(a, height.point),
        ]),
      cues,
    );
    const viaTangent: Argument = { steps: combineSteps(setup, height.steps, adjacent.steps, [tangentStep]), answer: viaSine.answer, cues };
    const tangentCost = printedShape(proof, viaTangent.steps),
      sineCost = printedShape(proof, viaSine.steps);
    const shorter =
      tangentCost.steps < sineCost.steps || (tangentCost.steps === sineCost.steps && tangentCost.constructed <= sineCost.constructed);
    if (!shorter) return viaSine;
    proof.adopt(fork);
    return viaTangent;
  } catch (error) {
    if (!(error instanceof SchoolProofError)) throw error;
    return viaSine;
  }
}

/**
 * A line parallel to the plane (and not in it) makes the angle 0°, and the parallelism is what
 * the school proof of the claim «the line is parallel to the plane» establishes
 * (`parallelProof.ts`): the line of a face of the figure, a parallel to a line of the plane, a
 * midline. It replaces the carrying and measuring of the general argument, which for such a line
 * ends in a segment lying in the plane.
 */
function lineParallelToPlane(proof: SchoolProof, input: SolveInput, line: Pt[], base: Pt[]): Argument | null {
  const plane = planeOf(base);
  if (
    !radIsZero(vDot(vSub(line[1].position, line[0].position), plane.normal)) ||
    radIsZero(vDot(vSub(line[0].position, plane.point), plane.normal))
  )
    return null;
  const claim = claimProof('prove-line-plane-parallel', proof, input).solution;
  const cues: Cue[] = [planeCue(proof, base), segmentCue(line[0], line[1], 'a')];
  const conclusion = proof.step(
    tr('Угол прямой, параллельной плоскости'),
    ['\\varphi=0^\\circ'],
    tr('Прямая {{0}} параллельна плоскости {{1}}: у них нет общих точек. Угол между параллельными прямой и плоскостью равен 0°.', [
      segmentTitle(line[0], line[1]),
      polygonPlain(proof, base),
    ]),
    cues,
  );
  return { steps: combineSteps(claim.steps, [conclusion]), answer: '\\varphi = 0^\\circ', cues };
}

const rightTriangle: RouteSpec<Question> = {
  id: 'line-plane.right-triangle',
  build: ({ line, plane }, proof) => lineAndPlaneAngle(proof, line, plane),
};
const parallel: RouteSpec<Question> = {
  id: 'line-plane.parallel',
  build: ({ line, plane, input }, proof) => lineParallelToPlane(proof, input, line, plane),
};
const normal: RouteSpec<Question> = {
  id: 'line-plane.normal',
  build: ({ line, plane }, proof) => angleThroughNormal(proof, [line[0], line[1]], plane),
};
const perpendicularPlane: RouteSpec<Question> = {
  id: 'line-plane.perpendicular-plane',
  build: ({ line, plane }, proof) => angleByPerpendicularPlane(proof, [line[0], line[1]], plane),
};
const givenByFigure: RouteSpec<Question> = {
  id: 'line-plane.given-by-figure',
  build: ({ line, plane }, proof) => angleGivenByFigure(proof, { kind: 'line-plane', line, plane }),
};
// The volume method has its own attempts, built where the line meets the plane (`angleByVolume`).
const byVolume: RouteSpec<Question> = {
  id: 'line-plane.volume',
  build: ({ line, plane }, proof, ctx) => angleByVolume(proof, ctx, line, plane),
};

export const angleLinePlaneSolver = planned<Question, Argument>({
  kinds: ['angle-line-plane'],
  question: (_kind, input) => ({ line: input.slots.line, plane: input.slots.plane, input }),
  cases: [
    { id: 'volume', when: (_q, ctx) => ctx.method === 'volume', plan: { first: [byVolume] } },
    { id: 'general', when: () => true, plan: { cheapest: [rightTriangle, parallel, normal, perpendicularPlane, givenByFigure] } },
  ],
  conclude: (kind, _q, result) => solution(getTaskSpec(kind).title, result.steps, result.answer, result.cues),
  insideRoutes: VOLUME_ANGLE_ROUTES,
});
