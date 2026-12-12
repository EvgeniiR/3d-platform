/** Measure a trace construction from its proved relations or from exact coordinates. */
import { classifyPolygon } from '../geometry/polygonKind';
import { tr } from '../i18n/messages';
import { polygonArea } from '../geometry/section';
import { lengthAnswer, radToTex } from '../math/format';
import { RAD_ONE, radEq } from '../math/rad';
import { type V3, vEq } from '../math/vec3';
import { readFigure } from './figureParallels';
import { planeOfSlot } from './givenPlane';
import { traceBaseProjection } from './traceBaseProjection';
import { readProjectedTraceConstruction } from './traceProjectedConstruction';
import { traceBoxArea, traceBoxTrapezoidArea, traceBoxTriangleArea } from './traceBoxArea';
import { tracePyramidHomotheticArea, tracePyramidTrapezoidArea } from './tracePyramidArea';
import { tracePyramidAxialCut } from './tracePyramidAxialCut';
import { readParallelTrapezoidConstruction } from './traceParallelTrapezoidReading';
import { traceTriangularFrustumArea } from './frustumSection';
import type { PolygonLabel } from './helpers';
import { combineSteps } from './tracePrimitives';
import {
  type DerivedCorner,
  foldMetricSteps,
  sectionAreaSteps,
  traceCoordinateSteps,
  tracePrismParallelogramArea,
  traceTrapezoidAreaSteps,
} from './sectionCoordinates';
import { sectionKindAnswer, sectionKindSteps } from './sectionKind';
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
  const proved = withTraceVertexProofs(route, result, true);
  const tail = combineSteps(
    proved.steps,
    ...proved.rest.continuation.map((group) => group.steps),
    ...proved.rest.derived.map((item) => item.steps),
  ).slice(proved.steps.length);
  return [...proved.steps, ...finish(tail)];
}

/** Use complete placements when their retained derivations also give the shares used by measurement. */
function tracePlacementSteps(steps: readonly SolutionStep[], ratios: ConstructionRatios): SolutionStep[] {
  const placements = new Map(ratios.ratios.flatMap(({ placement }) => (placement ? [[placement.step.id, placement.step] as const] : [])));
  const replaced = new Map(
    ratios.ratios.flatMap(({ placement }) => placement?.replaces?.map((id) => [id, placement.step.id] as const) ?? []),
  );
  return steps.flatMap((original) => {
    if (replaced.has(original.id)) return [];
    const step = placements.get(original.id) ?? original;
    return [step.dependsOn ? { ...step, dependsOn: step.dependsOn.map((id) => replaced.get(id) ?? id) } : step];
  });
}

