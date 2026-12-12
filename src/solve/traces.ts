import { withTriangleTraceLandings } from './traceTriangleLandings';
import { sectionConstructionOutcome } from './sections/publicAdapter';
import { referencePlaneTraces } from './traceReferencePlane';
import { constructedSection } from './sectionKind';
import { homotheticDiagonalDivision } from './homotheticDiagonalDivision';
import { parallelPlaneDivision } from './parallelPlaneDivision';
import { withDistinctTitles } from './restatedLines';
import { schoolSegmentPlaneContinuation, traceMeasureRoute } from './traceSchoolContinuation';
import { medianParallelTrace } from './traceMedianParallel';
import { compare } from './claim/identity';
import { proofSemanticSignature } from './claim/proofQuality';
import { compareProofRank, type ProofRank } from './claim/ranking';
import { tr } from '../i18n/messages';
/**
 * The trace method (“Trace method”): the section of a polyhedron built the way it is
 * built at the board, one face plane at a time.
 *
 * The cutting plane α is the task's plane field: three points, or points and the lines or
 * the plane α is parallel to. Two given points in the plane of one face
 * fix the *trace* of α on that plane — the line through them lies in both planes — and
 * inside the face the trace is a side of the section. Where the trace meets the line of
 * an edge of that face, the meeting point lies on a line that belongs to the plane of the
 * neighbouring face too, so the neighbour's plane now holds a point of α; with a second
 * one the neighbour's trace is known, and so on, face after face, until the polygon
 * closes. Every point the class is shown is justified by exactly that: it is the meeting
 * point of two lines of one face plane, and it lies on a line shared by two face planes.
 *
 * One known point is enough where a direction is known, as it is done at the board. A
 * plane given by parallelism states its own: a line it is parallel to (a *premise*) that
 * lies in a face's plane, or that the figure makes parallel to an edge of the face or puts
 * in a face parallel to it, fixes the trace there from the start. If the cutting plane
 * contains a segment between vertices — an edge, or a diagonal of a face — that the
 * figure's definition makes parallel to an edge of a face, it meets that face's plane in a
 * line parallel to both (a plane through a line parallel to another plane cuts it in a
 * parallel line). If the trace on a face is known and the figure makes another face
 * parallel to it, the trace there is parallel to the first (two parallel planes are cut
 * by a third in parallel lines). Which parallels the figure states is read from its
 * template (`figureParallels.ts`); an edited or free-form polyhedron states none, and its
 * sections are built from pairs of points and premises lying in face planes alone.
 *
 * The construction is exact throughout (`crossPlane`, `crossLines`), and its final polygon
 * is compared with the exact section `crossSection` computes: the method refuses rather
 * than present a construction that reached a different polygon (D-069).
 *
 * Where the faces alone give no start or get stuck, the walk may draw in a diagonal section
 * of the figure (`standardSections.ts`): a plane the definition names, whose sides are edges
 * and face diagonals, so its trace hands points to the faces along those lines and takes
 * points from them. Each way through — faces only, or through one or two sections — is a
 * route priced by `routes.ts`; the cheapest is shown and the others are listed.
 *
 * General incidence carriers add goal-relevant triangular sections through named native vertices,
 * each side lying on a native face. The method does not construct an internal projection
 * or derive a parallel by similarity: where a face plane can be reached only that way, the
 * method says which face plane it could not reach and what it had there, and the geometric
 * or the coordinate argument stays available (D-091).
 */

import { displayName, escapeName, plainName } from '../math/format';
import { type V3, vEq } from '../math/vec3';
import { meetingPointName, segmentMeetsPlane } from './segmentPlane';
import { carrierName, type CarrierRef } from './planarRatio';
import { chooseRoute, compareRoutes, routeCost, routeKey, routeLabels, type RouteCode, type RouteOption } from './routes';
import {
  alphaCorners,
  constructedPair,
  nativeDiagonalPairSteps,
  pairCues,
  pairLabels,
  parallelPlanesByLinesStep,
  parallelSectionsGate,
  retinted,
  transferredPairSteps,
} from './parallelSections';

