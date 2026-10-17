import { tr } from '../i18n/messages';
import { displayName, lengthAnswer, radToTex, rootValue } from '../math/format';
import { RAD_ONE, radCmp, radDiv, radIsZero, radSign, radToNumber } from '../math/rad';
import { type V3, vDot, vLenSq, vSub } from '../math/vec3';
import { type ExactOrApprox, divideRoots, ratioAnswerTex } from './helpers';
import { meetingRatio } from './meetingRatioSchool';
import { projectionRatio } from './projectionRatioSchool';
import { type RouteSpec, onFork, tryOnFork } from './schoolChoose';
import { type KindSolver, planned } from './schoolKinds';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { threePerpendicularDistance } from './schoolProjection';
import { solution, combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { triangleArea } from './schoolArea';
import { volume } from './schoolVolume';
import { getTaskSpec, type Solution, type SolveInput } from './types';

/**
 * The tasks that ask for one measure of the figure: the length of a segment, the ratio of two,
 * the distance from a point to a line, the area of a triangle, the volume of a tetrahedron.
 */

type Slots = SolveInput['slots'];

const segmentLength: KindSolver = {
  kinds: ['segment-length'],
  solve(kind, input, proof) {
    const s = input.slots;
    const [a, b] = s.segment,
      fact = proof.length(a, b),
      cues = [segmentCue(a, b, 'result')];
    // A length the steps above end on is not stated a second time; one the figure gives outright has no step before it.
    const conclusion =
      fact.steps.length > 0
        ? []
        : [
            proof.step(
              tr('Длина отрезка {{0}}', [segmentTitle(a, b)]),
              [`${texSegment(a, b)}=${rootValue(fact.sq).tex}`],
              tr('Длина отрезка найдена из условия и доказанных выше равенств и подобий.'),
              cues,
            ),
          ];
    return solution(
      getTaskSpec(kind).title,
      combineSteps(fact.steps, conclusion),
      `${texSegment(a, b)} = ${lengthAnswer(rootValue(fact.sq))}`,
      cues,
    );
  },
};

const segmentRatio: KindSolver = {
  kinds: ['segment-ratio'],
  solve(kind, input, proof) {
    const s = input.slots;
    const [p, q] = s.s1,
      [c, m] = s.s2;
    // The lengths come first; a ratio over a point a construction built has no length the figure gives, and the textbook argues it in a plane.
    // Each way is tried on a fork of the proof, so the one that fails leaves no letter or fact behind. They stay in this order rather than
    // competing by length: the last answers with a solution of its own (selectable routes), not with an argument.
    const byLengths = (proof: SchoolProof): Solution => {
      const one = proof.length(p, q),
        two = proof.length(c, m);
      const value = divideRoots(rootValue(one.sq), rootValue(two.sq)),
        cues = [segmentCue(p, q, 'a'), segmentCue(c, m, 'b')];
      const conclusion = proof.step(
        tr('Отношение длин'),
        [`\\dfrac{${texSegment(p, q)}}{${texSegment(c, m)}}=\\dfrac{${rootValue(one.sq).tex}}{${rootValue(two.sq).tex}}=${value.tex}`],
        tr('Обе длины найдены выше; отношение — их частное.'),
        cues,
      );
      return solution(
        getTaskSpec(kind).title,
        combineSteps(one.steps, two.steps, [conclusion]),
        ratioAnswerTex(texSegment(p, q), texSegment(c, m), value),
        cues,
      );
    };
    const byMeeting = (proof: SchoolProof): Solution => {
      const meeting = meetingRatio(proof, input, [p, q], [c, m]);
      const value: ExactOrApprox = { exact: meeting.value, tex: radToTex(meeting.value), approx: radToNumber(meeting.value) };
      return solution(getTaskSpec(kind).title, meeting.steps, ratioAnswerTex(texSegment(p, q), texSegment(c, m), value), meeting.cues);
    };
    try {
      return onFork(proof, byLengths);
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
      try {
        return onFork(proof, byMeeting);
      } catch (refusal) {
        if (!(refusal instanceof SchoolProofError)) throw refusal;
        // Two parallel segments on lines a construction built: the textbook projects one onto the other's face (§8 пр. 5).
        const projected = tryOnFork(proof, (fork) => projectionRatio(fork, input, [p, q], [c, m]));
        if (projected) return projected;
        throw error;
      }
    }
  },
};

const triangleAreaSolver: KindSolver = {
  kinds: ['triangle-area'],
  solve(kind, input, proof) {
    const s = input.slots;
    const result = triangleArea(proof, s.tri);
    return solution(getTaskSpec(kind).title, result.steps, `S = ${lengthAnswer(rootValue(result.sq))}`, result.cues);
  },
};

const tetrahedronVolume: KindSolver = {
  kinds: ['tetrahedron-volume'],
  solve(kind, input, proof) {
    const s = input.slots;
    const result = volume(proof, s.tetra);
    return solution(getTaskSpec(kind).title, result.steps, `V = ${lengthAnswer(rootValue(result.sq))}`, result.cues);
  },
};

type Foot = ReturnType<SchoolProof['footLine']>;
const threePerpendiculars: RouteSpec<Slots, Foot> = {
  id: 'point-line.three-perpendiculars',
  build: (s, proof) => threePerpendicularDistance(proof, s.point[0], s.line[0], s.line[1]),
};
const footOfPerpendicular: RouteSpec<Slots, Foot> = {
  id: 'point-line.foot',
  build: (s, proof) => proof.footLine(s.point[0], s.line[0], s.line[1]),
};

const pointLine = planned<Slots, Foot>({
  kinds: ['distance-point-line'],
  question: (_kind, input) => input.slots,
  // The shortest correct argument wins, as for every other question of the school method (D-100). The three perpendiculars are listed first,
  // so a tie goes to the theorem this kind teaches, and they win wherever the foot of a perpendicular is not cheaper. The foot route argues each
  // right angle it uses: an angle the figure gives, the altitude of an isosceles triangle, or the converse Pythagorean theorem on sides found without it.
  cases: [{ id: 'general', when: () => true, plan: { cheapest: [threePerpendiculars, footOfPerpendicular] } }],
  conclude: (kind, s, result, proof) => {
    const cues = [segmentCue(s.line[0], s.line[1], 'b'), segmentCue(s.point[0], result.foot, 'result')];
    // A point of the line has no perpendicular to measure: the incidence is the whole argument.
    const conclusion = radIsZero(result.height.sq)
      ? proof.step(
          tr('Точка {{0}} лежит на прямой {{1}}', [displayName(s.point[0].name), segmentTitle(s.line[0], s.line[1])]),
          [`${texPoint(s.point[0])}\\in ${texSegment(s.line[0], s.line[1])}`, 'd=0'],
          tr('Точка {{0}} лежит на прямой {{1}}, поэтому расстояние от неё до прямой равно 0.', [
            displayName(s.point[0].name),
            segmentTitle(s.line[0], s.line[1]),
          ]),
          cues,
        )
      : proof.step(
          tr('Расстояние до прямой'),
          [`d=${texSegment(s.point[0], result.foot)}=${rootValue(result.height.sq).tex}`],
          // The extension is spoken of only when the foot is outside the segment the line is named by.
          footOutside(s.line[0].position, s.line[1].position, result.foot.position)
            ? tr(
                'Расстояние от точки до прямой равно длине перпендикуляра, включая случай, когда его основание лежит на продолжении выбранного отрезка.',
              )
            : tr('Расстояние от точки до прямой равно длине опущенного на неё перпендикуляра.'),
          cues,
        );
    // The step above that ends on `AH = value` has said it: the answer line carries `d`, and a step repeating the length adds nothing.
    const stated =
      !radIsZero(result.height.sq) &&
      result.steps.at(-1)?.lines.at(-1) === `${texSegment(s.point[0], result.foot)}=${rootValue(result.height.sq).tex}`;
    return solution(
      getTaskSpec(kind).title,
      combineSteps(result.steps, stated ? [] : [conclusion]),
      `d = ${lengthAnswer(rootValue(result.height.sq))}`,
      cues,
    );
  },
});

/** Whether the foot lies outside the segment `ab` of its line. */
function footOutside(a: V3, b: V3, foot: V3): boolean {
  const t = radDiv(vDot(vSub(foot, a), vSub(b, a)), vLenSq(vSub(b, a)));
  return t === null || radSign(t) < 0 || radCmp(t, RAD_ONE) > 0;
}

export const segmentMeasureSolvers: readonly KindSolver[] = [segmentLength, segmentRatio, pointLine, triangleAreaSolver, tetrahedronVolume];