/** Opposite traces of different lengths rule out a parallelogram once the section is closed. */
function traceTrapezoidKind(
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  route: ConstructionRoute,
  ratios: ConstructionRatios,
  cues: Cue[],
): TraceMeasurement | null {
  const kind = classifyPolygon(polygon);
  if (kind.code !== 'trapezoid') return null;
  const bases = kind.parallelSides[0].map((index) => {
    const next = (index + 1) % polygon.length;
    return {
      ends: [polygon[index], polygon[next]] as const,
      tex: labels[index].tex + labels[next].tex,
      label: labels[index].display + labels[next].display,
    };
  });
  const [a, b] = bases;
  const matches = ([x, y]: readonly [V3, V3], [u, v]: readonly [V3, V3]) => (vEq(x, u) && vEq(y, v)) || (vEq(x, v) && vEq(y, u));
  const parallels = (first: readonly [V3, V3], second: readonly [V3, V3]) =>
    (matches(first, a.ends) && matches(second, b.ends)) || (matches(first, b.ends) && matches(second, a.ends));

  const construction = ratios.constructed.find(({ ends: [x, y, u, v] }) => parallels([x, y], [u, v]));
  const similarity = ratios.similarities.find(({ first, second, k }) => !radEq(k, RAD_ONE) && parallels(first, second));
  if (!construction || !similarity) return null;

  const steps = tracePlacementSteps(
    wholeSection(route, ratios, (tail) => tail),
    ratios,
  );
  const dependsOn = [construction.step.id, similarity.step.id];
  if (!dependsOn.every((id) => steps.some((step) => step.id === id))) return null;

  const [first, second] = matches(similarity.first, a.ends) ? [a, b] : [b, a];
  const answer = sectionKindAnswer(kind, labels);
  const baseCues: Cue[] = bases.map(({ ends: [from, to], label }, index) => ({
    kind: 'segment',
    from,
    to,
    label,
    color: index === 0 ? 'a' : 'b',
  }));
  return {
    ...answer,
    cues,
    steps: [
      ...steps,
      {
        id: 'traces-section-trapezoid-kind',
        title: tr('Вид сечения'),
        lines: [`\\dfrac{${first.tex}}{${second.tex}}=${radToTex(similarity.k)}\\ne 1`, answer.answerTex],
        note: tr(
          'Две стороны сечения параллельны по построению, и из подобия их длины различны. В параллелограмме противоположные стороны равны, поэтому у сечения ровно одна пара параллельных сторон. Это трапеция.',
        ),
        cues: [...cues, ...baseCues],
        dependsOn,
      },
    ],
  };
}