import { planeOfSlot } from './givenPlane';
import { segmentCue } from './tracePrimitives';
import { solveSegmentPlane } from './segmentPlaneCoordinates';
import { bindRefusalKind, otherMethodsTail } from './methodSupport';
import {
  getTaskSpec,
  type MethodSolveOutcome,
  type GivenPlane,
  type Pt,
  type Solution,
  type SolutionStep,
  type SolveOutcome,
  type TaskKind,
  type SolveInput,
} from './types';
import {
  Face,
  MISMATCH_TEXT,
  TRACE_VERTEX_UNSUPPORTED,
  chooseOtherMethods,
  NAME_ORDER,
  PlaneTrace,
  RouteRun,
  TraceMeasure,
  TraceContext,
  TraceOutcome,
  TraceRoute,
  TraceVertexProofs,
  Work,
  mismatchFor,
} from './traceTypes';
import { inPlane, onLine, readFaces, verticesStep, withinSegment } from './traceFaces';
import { carrierRef } from './traceSentences';
import { traceContext } from './traceContext';
import { noSearchDiagnostics } from './searchDiagnostics';
import { runRoute } from './traceRoute';

/**
 * The construction itself: the steps up to the closed polygon, or the reason there are none.
 *
 * `input.faces` must be the faces of the polyhedron; the plane is the task's plane field as
 * `planeOfSlot` reads it — three points, or points and the lines or the plane it is parallel
 * to, whose parallels then fix trace directions from the start (the premises).
 *
 * `names` gives letters to corners of the section that no point of the scene stands on —
 * the caller that will speak of such a corner afterwards needs the construction to call it
 * the same.
 */
export function traceConstruction(
  input: SolveInput,
  names: readonly { at: V3; name: string }[] = [],
  auxiliaryCarrierLimit?: number,
): TraceOutcome {
  const work = traceWork(input, names, null, auxiliaryCarrierLimit);
  if (!work.ok) return work;
  if ('full' in work) return work.full;
  return { ok: false, error: mismatchFor(), search: work.search, carrierGeneration: work.carrierGeneration };
}

/**
 * The trace of the cutting plane on one plane of the figure — a face or a diagonal section,
 * `carrier` by its corners — with the minimal steps that draw it, for an argument that goes on
 * inside that plane (the geometric method's ratio). `line` is two points of the trace;
 * `points` are the points the steps found, each with its provenance in `planarRatio`'s terms,
 * and the given points of the plane. The route is the requested one when it draws this trace,
 * otherwise the cheapest that does (§4.2). `names` are the letters the caller has already given to
 * points the trace may reach, as for `traceConstruction`: a corner there is called so, and no
 * auxiliary point takes the letter.
 */
export function traceOnPlane(
  input: SolveInput,
  carrier: CarrierRef,
  route?: RouteCode,
  names: readonly { at: V3; name: string }[] = [],
): PlaneTrace {
  const all = tracesOnPlane(input, carrier, names);
  if (!all.ok) return all;
  const options = all.traces;
  const shaped = (option: (typeof options)[number]) => ({ ...option, code: option.route });
  return (
    (route && options.find((option) => routeKey(option.route) === routeKey(route))) ||
    options.reduce((best, option) => (compareRoutes(shaped(option), shaped(best)) < 0 ? option : best))
  );
}

/**
 * Every route by which the trace method draws the trace on `carrier`, as `traceOnPlane` hands
 * one on: the faces alone, or through the diagonal sections a walk needs. The geometric method
 * argues on each (stage 7, E): a trace that reaches the carrier through another section may put a
 * different point on the drawing — the textbook's point beyond the figure in §7 пр. 5.
 */
function tracesOnPlane(
  input: SolveInput,
  carrier: CarrierRef,
  names: readonly { at: V3; name: string }[] = [],
): { ok: true; traces: Extract<PlaneTrace, { ok: true }>[]; search?: SolveOutcome['search'] } | Extract<PlaneTrace, { ok: false }> {
  const work = traceWork(
    input,
    names,
    carrier.points.map((point) => point.position),
  );
  if (!work.ok) return work;
  // A plane through a face is that face: it has no trace to draw on another plane of the figure.
  if (!('partial' in work))
    return {
      ok: false,
      error: tr('Секущая плоскость совпадает с плоскостью грани, и следа на плоскости {{0}} метод следов не строит.', [
        carrierName(carrier),
      ]),
    };
  return {
    ok: true,
    search: work.search,
    traces: work.partial.map((option) => ({
      ok: true,
      carrierGeneration: work.carrierGeneration,
      search: work.search,
      steps: option.steps,
      line: option.line,
      points: option.points,
      known: option.known,
      built: option.built,
      shape: option.shape,
      carrier: option.carrier,
      route: option.code,
      label: option.label,
    })),
  };
}

