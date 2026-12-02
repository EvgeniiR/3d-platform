/** Explicit coordinate continuation for trace routes without an applicable school argument. */
import { polygonArea } from '../geometry/section';
import { lengthAnswer } from '../math/format';
import { type V3, vEq } from '../math/vec3';
import { readFigure } from './figureParallels';
import { planeOfSlot } from './givenPlane';
import { traceBaseProjection } from './traceBaseProjection';
import type { PolygonLabel } from './helpers';
import { combineSteps } from './tracePrimitives';
import { type DerivedCorner, foldMetricSteps, sectionAreaSteps, traceCoordinateSteps } from './sectionCoordinates';
import { sectionKindSteps } from './sectionKind';
import {
  constructionRatios,
  withTraceVertexProofs,
  withVertexProofs,
  type ConstructionRatios,
  type ConstructionRoute,
} from './sectionVertexRatios';
import type { TraceMeasure, TraceMeasurement, TraceVertexProofs } from './traceTypes';
import type { Cue, SolutionStep } from './types';

function polygonCues(polygon: readonly V3[], labels: readonly PolygonLabel[]): Cue[] {
  return [
    { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
  ];
}

function wholeSection(
  route: ConstructionRoute,
  result: ConstructionRatios,
  finish: (tail: SolutionStep[]) => SolutionStep[],
): SolutionStep[] {
  const proved = withTraceVertexProofs(route, result);
  const tail = combineSteps(
    proved.steps,
    ...proved.rest.continuation.map((group) => group.steps),
    ...proved.rest.derived.map((item) => item.steps),
  ).slice(proved.steps.length);
  return [...proved.steps, ...finish(tail)];
}
export const proveTraceVertices: TraceVertexProofs = (input, route) => withVertexProofs(input, route);
export const measureTraceSection: TraceMeasure = (kind, input, { route, polygon, labels }) => {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return null;
  const figure = readFigure(input.scene, input.faces ?? []);
  const ratios = constructionRatios(input, route, { figure, names: [], quick: true });
  const cues = polygonCues(polygon, labels);
  const finish = (steps: SolutionStep[], answerTex: string, answerText?: string): TraceMeasurement => ({
    argument: 'traces-coordinate',
    steps,
    answerTex,
    ...(answerText === undefined ? {} : { answerText }),
    cues,
  });
  const projection = kind === 'section' ? traceBaseProjection(input, figure, route, ratios, given, polygon, labels) : null;
  if (projection) {
    const steps = wholeSection(route, ratios, (tail) => [...tail, ...projection]);
    return finish(steps, `S = ${lengthAnswer(polygonArea(polygon))}`);
  }
  /** The coordinate way: the vertices from their shares, the plane equation for a vertex no similarity reached. */
  const derived: DerivedCorner[] = ratios.ratios.flatMap((ratio) => {
    const index = polygon.findIndex((at) => vEq(at, ratio.corner.position));
    return index < 0 ? [] : [{ index, edge: ratio.edge, t: ratio.t }];
  });
  const coordinates = traceCoordinateSteps(input, given, polygon, labels, { derived });
  if (!coordinates) return null;
  const derivation = wholeSection(route, ratios, (tail) => tail);
  const metric = kind === 'section-kind' ? sectionKindSteps(polygon, labels) : null;
  const anchors =
    !coordinates.some(({ id }) => id === 'traces-section-corners') &&
    given.form === 'points' &&
    given.through.every(({ position }) => polygon.some((corner) => vEq(corner, position)))
      ? given.through
      : undefined;
  const byCoordinates = finish(
    [...derivation, ...foldMetricSteps([...coordinates, ...(metric ? metric.steps : sectionAreaSteps(labels, polygon, anchors))])],
    metric ? metric.answerTex : `S = ${lengthAnswer(polygonArea(polygon))}`,
    metric?.answerText,
  );
  return byCoordinates;
};
