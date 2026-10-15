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
import { lengthAnswer, plainName } from '../math/format';
import { radEq, radMul } from '../math/rad';
import { type V3, vEq } from '../math/vec3';
import { readFigure } from './figureParallels';
import { planeOfSlot } from './givenPlane';
import type { PolygonLabel } from './helpers';
import { finishSchoolSteps } from './schoolFinish';
import { schoolSectionArea } from './sectionSchool';
import { SchoolProof } from './schoolProof';
import { combineSteps } from './schoolText';
import { SchoolProofError, UnsupportedFigureError } from './schoolProofError';
import { type DerivedCorner, sectionAreaSteps, traceCoordinateSteps } from './sectionCoordinates';
import { sectionKindSteps } from './sectionKind';
import { certifiedCorners, constructionRatios, withVertexProofs, type ConstructionRatios } from './sectionVertexRatios';

import { syntheticSectionKind } from './syntheticSectionKind';
import type { TraceMeasure, TraceMeasurement, TraceVertexProofs } from './traceTypes';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

/**
 * The searches for a vertex's ratio (an auxiliary line, the segment–plane argument) cost seconds a vertex on a hexagonal prism. Past this many faces
 * the trace method does not search: a vertex the similarities in the faces do not reach is found by the one substitution it keeps for such a vertex.
 */
const QUICK_FACES = 6;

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
 * The steps that follow the construction: the continuation beyond the figure, each corner's ratio derivation, and
 * `rest`. A step the construction has already drawn (the same id: a derivation that draws a trace the walk drew) is not drawn again.
 */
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
        finishSchoolSteps(proof, after(route.steps, ratios, classified.steps), reserved),
        classified.answerTex,
        classified.answerText,
      );
    }
    const area = schoolSectionArea(proof, corners, given.through);
    // The coordinates certify: a school value that is not the exact area is not printed.
    if (!radEq(radMul(area.value, area.value), polygonArea(polygon).underRoot)) return null;
    return finish(finishSchoolSteps(proof, after(route.steps, ratios, area.steps), reserved), `S = ${lengthAnswer(polygonArea(polygon))}`);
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
  const derivation = finishSchoolSteps(proof, after(route.steps, ratios));
  const metric = kind === 'section-kind' ? sectionKindSteps(polygon, labels) : null;
  const byCoordinates = finish(
    [...derivation, ...coordinates, ...(metric ? metric.steps : sectionAreaSteps(labels, polygon))],
    metric ? metric.answerTex : `S = ${lengthAnswer(polygonArea(polygon))}`,
    metric?.answerText,
  );
  // The school way is the rigorous one; the cross product is taken when it is shorter.
  return attempt.measured && attempt.measured.steps.length <= byCoordinates.steps.length ? attempt.measured : byCoordinates;
};