/** Retain each actual construction invocation, including repeated carrier discovery on different planes. */
function combinedTraceSearch(searches: readonly SolveOutcome['search'][]): SolveOutcome['search'] {
  const generation = searches.flatMap(
    (search, index) =>
      (search && 'generation' in search ? search.generation : undefined)?.map((stage) => ({ ...stage, id: `${stage.id}:${index + 1}` })) ??
      [],
  );
  return generation.length
    ? noSearchDiagnostics(
        'traces',
        'deterministic-construction',
        generation.some((stage) => stage.capHit) ? 'generation-budget' : undefined,
        generation,
      )
    : undefined;
}

function traceWork(
  input: SolveInput,
  names: readonly { at: V3; name: string }[],
  target: readonly V3[] | null,
  auxiliaryCarrierLimit?: number,
): Work {
  const prepared = traceContext(input, names, target, auxiliaryCarrierLimit);
  if ('stop' in prepared) return prepared.stop;
  const { ctx } = prepared;
  const work = traceWorkOnContext(ctx, target);
  const generation = ctx.carrierGeneration;
  if (!generation) return work;
  const evidence = {
    carrierGeneration: generation,
    search: noSearchDiagnostics('traces', 'deterministic-construction', generation.capHit ? 'generation-budget' : undefined, [
      {
        id: 'trace-carriers',
        examined: generation.candidatesExamined,
        generated: generation.produced,
        capHit: generation.capHit,
        limits: { carriers: generation.limit },
      },
    ]),
  };
  return 'full' in work ? { ...work, ...evidence, full: { ...work.full, ...evidence } } : { ...work, ...evidence };
}

function traceWorkOnContext(ctx: TraceContext, target: readonly V3[] | null): Work {
  // Routes use native faces alone, one justified auxiliary carrier, or a pair.
  const targetFace = target
    ? ([...ctx.read.faces, ...ctx.sections].find(
        (carrier) => carrier.vertices.length === target.length && target.every((at) => carrier.vertices.some((v) => vEq(v, at))),
      ) ?? null)
    : null;
  if (target && !targetFace) {
    return {
      ok: false,
      error: ctx.carrierGeneration?.capHit
        ? tr('Площадка проверила не все вспомогательные плоскости: поиск построения этого сечения не завершён. {{0}}', [ctx.chooseOther])
        : tr(
            'Площадка пока не строит след на этой вспомогательной плоскости по данным задачи, либо она параллельна секущей плоскости. {{0}}',
            [ctx.chooseOther],
          ),
    };
  }
  const runs: { route: Face[]; run: RouteRun }[] = [];
  const attempt = (route: Face[]): string | null => {
    const result = runRoute(ctx, route, targetFace);
    if (!result.ok) return result.error;
    // A route names the sections it draws in; one whose walk never needed them is the face route again.
    if (result.run.used.length === route.length) runs.push({ route, run: result.run });
    return null;
  };
  const faceError = attempt([]);
  for (const section of ctx.sections) attempt([section]);
  if (runs.length === 0) {
    for (let i = 0; i < ctx.sections.length; i += 1)
      for (let j = i + 1; j < ctx.sections.length; j += 1) attempt([ctx.sections[i], ctx.sections[j]]);
  }
  if (runs.length === 0)
    return {
      ok: false,
      error: ctx.carrierGeneration?.capHit
        ? tr('Площадка проверила не все вспомогательные плоскости: поиск построения этого сечения не завершён. {{0}}', [ctx.chooseOther])
        : (faceError ?? ctx.mismatch),
    };
  const described = runs.map(({ route, run }) => ({
    run,
    code: { kind: 'traces', sections: route.map((section) => section.refs.map((point) => point.id)) } as RouteCode,
    label:
      route.length === 0
        ? routeLabels.tracesFaces()
        : route.some((section) => section.section?.auxiliary)
          ? routeLabels.tracesAuxiliaryPlanes(route.map((section) => section.name.display))
          : routeLabels.tracesSections(route.map((section) => section.name.display)),
    shape: run.shape,
    steps: run.steps,
  }));
  if (targetFace) {
    const carrier = carrierRef(targetFace);
    return {
      ok: true,
      partial: described.map(({ run, code, label, shape, steps }) => ({
        code,
        label,
        shape,
        steps,
        line: run.plane!.line,
        points: run.plane!.points,
        known: run.known,
        built: run.built,
        carrier,
      })),
    };
  }
  const routes: TraceRoute[] = described.map(({ run, code, label, shape, steps }) => ({
    code,
    label,
    shape,
    steps,
    built: run.built,
    known: run.known,
  }));
  const best = routes.reduce((chosen, option) => (compareRoutes(option, chosen) < 0 ? option : chosen));
  return {
    ok: true,
    full: {
      ok: true,
      steps: best.steps,
      polygon: ctx.polygon,
      labels: ctx.sectionLabels,
      built: best.built,
      known: best.known,
      code: best.code,
      shape: best.shape,
      routes,
    },
  };
}

