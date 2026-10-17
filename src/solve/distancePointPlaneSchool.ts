import { lengthAnswer, rootValue, displayName } from '../math/format';
import { footOnPlane } from '../geometry/section';
import { vAdd, vCross, vEq, vIsZero, vMid, vSub } from '../math/vec3';
import { radIsZero, radDiv, radFromInt, radMul } from '../math/rad';
import { HALF } from './schoolProofState';
import { type Argument, type Ctx, type Plan, type RouteSpec, routeIds, runPlan } from './schoolChoose';
import { planned } from './schoolKinds';
import {
  solution,
  planeOf,
  planeCue,
  polygonPlain,
  texPlane,
  combineSteps,
  segmentCue,
  segmentTitle,
  texPoint,
  texSegment,
} from './schoolText';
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

/*
 * A point on a line parallel to an edge `AB` of the plane is as far from the plane as any other point of that line.
 * Take the midpoint `M` of the segment `PY` that lies on it above the edge: `MH`, with `H` the midpoint of `AB`, is
 * parallel to the perpendicular `PA` of `P` to the edge, so `AB` is perpendicular to the plane `HMC` and the distance
 * is the altitude of the triangle `HMC` from `M` — the school way for the distance from a vertex of a prism's base
 * to a plane through an edge of the other base.
 */
function throughParallelLine({ point, base }: Question, proof: SchoolProof): Argument | null {
  if (base.length < 3 || !proof.isNative(point)) return null;
  const [a, b, c] = base;
  const edge = vSub(b.position, a.position);
  const first = proof.footLine(c, a, b),
    second = proof.footLine(point, a, b);
  // The perpendicular of `P` to the edge ends at `A`, and the altitude of the plane from `C` at the midpoint `H` of `AB`.
  if (radIsZero(second.height.sq) || second.foot.id !== a.id || !vEq(first.foot.position, vMid(a.position, b.position))) return null;
  const y = proof.points.find((candidate) => proof.isNative(candidate) && vEq(candidate.position, vAdd(point.position, edge)));
  if (!y || vIsZero(vCross(vSub(c.position, a.position), edge))) return null;
  const h = first.foot;
  const shifted = proof.translationStep(point, a, b, y);
  const m = proof.divide(point, y, HALF, 'M');
  const planeName = polygonPlain(proof, base);
  const trianglePoints = [h, m, c];
  const triangle = trianglePoints.map((p) => displayName(p.name)).join('');
  const parallelism = proof.step(
    tr('Расстояние от {{0}} равно расстоянию от {{1}}', [displayName(point.name), displayName(m.name)]),
    [
      `${texSegment(point, y)}\\parallel ${texSegment(a, b)}\\subset (${texPlane(proof, base)})`,
      `${texSegment(point, y)}\\parallel (${texPlane(proof, base)})`,
      `d(${texPoint(point)})=d(${texPoint(m)})`,
    ],
    tr(
      'Прямая {{0}} параллельна прямой {{1}} плоскости {{2}} и не лежит в ней, поэтому параллельна плоскости: все её точки одинаково удалены от неё. Значит, расстояние от {{3}} равно расстоянию от точки {{4}} — середины {{0}}.',
      [segmentTitle(point, y), segmentTitle(a, b), planeName, displayName(point.name), displayName(m.name)],
    ),
    [planeCue(proof, base), segmentCue(point, y, 'a'), segmentCue(a, b, 'b')],
  );
  // `AHMP` is a parallelogram: `PM` and `AH` are halves of the equal parallel segments `PY` and `AB`.
  const mh = proof.step(
    tr('{{0}} ∥ {{1}} и {{0}} = {{1}}', [segmentTitle(h, m), segmentTitle(a, point)]),
    [
      `${texSegment(point, m)}\\parallel ${texSegment(a, h)},\\qquad ${texSegment(point, m)}=${texSegment(a, h)}`,
      `${texSegment(h, m)}\\parallel ${texSegment(a, point)},\\qquad ${texSegment(h, m)}=${texSegment(a, point)}`,
    ],
    tr(
      '{{0}} и {{1}} — половины равных параллельных отрезков {{2}} и {{3}}: они параллельны и равны. Значит, {{4}} — параллелограмм, и {{5}} ∥ {{6}}, {{5}} = {{6}}.',
      [
        segmentTitle(point, m),
        segmentTitle(a, h),
        segmentTitle(point, y),
        segmentTitle(a, b),
        [a, h, m, point].map((p) => displayName(p.name)).join(''),
        segmentTitle(h, m),
        segmentTitle(a, point),
      ],
    ),
    [{ kind: 'polygon', points: [a, h, m, point].map((p) => p.position), color: 'aux' }, segmentCue(h, m, 'b')],
  );
  const hm = { a: point, b: a, steps: combineSteps(second.steps, [mh]) };
  proof.state.transferredLengths.set(proof.key(h, m), hm);
  proof.state.transferredLengths.set(proof.key(m, h), hm);
  const last = proof.footLine(m, h, c);
  if (radIsZero(last.height.sq)) return null;
  const footOfPoint = footOnPlane(point.position, planeOf(base));
  const closing = proof.step(
    tr('Расстояние до плоскости'),
    [
      `${texSegment(a, b)}\\perp ${texSegment(h, m)},\\quad ${texSegment(a, b)}\\perp ${texSegment(h, c)}`,
      `${texSegment(a, b)}\\perp (${texPlane(proof, trianglePoints)}),\\quad ${texSegment(m, last.foot)}\\perp ${texSegment(h, c)}`,
      `d=${texSegment(m, last.foot)}=${rootValue(last.height.sq).tex}`,
    ],
    tr(
      '{{0}} ⊥ {{1}} (так как {{0}} ⊥ {{2}}, а {{1}} ∥ {{2}}) и {{0}} ⊥ {{3}}, поэтому {{0}} ⊥ плоскости {{4}}, и плоскость {{5}}, содержащая {{0}}, ей перпендикулярна. Перпендикуляр {{6}} к прямой {{3}} пересечения этих плоскостей перпендикулярен плоскости {{5}}: он и есть расстояние от {{7}}.',
      [
        segmentTitle(a, b),
        segmentTitle(h, m),
        segmentTitle(point, a),
        segmentTitle(h, c),
        triangle,
        planeName,
        segmentTitle(m, last.foot),
        displayName(m.name),
      ],
    ),
    [
      planeCue(proof, base),
      planeCue(proof, trianglePoints, 'a'),
      segmentCue(m, last.foot, 'result'),
      // The distance of the task's own point is drawn too: it is the perpendicular `MH₁` carried along the parallel line.
      ...(footOfPoint ? [{ kind: 'segment' as const, from: point.position, to: footOfPoint, color: 'result' as const }] : []),
    ],
  );
  return {
    steps: combineSteps(first.steps, second.steps, shifted, proof.divisionOf(m)?.steps ?? [], [parallelism, mh], last.steps, [closing]),
    answer: `d = ${lengthAnswer(rootValue(last.height.sq))}`,
    cues: [planeCue(proof, base), segmentCue(m, last.foot, 'result')],
  };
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
          { id: 'point-plane.parallel-line', build: throughParallelLine },
        ],
      },
    },
  ],
  conclude: (kind, _q, result) => solution(getTaskSpec(kind).title, result.steps, result.answer, result.cues),
  insideRoutes: routeIds(PERPENDICULAR),
});
