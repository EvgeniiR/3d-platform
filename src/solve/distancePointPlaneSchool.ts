import { lengthAnswer, rootValue, displayName } from '../math/format';
import { radIsZero, radDiv, radFromInt, radMul } from '../math/rad';
import { type Argument, type Ctx, type Plan, type RouteSpec, routeIds, runPlan } from './schoolChoose';
import { planned } from './schoolKinds';
import { solution, planeCue, polygonPlain, texPlane, combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { getTaskSpec, type Pt } from './types';
import { SchoolProof } from './schoolProof';
import { distanceByFigurePerpendicular, distanceByHeightShare, distanceToEdgePlane } from './schoolRoutes';
import { heightFromVolume, inscribedTetrahedronVolume, volumeDistance } from './schoolVolume';
import { type Projection, projection } from './schoolProjection';
import { tr } from '../i18n/messages';
import { triangleArea } from './schoolArea';

/**
 * The distance from a point to a plane: a perpendicular the figure gives, which the routes of
 * `schoolRoutes.ts` and the projection find, or, for a vertex of a box and the plane of three
 * others, the volume of the tetrahedron they make. The volume method finds it from the volume.
 */

interface Question {
  point: Pt;
  base: Pt[];
}

/** The ways to the perpendicular itself; `perpendicular` runs them as one route of the cases. */
const PERPENDICULAR: Plan<Question, Projection> = {
  cheapest: [
    { id: 'point-plane.height-share', build: ({ point, base }, proof) => distanceByHeightShare(proof, point, base) },
    { id: 'point-plane.projection', build: ({ point, base }, proof) => projection(proof, point, base) },
    { id: 'point-plane.edge-plane', build: ({ point, base }, proof) => distanceToEdgePlane(proof, point, base) },
    { id: 'point-plane.figure-perpendicular', build: ({ point, base }, proof) => distanceByFigurePerpendicular(proof, point, base) },
  ],
};

function perpendicular(q: Question, proof: SchoolProof, ctx: Ctx): Argument {
  const { point, base } = q;
  const result = runPlan(PERPENDICULAR, q, proof, ctx);
  const cues = [planeCue(proof, base), segmentCue(point, result.point, 'result')];
  // A point of the plane has no perpendicular to measure: the membership is the whole argument.
  const inPlane = radIsZero(result.height.sq);
  const step = inPlane
    ? proof.step(
        tr('Точка {{0}} лежит в плоскости {{1}}', [displayName(point.name), polygonPlain(proof, base)]),
        [`${texPoint(point)}\\in(${texPlane(proof, base)})`, 'd=0'],
        tr('Точка {{0}} лежит в плоскости {{1}}, поэтому расстояние от неё до плоскости равно 0.', [
          displayName(point.name),
          polygonPlain(proof, base),
        ]),
        cues,
      )
    : proof.step(
        tr('Расстояние до плоскости'),
        [`d=${texSegment(point, result.point)}=${rootValue(result.height.sq).tex}`],
        tr('Расстояние до плоскости — длина доказанного перпендикуляра.'),
        cues,
      );
  return { steps: combineSteps(result.steps, [step]), answer: `d = ${lengthAnswer(rootValue(result.height.sq))}`, cues };
}

/*
 * A tetrahedron on four vertices of a box that no edge joins has no perpendicular the figure
 * gives, but it has a volume that needs none: the box less four corners. The height to the
 * face is then `3V/S`, the school way for the distance from a vertex to the plane of the
 * opposite three (`B₁` to `ACD₁`).
 */
function throughVolume({ point, base }: Question, proof: SchoolProof): Argument | null {
  const v = inscribedTetrahedronVolume(proof, [point, ...base]);
  if (!v) return null;
  const area = triangleArea(proof, base),
    squared = radDiv(radMul(radFromInt(9), v.sq), area.sq);
  if (!squared || radIsZero(squared)) return null;
  const { step, cues } = heightFromVolume(proof, point, base, v, area, squared);
  return { steps: combineSteps(v.steps, area.steps, [step]), answer: `d = ${lengthAnswer(rootValue(squared))}`, cues };
}

const volumeIdentity: RouteSpec<Question> = {
  id: 'point-plane.volume',
  build: ({ point, base }, proof) => {
    const found = volumeDistance(proof, point, base, 'distance');
    return {
      steps: found.steps,
      answer: radIsZero(found.squared) ? 'd = 0' : `d = ${lengthAnswer(rootValue(found.squared))}`,
      cues: found.cues,
    };
  },
};

export const distancePointPlaneSolver = planned<Question, Argument>({
  kinds: ['distance-point-plane'],
  question: (_kind, input) => ({ point: input.slots.point[0], base: input.slots.plane }),
  cases: [
    { id: 'volume', when: (_q, ctx) => ctx.method === 'volume', plan: { first: [volumeIdentity] } },
    {
      id: 'general',
      when: () => true,
      plan: {
        cheapest: [
          { id: 'point-plane.perpendicular', build: perpendicular },
          { id: 'point-plane.volume-box', build: throughVolume },
        ],
      },
    },
  ],
  conclude: (kind, _q, result) => solution(getTaskSpec(kind).title, result.steps, result.answer, result.cues),
  insideRoutes: routeIds(PERPENDICULAR),
});