type SegmentPlaneRoute = RouteOption & {
  continuation: Extract<MethodSolveOutcome, { ok: true }>;
  rank?: ProofRank;
};

/** Retained proofs use the base complete-proof objective throughout the trace measurement domain (D-100). */
function compareSegmentPlaneRoutes(first: SegmentPlaneRoute, second: SegmentPlaneRoute): number {
  if (first.rank && second.rank) {
    return compareProofRank(first.rank, second.rank) || compare(routeKey(first.code), routeKey(second.code));
  }
  return compareRoutes(first, second);
}

/**
 * A plane's division ratio or the length to its intersection, through a retained planar trace.
 *
 * A native edge is met at a corner
 * of its section. The construction is the trace on a face that holds the edge, with the steps
 * it needs (`tracesOnPlane`): it ends where the meeting point is a point of the drawing, and
 * the rest of the section is not drawn. A checked continuation derives the measure from the
 * retained construction. The geometric method requires this certificate; the trace method
 * may retain an explicitly identified coordinate continuation. A spatial line uses a retained
 * trace in an admitted auxiliary plane through it, with one additional parallel-carrier
 * intersection where similarity and Menelaus establish the directed share (D-091).
 */
export function solveSegmentPlaneByTraces(kind: 'segment-plane-ratio' | 'segment-plane-length', input: SolveInput): MethodSolveOutcome {
  const schoolOnly = input.method === 'synthetic';
  const chooseCoordinate = otherMethodsTail(kind, input.method ?? 'traces');
  const fieldOrError = planeOfSlot(input, 'plane');
  if (typeof fieldOrError === 'string') return { ok: false, error: fieldOrError };
  const field = fieldOrError;
  const [a] = input.slots.from;
  const [b] = input.slots.to;
  const meeting = segmentMeetsPlane(a.position, b.position, field.plane);
  if (!meeting.ok) return { ok: false, error: tr('Точка пересечения прямой с плоскостью не найдена. ') + chooseCoordinate };
  const start = displayName(a.name);
  const end = displayName(b.name);
  const label = `${start}${end}`;

  const nameOf = (at: V3): string | undefined => (input.allPoints ?? []).find((point) => vEq(point.position, at))?.name;
  const edges = (input.faces ?? []).flatMap((face) => face.map((from, index) => ({ from, to: face[(index + 1) % face.length] })));
  const edge = edges.find(
    (candidate) => !vEq(candidate.from, candidate.to) && onLine(candidate, a.position) && onLine(candidate, b.position),
  );
  if (!edge) {
    const layerDivision = parallelPlaneDivision(kind, input);
    if (layerDivision?.ok) return layerDivision;
    const diagonalDivision = layerDivision ? null : homotheticDiagonalDivision(kind, input);
    if (diagonalDivision?.ok) return diagonalDivision;
    const auxiliary = auxiliaryPlaneDivision(kind, input, meeting);
    if (auxiliary?.ok) return auxiliary;
    const parallelDivision = auxiliary ?? layerDivision ?? diagonalDivision;
    return {
      ...(parallelDivision?.search ? { search: parallelDivision.search } : {}),
      ok: false,
      error:
        parallelDivision?.search?.outcome === 'render-error'
          ? tr(
              'Школьное доказательство пересечения отрезка {{0}} с плоскостью проверено, но площадка пока не может представить его полностью. {{1}}',
              [label, chooseCoordinate],
            )
          : tr('Для отрезка {{0}} площадка пока не получает полного школьного построения точки пересечения с плоскостью. {{1}}', [
              label,
              chooseCoordinate,
            ]),
    };
  }
  const edgeNames = [nameOf(edge.from), nameOf(edge.to)];
  const edgeName = edgeNames.every((name) => name !== undefined)
    ? (NAME_ORDER.compare(plainName(edgeNames[0]!), plainName(edgeNames[1]!)) <= 0 ? edgeNames : [...edgeNames].reverse())
        .map((name) => displayName(name!))
        .join('')
    : label;
  if (meeting.where === 'from') {
    return {
      ok: false,
      error: tr('Плоскость проходит через {{0}}: точка пересечения — сама {{1}}, и методом следов длину не найти. {{2}}', [
        start,
        start,
        chooseCoordinate,
      ]),
    };
  }
  if (!withinSegment(edge, meeting.point)) {
    return {
      ok: false,
      error: tr('Точка пересечения лежит вне ребра {{0}}, а сечение состоит из точек граней: метод следов её не строит. {{1}}', [
        edgeName,
        chooseCoordinate,
      ]),
    };
  }

  const known: Pt[] = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const { name } = meetingPointName(known, meeting);
  // A point the scene already stands at the meeting is the meeting only if replay derives that from its own
  // definition, so each such point is offered under its own identity before the fresh one; position alone proves nothing.
  const offered: Pt[] = [
    ...known.filter((point, at) => vEq(point.position, meeting.point) && known.findIndex((other) => other.id === point.id) === at),
    { id: `trace-${name}`, name, position: meeting.point },
  ];
  const read = readFaces(input, input.faces ?? [], chooseCoordinate);
  if (!read.ok) return read;
  // The two faces of the edge each carry a trace through the meeting. An auxiliary carrier may give a shorter checked proof.
  let failure: string | null = null;
  const generationSearches: SolveOutcome['search'][] = [];
  const schoolAttempts: NonNullable<SolveOutcome['search']>[] = [];
  const byRoute = new Map<string, SegmentPlaneRoute>();
  const median = medianParallelTrace(field, input.scene, read.faces, [a, b], offered.at(-1)!, known);
  const offer = (trace: Extract<PlaneTrace, { ok: true }>) => {
    // The trace must reach the meeting itself, as a point it names.
    if (!trace.points.some((entry) => vEq(entry.point.position, meeting.point))) return;
    let school = schoolSegmentPlaneContinuation(kind, input, trace, offered[0]);
    for (const point of offered.slice(1)) {
      if (school.ok) break;
      if (school.search) schoolAttempts.push(school.search);
      school = schoolSegmentPlaneContinuation(kind, input, trace, point);
    }
    if (school.search) schoolAttempts.push(school.search);
    if (!school.ok && (schoolOnly || trace === median)) return;
    const measured = school.ok ? school : solveSegmentPlane(input, kind, { before: trace.steps, prefix: 'traces-' });
    if (!measured.ok) {
      failure ??= measured.error;
      return;
    }
    const continuation: Extract<MethodSolveOutcome, { ok: true }> = school.ok
      ? school
      : {
          ...measured,
          solution: { ...measured.solution, argument: 'traces-coordinate' },
          search: {
            status: 'not-searched',
            family: 'traces',
            outcome: 'coordinate-continuation',
            schoolAttempts: school.search ? [school.search] : [],
          },
        };
    const evidence = school.ok && school.diagnostics?.kind === 'semantic-proof' ? school.diagnostics : undefined;
    const checkedRoute = evidence?.snapshot && traceMeasureRoute(evidence.snapshot, evidence.proof, trace.route);
    const rank: ProofRank | undefined = evidence && {
      cost: evidence.proof.quality?.cost ?? evidence.proof.cost,
      blocks: continuation.solution.steps.length,
      signature: proofSemanticSignature(evidence.proof),
    };
    const option: SegmentPlaneRoute = {
      code: trace.route,
      label: checkedRoute ? checkedRoute.routeLabel : trace.label,
      cost: rank?.cost ?? routeCost(trace.shape),
      shape: trace.shape,
      // A checked school route comes before one with a coordinate tail.
      finished: school.ok,
      solution: continuation.solution,
      continuation,
      rank,
    };
    const key = routeKey(option.code);
    const kept = byRoute.get(key);
    if (!kept || compareSegmentPlaneRoutes(option, kept) < 0) byRoute.set(key, option);
  };
  if (median) offer(median);
  for (const face of read.faces.filter((candidate) => inPlane(candidate, a.position) && inPlane(candidate, b.position))) {
    const traced = tracesOnPlane(input, carrierRef(face), [{ at: meeting.point, name }]);
    generationSearches.push(traced.search);
    if (!traced.ok) {
      failure ??= traced.error;
      continue;
    }
    for (const trace of traced.traces) offer(trace);
  }
  const options = [...byRoute.values()];
  const search = combinedTraceSearch(generationSearches);
  if (options.length === 0)
    return {
      ok: false,
      error:
        schoolOnly && schoolAttempts.length
          ? tr('Не удалось завершить точное школьное доказательство для этих данных. {{0}}', [chooseCoordinate])
          : (failure ?? `${MISMATCH_TEXT} ${chooseCoordinate}`),
      search: schoolAttempts.length
        ? { ...(search ?? noSearchDiagnostics('trace-measure', 'continuation-refused')), schoolAttempts }
        : search,
    };
  // Preserve the chosen route’s own proof and failed attempts; rival routes never lend evidence.
  const requested = input.route && byRoute.get(routeKey(input.route));
  const selected = requested ?? options.reduce((best, option) => (compareSegmentPlaneRoutes(option, best) < 0 ? option : best));
  const continuation = selected.continuation;
  const solution =
    options.length === 1 && !input.route ? continuation.solution : chooseRoute(options, input.route, compareSegmentPlaneRoutes);
  return {
    ...continuation,
    solution,
    search: continuation.search
      ? { ...continuation.search, ...(search && 'generation' in search && search.generation ? { generation: search.generation } : {}) }
      : search,
  };
}

