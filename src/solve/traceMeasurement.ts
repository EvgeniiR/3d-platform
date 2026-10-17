/**
 * What the trace method does after its construction: the measurement of the section it drew
 * (an area, or what kind of polygon it is) without a second coordinate derivation of the same
 * section.
 *
 * The construction has located every vertex of the section: a vertex inside an edge is the meeting
 * point of that edge with a trace, and similar triangles in the planes of the traces give the share
 * in which it divides the edge (`constructionRatios`). So the plane equation, the normal and the
 * re-intersection of the edges that the coordinate method needs are not repeated here:
 *
 * 1. with the school proof of the figure, the vertices are points of the proof certified by those
 *    ratios, and the area (or the kind) is the geometric method's own school formula — when it is not
 *    longer than the other way;
 * 2. otherwise the vertices get coordinates from their shares (`X = U + t·UV`) and the area is the
 *    cross product on them.
 *
 * A vertex inside an edge that no similarity reaches is found by one substitution of its edge into
 * the plane equation, for that vertex alone (owner's decision, Oct 2026); the answer is the same.
 *
 * The coordinates only certify (D-069): a school area that disagrees with the exact one is dropped,
 * never printed. This module is injected into `solveTraces` (`solvers.ts`) because `sectionSchool.ts`
 * already imports `traces.ts`.
 */

import { polygonArea } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, lengthAnswer, plainName, radToTex } from '../math/format';
import { RAD_ONE, radEq, radMul, radSqrt, radSub } from '../math/rad';
import { type V3, vEq } from '../math/vec3';
import { readFigure } from './figureParallels';
import { planeOfSlot } from './givenPlane';
import type { PolygonLabel } from './helpers';
import { finishSchoolSteps } from './schoolFinish';
import { placeByCentre, schoolSectionArea } from './sectionSchool';
import { divisionRatio, meetingDistance } from './segmentPlane';
import { SchoolProof } from './schoolProof';
import { combineSteps } from './schoolText';
import { SchoolProofError, UnsupportedFigureError } from './schoolProofError';
import { type DerivedCorner, sectionAreaSteps, traceCoordinateSteps } from './sectionCoordinates';
import { sectionKindSteps } from './sectionKind';
import {
  certifiedCorners,
  constructionRatios,
  withTraceVertexProofs,
  withVertexProofs,
  type ConstructionRatios,
  type ConstructionRoute,
} from './sectionVertexRatios';

import { syntheticSectionKind } from './syntheticSectionKind';
import type { TraceMeasure, TraceMeasurement, TraceSegmentMeasure, TraceVertexProofs } from './traceTypes';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

/**
 * The searches for a vertex's ratio (an auxiliary line, the segment–plane argument) cost seconds a vertex on a hexagonal prism. Past this many faces
 * the trace method does not search: a vertex the similarities in the faces do not reach is found by the one substitution it keeps for such a vertex.
 */
const QUICK_FACES = 6;

/** How many steps longer than the coordinate measurement the school one may print and still be shown: it explains every number, the coordinates only compute it. */
const SCHOOL_SLACK = 2;