export const proveTraceVertices: TraceVertexProofs = (input, route) => withVertexProofs(input, route);
export const measureTraceSection: TraceMeasure = (kind, input, { route, polygon, labels }) => {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return null;
  const figure = readFigure(input.scene, input.faces ?? []);
  const ratios = constructionRatios(input, route, { figure, names: [], quick: true });
  const cues = polygonCues(polygon, labels);
  const readConstruction = (steps: SolutionStep[]) =>
    readParallelTrapezoidConstruction(input, given, figure, route, ratios, polygon, steps);
  const finish = (steps: SolutionStep[], answerTex: string, answerText?: string): TraceMeasurement => ({
    argument: 'traces-coordinate',
    steps: readConstruction(steps),
    answerTex,
    ...(answerText === undefined ? {} : { answerText }),
    cues,
  });
  if (kind === 'section-kind') {
    const trapezoid = traceTrapezoidKind(polygon, labels, route, ratios, cues);
    if (trapezoid) return { ...trapezoid, steps: readConstruction(trapezoid.steps) };
  }
  const frustum = kind === 'section' ? traceTriangularFrustumArea(input, given, polygon, labels) : null;
  if (frustum)
    return finish(
      wholeSection(route, ratios, (tail) => [...tail, ...frustum]),
      `S = ${lengthAnswer(polygonArea(polygon))}`,
    );
  const axialCut = kind === 'section' ? tracePyramidAxialCut(input, figure, route, given, polygon, labels) : null;
  if (axialCut) return finish(axialCut, `S = ${lengthAnswer(polygonArea(polygon))}`);
  const homothetic = kind === 'section' ? tracePyramidHomotheticArea(input, figure, route, ratios, given, polygon, labels) : null;
  if (homothetic?.contour) return finish([homothetic.contour, ...homothetic.steps], `S = ${lengthAnswer(polygonArea(polygon))}`);
  if (homothetic)
    return finish(
      wholeSection(route, ratios, (tail) => [...tail, ...homothetic.steps]),
      `S = ${lengthAnswer(polygonArea(polygon))}`,
    );
  const projection = kind === 'section' ? traceBaseProjection(input, figure, route, ratios, given, polygon, labels) : null;
  if (projection) {
    const construction = readProjectedTraceConstruction(figure, route, ratios, polygon, labels);
    const steps = construction ? [...construction, ...projection] : wholeSection(route, ratios, (tail) => [...tail, ...projection]);
    return finish(steps, `S = ${lengthAnswer(polygonArea(polygon))}`);
  }
  const boxTriangle = kind === 'section' ? traceBoxTriangleArea(input, figure, route, ratios, polygon, labels) : null;
  if (boxTriangle) {
    const steps = wholeSection(route, ratios, (tail) => [...tail, ...boxTriangle.steps]);
    const dependencies = new Set(steps.flatMap(({ dependsOn }) => dependsOn ?? []));
    return finish(
      steps.filter(({ id }) => !boxTriangle.redundantClosings.includes(id) || dependencies.has(id)),
      `S = ${lengthAnswer(polygonArea(polygon))}`,
    );
  }
  const boxTrapezoid = kind === 'section' ? traceBoxTrapezoidArea(input, figure, route, ratios, polygon, labels) : null;
  const pyramidTrapezoid =
    kind === 'section' && !boxTrapezoid ? tracePyramidTrapezoidArea(input, figure, route, ratios, polygon, labels) : null;
  if (pyramidTrapezoid?.contour)
    return finish([pyramidTrapezoid.contour, ...pyramidTrapezoid.steps], `S = ${lengthAnswer(polygonArea(polygon))}`);
  const measuredTrapezoid = boxTrapezoid ?? pyramidTrapezoid?.steps;
  if (measuredTrapezoid)
    return finish(
      tracePlacementSteps(
        wholeSection(route, ratios, (tail) => [...tail, ...measuredTrapezoid]),
        ratios,
      ),
      `S = ${lengthAnswer(polygonArea(polygon))}`,
    );
  const boxParallelogram = kind === 'section' ? traceBoxArea(input, figure, route, ratios, polygon, labels) : null;
  const prismParallelogram =
    kind === 'section' && !boxParallelogram ? tracePrismParallelogramArea(input, given, figure, route, ratios, polygon, labels) : null;
  if (prismParallelogram?.construction) {
    return finish([...prismParallelogram.construction, ...prismParallelogram.steps], `S = ${lengthAnswer(polygonArea(polygon))}`);
  }
  const parallelogram = boxParallelogram ?? prismParallelogram?.steps;
  if (parallelogram)
    return finish(
      wholeSection(route, ratios, (tail) => [...tail, ...parallelogram]),
      `S = ${lengthAnswer(polygonArea(polygon))}`,
    );
  /** The coordinate way: the vertices from their shares, the plane equation for a vertex no similarity reached. */
  const derived: DerivedCorner[] = ratios.ratios.flatMap((ratio) => {
    const index = polygon.findIndex((at) => vEq(at, ratio.corner.position));
    return index < 0 ? [] : [{ index, edge: ratio.edge, t: ratio.t }];
  });
  const trapezoid = kind === 'section' ? traceTrapezoidAreaSteps(input, given, labels, polygon, derived, ratios.similarities) : null;
  if (trapezoid)
    return finish(
      wholeSection(route, ratios, (tail) => [...tail, ...trapezoid]),
      `S = ${lengthAnswer(polygonArea(polygon))}`,
    );
  const coordinates = traceCoordinateSteps(input, given, polygon, labels, { derived, route: kind === 'section' ? route : undefined });
  if (!coordinates) return null;
  const derivation = wholeSection(route, ratios, (tail) => tail);
  const metric = kind === 'section-kind' ? sectionKindSteps(polygon, labels) : null;
  const anchors =
    !coordinates.some(({ id }) => id === 'traces-section-corners') &&
    given.form === 'points' &&
    given.through.every(({ position }) => polygon.some((corner) => vEq(corner, position)))
      ? given.through
      : undefined;
  const areaSteps =
    metric?.steps ??
    sectionAreaSteps(
      labels,
      polygon,
      anchors,
      (input.allPoints ?? []).map(({ name }) => name),
    );
  const byCoordinates = finish(
    [...derivation, ...foldMetricSteps([...coordinates, ...areaSteps])],
    metric ? metric.answerTex : `S = ${lengthAnswer(polygonArea(polygon))}`,
    metric?.answerText,
  );
  return byCoordinates;
};