/** A spatial line is cut in an auxiliary plane through it; the retained trace supplies its second line. */
function auxiliaryPlaneDivision(
  kind: 'segment-plane-ratio' | 'segment-plane-length',
  input: SolveInput,
  meeting: Extract<ReturnType<typeof segmentMeetsPlane>, { ok: true }>,
): MethodSolveOutcome | null {
  const [a] = input.slots.from,
    [b] = input.slots.to;
  const at = meeting.point;
  const { name } = meetingPointName(input.allPoints ?? [], meeting);
  const prepared = traceContext(input, [{ at, name }], null);
  if (!('ctx' in prepared)) return null;
  const candidates = [...prepared.ctx.read.faces, ...prepared.ctx.sections].filter(
    (face) => inPlane(face, a.position) && inPlane(face, b.position),
  );
  let refused: MethodSolveOutcome | null = null;
  for (const face of candidates) {
    const trace = traceOnPlane(input, carrierRef(face), input.route, [{ at, name }]);
    if (!trace.ok || (input.route && routeKey(input.route) !== routeKey(trace.route))) continue;
    const continued = schoolSegmentPlaneContinuation(kind, input, trace, { id: `trace-${name}`, name, position: at });
    if (continued.ok) return continued;
    refused ??= continued;
  }
  for (const face of candidates)
    for (const trace of referencePlaneTraces(prepared.ctx, face, [a, b], { id: `trace-${name}`, name, position: at })) {
      if (input.route && routeKey(input.route) !== routeKey(trace.route)) continue;
      const continued = schoolSegmentPlaneContinuation(kind, input, trace, trace.points.at(-1)!.point);
      if (continued.ok) return continued;
      refused ??= continued;
    }
  return refused;
}