function polygonCues(polygon: readonly V3[], labels: readonly PolygonLabel[]): Cue[] {
  return [
    { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
  ];
}

/** The school proof of the figure, or null when the figure has none (a free-form polyhedron). */
function proofOf(input: SolveInput): SchoolProof | null {
  try {
    return new SchoolProof(
      input.scene,
      input.allPoints,
      new Set(
        Object.values(input.slots)
          .flat()
          .map((point) => point.id),
      ),
      input.planeNames,
    );
  } catch (error) {
    if (error instanceof UnsupportedFigureError || error instanceof SchoolProofError) return null;
    throw error;
  }
}

/**
 * The solution of a section: the construction with the proofs that its traces pass through vertices right after the traces that
 * claim them, then the continuation beyond the figure, each corner's ratio derivation, and `rest`. A step the construction has
 * already drawn (the same id: a derivation that draws a trace the walk drew) is not drawn again.
 */
function wholeSection(
  route: ConstructionRoute,
  result: ConstructionRatios,
  finish: (tail: SolutionStep[]) => SolutionStep[],
  rest: readonly SolutionStep[] = [],
): SolutionStep[] {
  const proved = withTraceVertexProofs(route, result);
  const tail = combineSteps(
    proved.steps,
    ...proved.rest.continuation.map((group) => group.steps),
    ...proved.rest.derived.map((item) => item.steps),
    rest as SolutionStep[],
  ).slice(proved.steps.length);
  return [...proved.steps, ...finish(tail)];
}

/** The steps that follow the construction of a segment: the continuation beyond the figure, each corner's ratio derivation, and `rest`. */
function after(construction: readonly SolutionStep[], result: ConstructionRatios, rest: readonly SolutionStep[] = []): SolutionStep[] {
  return combineSteps(
    construction as SolutionStep[],
    ...result.continuation.map((group) => group.steps),
    ...result.derived.map((item) => item.steps),
    rest as SolutionStep[],
  ).slice(construction.length);
}

/** The construction task's steps with the vertex claims of its traces proved (no ratio is derived for it). */
export const proveTraceVertices: TraceVertexProofs = (input, route) => withVertexProofs(input, route);

export const measureTraceSection: TraceMeasure = (kind, input, { route, polygon, labels }) => {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return null;
  const figure = readFigure(input.scene, input.faces ?? []);
  const plain = labels.map((label) => plainName(label.display));
  // The letters of the construction are taken: nothing the measurement introduces may reuse one.
  const reserved = new Set(route.built.map((point) => plainName(point.label.display)));
  const cues = polygonCues(polygon, labels);
  const finish = (steps: SolutionStep[], answerTex: string, answerText?: string): TraceMeasurement => ({
    steps,
    answerTex,
    ...(answerText === undefined ? {} : { answerText }),
    cues,
  });

  /** The school way: the corners as points of the proof, measured by the geometric method's formulas. */
  const bySchool = (proof: SchoolProof, ratios: ConstructionRatios): TraceMeasurement | null => {
    if (ratios.missing.length > 0 || given.through.some((point) => !proof.provedPoint(point))) return null;
    for (const built of route.built) if (built.kind === 'aux') proof.addPoint(built.at, plainName(built.label.display));
    for (const similarity of ratios.similarities) proof.recordSimilarity(similarity);
    for (const drawn of ratios.constructed) proof.recordConstructionParallel(...drawn.ends, drawn.step);
    const points = certifiedCorners(
      proof,
      polygon,
      plain,
      polygon.map((at) => proof.candidatesAt(at)[0] ?? null),
      ratios.ratios,
    );
    if (typeof points === 'string' || points.some((point) => point === null)) return null;
    const corners = points as Pt[];
    if (kind === 'section-kind') {
      const classified = syntheticSectionKind(proof, corners, input);
      return finish(
        wholeSection(route, ratios, (tail) => finishSchoolSteps(proof, tail, reserved, { foldGivens: true }), classified.steps),
        classified.answerTex,
        classified.answerText,
      );
    }
    // The corners are all known; the centre of the figure, when it lies in the section, still gives the section's area.
    const centring: SolutionStep[] = [];
    const centre = placeByCentre(proof, corners, [...corners], centring, given.through, given, true);
    const area = schoolSectionArea(proof, corners, given.through, centre);
    // The coordinates certify: a school value that is not the exact area is not printed.
    if (!radEq(radMul(area.value, area.value), polygonArea(polygon).underRoot)) return null;
    return finish(
      wholeSection(
        route,
        ratios,
        (tail) => finishSchoolSteps(proof, tail, reserved, { foldGivens: true }),
        combineSteps(centring, area.steps),
      ),
      `S = ${lengthAnswer(polygonArea(polygon))}`,
    );
  };

  /** Run the school way on a proof; a refusal of the proof is a missing school way, not of the method. */
  const tried = (): { measured: TraceMeasurement | null; proof: SchoolProof | null; ratios: ConstructionRatios } => {
    const proof = proofOf(input);
    const found = constructionRatios(input, route, {
      figure,
      names: proof?.points ?? [],
      quick: (input.faces?.length ?? 0) > QUICK_FACES,
      ...(proof ? { proof } : {}),
    });
    if (!proof) return { measured: null, proof, ratios: found };
    try {
      return { measured: bySchool(proof, found), proof, ratios: found };
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
      return { measured: null, proof, ratios: found };
    }
  };
  const attempt = tried();
  const { proof, ratios } = attempt;

  /** The coordinate way: the vertices from their shares, the plane equation for a vertex no similarity reached. */
  const derived: DerivedCorner[] = ratios.ratios.flatMap((ratio) => {
    const index = polygon.findIndex((at) => vEq(at, ratio.corner.position));
    return index < 0 ? [] : [{ index, edge: ratio.edge, t: ratio.t }];
  });
  const coordinates = traceCoordinateSteps(input, given, polygon, labels, { derived });
  if (!coordinates) return null;
  const derivation = wholeSection(route, ratios, (tail) => finishSchoolSteps(proof, tail));
  const metric = kind === 'section-kind' ? sectionKindSteps(polygon, labels) : null;
  const byCoordinates = finish(
    [...derivation, ...coordinates, ...(metric ? metric.steps : sectionAreaSteps(labels, polygon))],
    metric ? metric.answerTex : `S = ${lengthAnswer(polygonArea(polygon))}`,
    metric?.answerText,
  );
  // The school way needs no frame and no plane equation; the cross product is taken when it is much shorter.
  return attempt.measured && attempt.measured.steps.length <= byCoordinates.steps.length + SCHOOL_SLACK ? attempt.measured : byCoordinates;
};

/**
 * «The ratio in which the plane divides an edge» and «the length up to the meeting» after the trace that draws the meeting: the
 * share of the edge is the one the similar triangles of the construction give (`constructionRatios`), so the coordinate frame, the plane
 * equation and the parameter of the line are not needed. Null when the construction does not establish the share of the edge
 * the segment lies on, or when the school proof refuses the figure.
 */
export const measureTraceSegment: TraceSegmentMeasure = (kind, input, { route, meeting }) => {
  const [a] = input.slots.from;
  const [b] = input.slots.to;
  const proof = proofOf(input);
  if (!proof || !a || !b) return null;
  const found = constructionRatios(input, route, {
    figure: readFigure(input.scene, input.faces ?? []),
    names: proof.points,
    proof,
    quick: (input.faces?.length ?? 0) > QUICK_FACES,
  });
  const corner = found.ratios.find((ratio) => vEq(ratio.corner.position, meeting));
  if (!corner || found.missing.length > 0) return null;
  // The share counted from the segment's start: the edge may be named the other way round.
  const forward = vEq(corner.edge[0].position, a.position) && vEq(corner.edge[1].position, b.position);
  const backward = vEq(corner.edge[0].position, b.position) && vEq(corner.edge[1].position, a.position);
  if (!forward && !backward) return null;
  const t = forward ? corner.t : radSub(RAD_ONE, corner.t);
  try {
    const start = displayName(a.name),
      end = displayName(b.name),
      point = displayName(corner.corner.name);
    const first = `${escapeName(a.name)}${escapeName(corner.corner.name)}`,
      second = `${escapeName(corner.corner.name)}${escapeName(b.name)}`,
      whole = `${escapeName(a.name)}${escapeName(b.name)}`;
    const cues = [
      { kind: 'segment' as const, from: a.position, to: meeting, color: 'result' as const, label: `${start}${point}` },
      { kind: 'segment' as const, from: meeting, to: b.position, color: 'result' as const, label: `${point}${end}` },
      { kind: 'point' as const, at: meeting, label: point, color: 'result' as const },
    ];
    let closing: SolutionStep;
    let prerequisite: SolutionStep[] = [];
    if (kind === 'segment-plane-ratio') {
      const value = divisionRatio(t);
      if (value === null) return null;
      closing = proof.step(
        tr('Отношение {{0}}{{1}} : {{1}}{{2}}', [start, point, end]),
        [
          `${first}=${radToTex(t)}\\,${whole},\\qquad ${second}=${radToTex(radSub(RAD_ONE, t))}\\,${whole}`,
          `\\dfrac{${first}}{${second}}=${value.tex}`,
        ],
        tr('Доля {{0}} отрезка {{1}} найдена выше из подобия треугольников построения; остаток {{2}} — оставшаяся её часть.', [
          `${start}${point}`,
          `${start}${end}`,
          `${point}${end}`,
        ]),
        cues,
      );
    } else {
      const length = proof.length(proof.candidatesAt(a.position)[0] ?? a, proof.candidatesAt(b.position)[0] ?? b);
      prerequisite = length.steps;
      const root = radSqrt(length.sq);
      if (!root) return null;
      const distance = meetingDistance(t, length.sq);
      closing = proof.step(
        tr('Длина {{0}}{{1}}', [start, point]),
        [`${first}=${radToTex(t)}\\cdot ${whole}`, `${first}=${radToTex(t)}\\cdot ${radToTex(root)}=${distance.tex}`],
        tr('Доля {{0}} отрезка {{1}} найдена выше из подобия треугольников построения, поэтому {{0}} = доля · {{1}}.', [
          `${start}${point}`,
          `${start}${end}`,
        ]),
        cues,
      );
    }
    // The derivation of the share may already end with the ratio the question asks for.
    const derivation = after(route.steps, found);
    const stated = kind === 'segment-plane-ratio' && derivation.some((step) => step.lines.includes(closing.lines[1]));
    return finishSchoolSteps(proof, stated ? derivation : after(route.steps, found, combineSteps(prerequisite, [closing])), new Set(), {
      foldGivens: true,
    });
  } catch (error) {
    if (error instanceof SchoolProofError) return null;
    throw error;
  }
};