/**
 * The solution by the route the teacher chose, or by the cheapest (§4.2), listing every route
 * when there are two or more. `build` finishes a route's construction steps into a solution;
 * the finishing steps are the same for every route, since every route reaches the same polygon.
 */
function routed(
  construction: Extract<TraceOutcome, { ok: true }>,
  input: SolveInput,
  build: (route: TraceRoute) => Solution | null,
): Solution | null {
  // Only the route that is shown is built: a measurement is as costly as a derivation, and the other routes appear in the list by code, label and cost alone.
  // A route whose measurement fails when it is reached is dropped, and the choice is made again among the rest.
  for (let routes = construction.routes; routes.length > 0;) {
    const options: RouteOption[] = routes.map((route) => {
      let built: Solution | null | undefined;
      return {
        code: route.code,
        label: route.label,
        cost: routeCost(route.shape),
        shape: route.shape,
        get solution(): Solution {
          built ??= build(route);
          if (!built) throw new UnmeasuredRoute(route);
          return built;
        },
      };
    });
    try {
      // One route and no choice to honour: the solution stays as it was before routes existed.
      return options.length === 1 && !input.route ? options[0].solution : chooseRoute(options, input.route);
    } catch (error) {
      if (!(error instanceof UnmeasuredRoute)) throw error;
      routes = routes.filter((route) => route !== error.route);
    }
  }
  return null;
}

/** Thrown by a route's lazy solution when the measurement could not place the section's vertices on the figure's edges. */
class UnmeasuredRoute extends Error {
  constructor(readonly route: TraceRoute) {
    super('unmeasured route');
  }
}

/** The completed contour also lists its vertices; both are the same construction conclusion. */
function finishConstructionContour(proved: readonly SolutionStep[], vertices: SolutionStep): SolutionStep[] {
  const closing = proved.at(-1);
  if (closing?.id !== 'traces-close') return [...proved, vertices];
  return [...proved.slice(0, -1), { ...closing, lines: [...new Set([...closing.lines, ...vertices.lines])] }];
}

/** The trace method as a solver: the construction, then the same measurement every method ends with. */
export function solveTraces(
  kind: TaskKind,
  input: SolveInput,
  measure: TraceMeasure,
  proveVertices: TraceVertexProofs,
): MethodSolveOutcome {
  const outcome = solveTracesFor(kind, input, measure, proveVertices);
  return outcome.ok
    ? { ...outcome, solution: { ...outcome.solution, steps: withDistinctTitles(outcome.solution.steps) } }
    : { ...outcome, error: bindRefusalKind(outcome.error, kind) };
}

function solveTracesFor(kind: TaskKind, input: SolveInput, measure: TraceMeasure, proveVertices: TraceVertexProofs): MethodSolveOutcome {
  if (input.surfaceError) return { ok: false, error: input.surfaceError };
  if (kind === 'segment-plane-ratio' || kind === 'segment-plane-length') return solveSegmentPlaneByTraces(kind, input);
  if (kind === 'construct-parallel-sections') return solveParallelSections(input, proveVertices);
  const school = kind === 'construct-section' ? sectionConstructionOutcome(kind, { ...input, method: 'traces' })! : null;
  if (school?.ok) return school;
  const construction = traceConstruction(input);
  if (!construction.ok) return school ?? construction;
  const finish = (outcome: SolveOutcome): SolveOutcome => ({ ...outcome, ...(construction.search ? { search: construction.search } : {}) });
  if (kind === 'construct-section') {
    // A walk the source boundary search has no proof for still answers with its own construction, every corner displayed and checked.
    const { step, polygonCue, corners } = verticesStep(construction.polygon, construction.labels, tr('Сечение построено: его вершины.'));
    const solution = routed(construction, input, (route) => {
      const proved = proveVertices(input, route);
      if (!proved) return null;
      const placed = withTriangleTraceLandings(input, route, proved);
      const contour = placed.mergedContour ? { ...step, lines: [`${step.lines[0]}\\to ${construction.labels[0].tex}`] } : step;
      return {
        question: getTaskSpec(kind).title,
        steps: finishConstructionContour(placed.steps, contour),
        ...constructedSection(construction.polygon, construction.labels),
        cues: [polygonCue, ...corners],
        warnings: [],
      };
    });
    return solution ? finish({ ok: true, solution }) : school!;
  }
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  // The construction is the method's own. What it measures (the area, or what the polygon is called)
  // is read from the vertices the construction located (`traceMeasurement.ts`), route by route.
  let hasJustifiedRoute = false;
  const solution = routed(construction, input, (route) => {
    if (!proveVertices(input, route)) return null;
    hasJustifiedRoute = true;
    const measured = measure(kind === 'section-kind' ? 'section-kind' : 'section', input, {
      route,
      polygon: construction.polygon,
      labels: construction.labels,
    });
    if (!measured) return null;
    return {
      question: getTaskSpec(kind === 'section-kind' ? kind : 'section').title,
      ...(measured.argument ? { argument: measured.argument } : {}),
      steps: measured.steps,
      answerTex: measured.answerTex,
      ...(measured.answerText === undefined ? {} : { answerText: measured.answerText }),
      cues: measured.cues,
      warnings: [],
    };
  });
  return finish(
    solution
      ? { ok: true, solution }
      : {
          ok: false,
          error: !hasJustifiedRoute
            ? `${TRACE_VERTEX_UNSUPPORTED} ${chooseOtherMethods()}`
            : tr('Площадка пока не выводит точное измерение этого сечения.') + ' ' + chooseOtherMethods(),
        },
  );
}

/**
 * «Построить параллельные сечения» by the trace method: through each of the two skew lines a
 * plane parallel to the other, and the section of the figure by each, built the way the
 * one-plane section is (`traceConstruction`, whose premises hold the parallel from the start).
 * The second construction's steps carry the prefix `beta-`, so every step id is unique; its
 * letters are chosen after the first's, so no two points of the solution share one.
 */
function solveParallelSections(input: SolveInput, proveVertices: TraceVertexProofs): SolveOutcome {
  const pair = parallelSectionsGate(input);
  if (typeof pair === 'string') return { ok: false, error: pair };
  const { alpha, beta, alphaPolygon, betaPolygon } = pair;
  const labels = pairLabels(input, pair);
  const compact = (steps: SolutionStep[], search?: SolveOutcome['search']): SolveOutcome => ({
    ok: true,
    ...(search && { search }),
    solution: {
      question: getTaskSpec('construct-parallel-sections').title,
      steps,
      ...constructedPair(labels.alpha, labels.beta),
      cues: pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta),
      warnings: [],
    },
  });
  const run = (given: GivenPlane, known: readonly Pt[] | undefined) => {
    const own: SolveInput = {
      ...input,
      allPoints: known === undefined ? input.allPoints : [...(input.allPoints ?? []), ...known],
      slots: { ...input.slots, plane: given.through },
      planes: { ...input.planes, plane: given },
    };
    return { own, construction: traceConstruction(own) };
  };
  const { own: firstInput, construction: first } = run(alpha, undefined);
  if (!first.ok) return first;
  // The letters the first construction gave its auxiliary points are taken for the second.
  const auxiliary: Pt[] = first.built
    .filter((point) => point.kind === 'aux')
    .map((point, index) => ({ id: `trace-alpha-aux-${index}`, name: plainName(point.label.display), position: point.at }));
  const { own: secondInput, construction: second } = run(beta, [...alphaCorners(alphaPolygon, labels.alpha), ...auxiliary]);
  const search = combinedTraceSearch([first.search, second.search]);
  if (!second.ok) return { ...second, search };

  const checkedSteps = (own: SolveInput, construction: Extract<TraceOutcome, { ok: true }>) => {
    const route = construction.routes.find((candidate) => candidate.steps === construction.steps);
    return route ? proveVertices(own, route) : null;
  };
  const firstProved = checkedSteps(firstInput, first),
    secondProved = checkedSteps(secondInput, second);
  if (!firstProved || !secondProved) return { ok: false, error: `${TRACE_VERTEX_UNSUPPORTED} ${chooseOtherMethods()}`, search };

  const compactSteps = nativeDiagonalPairSteps(input, pair, labels, [first, second]) ?? transferredPairSteps(input, pair, labels, first);
  if (compactSteps) return compact(compactSteps, search);

  const [a, c] = alpha.through;
  const [b, d] = beta.through;
  const l1 = escapeName(a.name) + escapeName(c.name);
  const l2 = escapeName(b.name) + escapeName(d.name);
  const heading: SolutionStep = {
    id: 'trace-pair-directions',
    title: tr('Секущие плоскости α и β'),
    lines: [`\\alpha\\supset ${l1},\\quad \\alpha\\parallel ${l2}`, `\\beta\\supset ${l2},\\quad \\beta\\parallel ${l1}`],
    note: tr('Через каждую из скрещивающихся прямых проводим плоскость параллельно другой. Для каждой прямой такая плоскость единственна.'),
    cues: [segmentCue(a, c, 'a'), segmentCue(b, d, 'b')],
  };
  const block = (construction: Extract<TraceOutcome, { ok: true }>, proved: readonly SolutionStep[], second: boolean): SolutionStep[] => {
    const color = second ? 'b' : 'a';
    const { step } = verticesStep(construction.polygon, construction.labels, tr('Сечение построено: его вершины.'));
    const all = finishConstructionContour(proved, step).map((one) => retinted(one, color));
    // The construction calls its plane α; the second one is β, and its steps must say so.
    const asBeta = (one: SolutionStep): SolutionStep => ({
      ...one,
      id: `beta-${one.id}`,
      title: one.title.replaceAll('α', 'β'),
      lines: one.lines.map((line) => line.replaceAll('\\alpha', '\\beta')),
      ...(one.note === undefined ? {} : { note: one.note.replaceAll('α', 'β') }),
    });
    // Both blocks follow the same steps on different planes, so each title says whose section it belongs to.
    const owned = (one: SolutionStep): SolutionStep => ({
      ...one,
      title: tr('{{0}} — {{1}} сечение', [one.title, second ? tr('второе') : tr('первое')]),
    });
    return (second ? all.map(asBeta) : all).map(owned);
  };

  return {
    ok: true,
    search,
    solution: {
      question: getTaskSpec('construct-parallel-sections').title,
      steps: [
        heading,
        ...block(first, firstProved, false),
        ...block(second, secondProved, true),
        parallelPlanesByLinesStep(
          alpha,
          beta,
          { alpha: alphaPolygon, beta: betaPolygon },
          labels,
          pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta),
        ),
      ],
      ...constructedPair(labels.alpha, labels.beta),
      cues: pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta),
      warnings: [],
    },
  };
}
