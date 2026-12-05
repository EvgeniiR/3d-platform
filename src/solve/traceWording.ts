import { crossLines } from '../geometry/cross';
import { plainName } from '../math/format';
import { radIsZero, radSign } from '../math/rad';
import { beyondEdge, type V3, vDot, vEq, vSub } from '../math/vec3';
import { nameLabel } from './helpers';
import { type StepKind } from './routes';
import { type Cue } from './types';
import { Face, FaceEdge, Introduced, PremiseDirection, Trace, TraceLine, WalkState } from './traceTypes';
import { inPlane, onLine, pointKey, withinSegment } from './traceFaces';
import {
  carrierEvent,
  edgeIn,
  edgePlaceEvent,
  membershipEvent,
  nativeTraceLanding,
  premiseEvent,
  triangleTraceExit,
  parallelogramLandingEvent,
  onFace,
} from './traceSentences';
import {
  foldTraceText,
  renderTraceCrossing,
  renderTraceSection,
  renderTraceFace,
  type TraceFaceDistinctness,
  type TraceFaceReason,
} from './templates/traceDrawings';
import { inAlpha } from './traceDirections';
import { faceOf } from './traceReach';
import { extremes, introduce, outline, pointCue, previousSides, stamp } from './traceBoard';
import { Direction } from './traceTypes';

/**
 * The steps a walk writes once it knows what to draw: continuing an edge to meet a trace, and the trace
 * on a diagonal section. Each step's note is fitted to the reading budget (`NOTE_BUDGET`).
 */

/** The most continuations of edges one drawn trace's step marks beside its own (`mergeInto`). */
const MAX_MERGES = 2;

function edgeCue(edge: FaceEdge, point: Introduced, beyond: 'from' | 'to' | null): Cue {
  if (!beyond) return { kind: 'segment', from: edge.from, to: edge.to, color: 'b', label: edge.name.display };
  return {
    kind: 'segment',
    from: edge[beyond],
    to: point.at,
    color: 'b',
    dashed: true,
    label: edge[`${beyond}Name`].display + point.label.display,
  };
}

/** The active trace owns the edge extensions that locate both known and newly found exterior points. */
function edgeExtensions(face: Face, points: readonly Introduced[]): Cue[] {
  return points.flatMap((point) => {
    const edge = edgeIn(point, face);
    const end = edge && beyondEdge(edge, point.at);
    return edge && end ? [edgeCue(edge, point, end)] : [];
  });
}

/**
 * Marks the continuation of `edge` to the point `point` of a drawn trace in the step that
 * drew it, instead of a step of its own: one more formula, one clause, the two dashed
 * continuations and the point. Only while that step's sentence stays within the reading
 * budget and holds at most `MAX_MERGES` such points; otherwise the continuation is a step.
 * The point is not declared by the step (`defines` names what the step itself built),
 * since it is marked where it is first shown.
 */
function mergeInto(w: WalkState, recipe: Trace, edge: FaceEdge, point: Introduced, beyond: 'from' | 'to' | null, inside = false): boolean {
  const { board } = recipe;
  // A diagonal crossed inside the face needs no continuation, only its meeting with the trace.
  if (board.merged >= MAX_MERGES) return false;
  const folded = foldTraceText(
    {
      kind: 'fold-crossing',
      trace: { tex: recipe.tex, display: recipe.display },
      edge: edge.name,
      point: point.label,
      inside,
    },
    board.step.note ?? '',
  );
  if (!folded) return false;
  const [lo, hi] = extremes(board.shown, recipe.direction);
  const nearest = radSign(vDot(vSub(point.at, lo.at), recipe.direction)) < 0 ? lo : hi;
  board.step.lines.push(folded.line);
  board.step.note = folded.note;
  board.step.cues.push(
    { kind: 'segment', from: nearest.at, to: point.at, color: 'a', dashed: true },
    edgeCue(edge, point, beyond),
    pointCue(point, 'result'),
  );
  for (const entry of w.built) if (entry.intro === point) entry.point.stepId = board.step.id;
  board.merged += 1;
  w.merges += 1;
  if (!inside) w.shape.push('outside-point');
  board.shown.push(point);
  return true;
}

/**
 * The step that continues an edge of `source` to where its trace meets the edge's line —
 * the line reaching `into`, the neighbour across the edge unless a caller names it. The
 * line may be a side of a diagonal section: a face diagonal, which a trace may also cross
 * inside the face, with nothing to continue.
 */
export function continueEdge(w: WalkState, source: Face, edge: FaceEdge, at: V3, into?: Face): Introduced | null {
  const recipe = w.emitted.get(source.index)!;
  const direction = recipe.direction;
  const meet = crossLines(recipe.at, direction, edge.from, vSub(edge.to, edge.from));
  if (!meet.ok || !vEq(meet.at, at)) return null;
  // A point inside the edge is a vertex of the section, named by the step of the face
  // whose side ends there; reaching this line with one is a defect, not a construction.
  const inside = !w.ctx.vertexKeys.has(pointKey(at)) && withinSegment(edge, at);
  if (inside && !edge.diagonal) return null;
  const point = introduce(w, at, edge, { carrier: source, on: edge, line: recipe.line });
  const other = into ?? faceOf(w.rc, edge.other);
  const trace = recipe.tex;
  const traceDisplay = recipe.display;
  const [lo, hi] = extremes(recipe.extent, direction);
  const nearestOnTrace = radSign(vDot(vSub(at, lo.at), direction)) < 0 ? lo : hi;
  const beyond = beyondEdge(edge, at);
  const side = w.ctx.sideOf.get(source.index);
  recipe.extent.push(point);
  if (!point.vertex && mergeInto(w, recipe, edge, point, beyond, inside)) return point;
  if (point.vertex) {
    w.shape.push('listing');
    const through = renderTraceCrossing({
      kind: 'through-vertex',
      id: `traces-through-${plainName(point.label.display)}`,
      trace: { tex: trace, display: traceDisplay },
      source: carrierEvent(source),
      edge: { point: point.label, edge: edge.name, diagonal: !!edge.diagonal, beyond: null },
      point: point.label,
      contextCues: [],
      contentCues: [
        outline(source),
        ...previousSides(w),
        { kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true },
        pointCue(point, 'result'),
      ],
      defines: point.label.display,
      view: onFace(source),
    });
    w.steps.push(through);
    stamp(w, through);
    return point;
  }
  w.shape.push(inside ? 'listing' : 'outside-point');
  const continued = renderTraceCrossing({
    kind: 'continue-edge',
    id: `traces-continue-${plainName(edge.fromName.display)}-${plainName(edge.toName.display)}`,
    trace: { tex: trace, display: traceDisplay },
    source: carrierEvent(source),
    other: carrierEvent(other),
    inside,
    nearer: beyond ? edge[`${beyond}Name`] : edge.fromName,
    point: point.label,
    edge: { point: point.label, edge: edge.name, diagonal: !!edge.diagonal, beyond: beyond ? edge[`${beyond}Name`] : null },
    contextCues: [],
    contentCues: [
      outline(source),
      ...previousSides(w),
      ...(side
        ? [{ kind: 'segment', from: side[0], to: side[1], color: 'result' } as Cue]
        : [{ kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true } as Cue]),
      { kind: 'segment', from: nearestOnTrace.at, to: at, color: 'a', dashed: true },
      edgeCue(edge, point, beyond),
      pointCue(point, 'result'),
    ],
    defines: point.label.display,
    view: onFace(source),
  });
  w.steps.push(continued);
  stamp(w, continued);
  return point;
}

/**
 * The trace on a diagonal section: through its two known points, or through one along a
 * premise, cut on the lines of its sides — every meeting inside the section, and the one a
 * caller needs (`wanted`) beyond it. The section is new to the class, so the step first
 * says why the plane is one, in a step of its own when one sentence would be too long.
 */
export function drawSection(
  w: WalkState,
  section: Face,
  ready: Introduced[],
  parallel: PremiseDirection | null,
  direction: V3,
  line: TraceLine,
  wanted?: FaceEdge,
): void {
  const [a, b] = ready;
  // The trace lies in α: α holds the known points, and the premise is parallel to α.
  if (!radIsZero(vDot(w.ctx.alpha.normal, direction)) || !ready.every((point) => inAlpha(w.ctx, point.at))) {
    w.failure = w.ctx.mismatch;
    return;
  }
  const hits: { point: Introduced; edge: FaceEdge; inside: boolean }[] = [];
  const mark = (edge: FaceEdge): void => {
    const at = w.ctx.edgePoints.get(edge.key);
    if (!at || ready.some((point) => vEq(point.at, at)) || hits.some((hit) => vEq(hit.point.at, at))) return;
    hits.push({ point: introduce(w, at, edge, { carrier: section, on: edge, line }), edge, inside: withinSegment(edge, at) });
  };
  for (const edge of section.edges) {
    const at = w.ctx.edgePoints.get(edge.key);
    if (at && withinSegment(edge, at)) mark(edge);
  }
  const needed = wanted && section.edges.find((edge) => edge.key === wanted.key);
  if (needed) mark(needed);
  // A trace along a premise is named by the known point and a point it is cut in.
  if (parallel && hits.length === 0) for (const edge of section.edges) if (hits.length === 0) mark(edge);
  if (parallel && hits.length === 0) {
    w.failure = w.ctx.mismatch;
    return;
  }
  const ends: [Introduced, Introduced] = parallel ? [a, hits[0].point] : [a, b];
  const trace = `${ends[0].label.tex}${ends[1].label.tex}`;
  const traceDisplay = `${ends[0].label.display}${ends[1].label.display}`;
  const name = section.name;
  const contextCues: Cue[] = [outline(section), ...previousSides(w)];
  const cues: Cue[] = [];
  let reference = parallel?.premise.name ?? null;
  if (parallel) {
    if (parallel.along) {
      reference = !onLine(parallel.along, a.at) ? parallel.along.name : parallel.premise.name;
      cues.push({ kind: 'segment', from: parallel.along.from, to: parallel.along.to, color: 'b' });
    }
    cues.push({ kind: 'segment', from: parallel.premise.from, to: parallel.premise.to, color: 'b', label: parallel.premise.name.display });
  }
  const extent = [...ready, ...hits.map((hit) => hit.point)];
  const [lo, hi] = extremes(extent, direction);
  cues.push(
    ...edgeExtensions(section, extent),
    ...hits
      .filter(({ edge }) => edge.diagonal)
      .map(({ edge }): Cue => ({
        kind: 'segment',
        from: edge.from,
        to: edge.to,
        color: 'aux',
        label: edge.name.display,
      })),
    { kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true, label: traceDisplay },
    ...ready.map((point) => pointCue(point, 'a')),
    ...hits.map((hit) => pointCue(hit.point, 'result')),
  );
  const event = {
    kind: 'diagonal-trace' as const,
    id: `traces-section-${plainName(name.display)}`,
    planeId: `traces-section-${plainName(name.display)}-plane`,
    section: name,
    alpha: w.first ? w.ctx.alphaTex : undefined,
    first: membershipEvent(a, section),
    trace: { tex: trace, display: traceDisplay },
    hits: hits.map((hit) => ({ point: hit.point.label, edge: hit.edge.name, inside: hit.inside })),
    reason: parallel
      ? { kind: 'parallel' as const, premise: parallel.premise, along: parallel.along, reference: reference!, reason: parallel.reason }
      : { kind: 'join' as const, second: membershipEvent(b, section) },
    evidence: section.section!,
    contextCues,
    contentCues: cues,
    view: onFace(section),
    ...(hits.length > 0 && !w.ctx.known.some((point) => vEq(point.position, hits[0].point.at))
      ? { defines: hits[0].point.label.display }
      : {}),
  };
  const rendered = renderTraceSection(event),
    step = rendered.step;
  if (rendered.plane) w.steps.push(rendered.plane);
  w.steps.push(step);
  stamp(w, step);
  w.shape.push(
    section.section?.auxiliary ? 'aux-plane' : 'diagonal-section',
    'trace',
    ...hits.filter((hit) => !hit.inside).map((): StepKind => 'outside-point'),
  );
  w.first = false;
  w.emitted.set(section.index, {
    at: a.at,
    direction,
    tex: trace,
    display: traceDisplay,
    extent,
    board: { step, merged: 0, shown: [...extent] },
    shown: { tex: trace, display: traceDisplay, from: lo.at, to: hi.at },
    line,
    ends,
  });
}

/** What the walk has settled about one trace on a face, ready to be worded and recorded as a step. */
export interface FaceTrace {
  face: Face;
  /** The points the trace passes through that were on the board already (one with a parallel, two otherwise). */
  a: Introduced;
  b: Introduced;
  ready: Introduced[];
  /** The direction the definition or a drawn trace fixes, when the trace is not a join of two points. */
  parallel: Direction | null;
  /** The drawn trace a parallel comes from. */
  carrier: Trace | null;
  direction: V3;
  line: TraceLine;
  /** The side of the section the trace gives inside the face; none on a face plane the section does not cross. */
  side: [V3, V3] | undefined;
  /** The ends of that side, as points of the board. */
  endpoints: Introduced[];
  /** The meeting with an edge's line that names a parallel on a face the section does not cross. */
  marked: Introduced | null;
}

/** An established cutting-plane point or direction can distinguish it from a native face plane. */
function traceFaceDistinctness(w: WalkState, face: Face, cues: Cue[]): TraceFaceDistinctness | undefined {
  const point = w.ctx.givenIntro.find((p) => !inPlane(face, p.at));
  if (point) {
    cues.push(pointCue(point, 'b'));
    return { kind: 'point', point: point.label };
  }
  for (const premise of w.ctx.premises) {
    if (premise.plane) continue;
    const from = face.refs.find((vertex) => vEq(vertex.position, premise.from));
    const to = face.refs.find((vertex) => vEq(vertex.position, premise.to));
    if (!!from === !!to) continue;
    const [inFace, otherEnd] = from ? [from, premise.to] : [to!, premise.from];
    const outside = w.ctx.known.find((p) => vEq(p.position, otherEnd));
    if (!outside || !w.ctx.vertexKeys.has(pointKey(otherEnd)) || inPlane(face, otherEnd)) continue;
    cues.push({ kind: 'segment', from: premise.from, to: premise.to, color: 'b', label: premise.name.display });
    return { kind: 'direction', line: premise.name, inFace: nameLabel(inFace.name), outside: nameLabel(outside.name) };
  }
  // A stamp can cover several points. Reuse a native corner only if its earlier trace step actually marks it.
  const earlierCorner = [...w.built]
    .reverse()
    .find(
      ({ point, intro }) =>
        point.kind === 'corner' &&
        !!intro.origin &&
        !!point.stepId &&
        inAlpha(w.ctx, point.at) &&
        !inPlane(face, point.at) &&
        w.steps.some(
          (step) =>
            step.id === point.stepId &&
            step.cues.some(
              (cue) => cue.kind === 'point' && cue.color === 'result' && cue.label === point.label.display && vEq(cue.at, point.at),
            ),
        ),
    );
  if (!earlierCorner) return;
  cues.push(pointCue(earlierCorner.intro, 'b'));
  return { kind: 'point', point: earlierCorner.point.label };
}

/**
 * Words the trace on a face: its title, formulas and sentence, within the reading budget, and
 * records it on the board for the steps that follow.
 */
export function writeFaceTrace(w: WalkState, drawn: FaceTrace): void {
  const { face, a, b, ready, parallel, carrier, direction, line, side, endpoints, marked } = drawn;
  // The side is named from the trace's own points outward: the trace MN gives the side
  // MN, and the side found from M and an auxiliary X is «MP₁», not «P₁M».
  endpoints.sort((left, right) => {
    const own = (p: Introduced) => (p === a ? 0 : p === b ? 1 : 2);
    return own(left) - own(right) || radSign(vDot(vSub(left.at, right.at), direction));
  });
  const extent = [...ready, ...endpoints, ...(marked ? [marked] : [])];
  const [lo, hi] = extremes(extent, direction);
  const sideName = side ? `${endpoints[0].label.display}${endpoints[1].label.display}` : '';
  // A parallel trace on a crossed face is named by the side's ends, elsewhere by its point and its meeting.
  const [traceFrom, traceTo] = !parallel ? [a, b] : side ? endpoints : [a, marked!];
  const trace = `${traceFrom.label.tex}${traceTo.label.tex}`;
  const traceDisplay = `${traceFrom.label.display}${traceTo.label.display}`;
  const fresh = marked ? [marked] : endpoints.filter((p) => !ready.includes(p));
  const contextCues: Cue[] = [outline(face), ...previousSides(w)];
  const cues: Cue[] = [];
  const landedOn = marked ?? fresh.find((p) => p.vertex && !vEq(p.at, a.at)) ?? null;
  const shared = parallel ? undefined : face.edges.find((edge) => onLine(edge, a.at) && onLine(edge, b.at));
  let reason: TraceFaceReason;
  let landing: ReturnType<typeof parallelogramLandingEvent> = null;
  if (!parallel && shared && side) reason = { kind: 'shared-edge', edge: shared.name };
  else if (!parallel) reason = { kind: 'join' };
  else if (parallel.kind === 'premise') {
    const event = premiseEvent(parallel, face, a, trace);
    const verified =
      side && !face.section && landedOn && !event.premise.plane ? nativeTraceLanding(w.ctx, a, event.premise, landedOn) : null;
    if (verified) {
      reason = { kind: 'native-parallelogram', premise: event.premise, ...verified };
      for (const entry of w.built) {
        if (entry.intro === landedOn && !entry.point.stepId) entry.point.vertexIncidenceProved = true;
      }
    } else {
      landing = parallelogramLandingEvent(w.ctx, face, a, event.segment, landedOn);
      reason = { kind: 'premise', event };
    }
  } else {
    const reference = parallel.kind === 'faces' ? carrier!.shown : onLine(parallel.along, a.at) ? parallel.edge.name : parallel.along.name;
    const segment = parallel.kind === 'faces' ? carrier!.shown : onLine(parallel.along, a.at) ? parallel.edge : parallel.along;
    landing = parallelogramLandingEvent(w.ctx, face, a, segment, landedOn);
    reason =
      parallel.kind === 'line'
        ? { kind: 'parallel-line', edge: parallel.edge, along: parallel.along, reference, reason: parallel.reason }
        : { kind: 'parallel-faces', carrier: parallel.carrier.name, shown: carrier!.shown, reference, reason: parallel.reason };
  }
  const spans = side && ((vEq(lo.at, side[0]) && vEq(hi.at, side[1])) || (vEq(lo.at, side[1]) && vEq(hi.at, side[0])));
  if (!spans) cues.push({ kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true });
  if (side) cues.push({ kind: 'segment', from: side[0], to: side[1], color: 'result', label: sideName });
  cues.push(...edgeExtensions(face, extent), ...ready.map((p) => pointCue(p, 'a')), ...fresh.map((p) => pointCue(p, 'result')));
  const exit = side && reason.kind === 'join' ? triangleTraceExit(face, a, b, fresh) : null;
  const sharedEdgeWitness = reason.kind === 'shared-edge' ? w.ctx.givenIntro.find((point) => !inPlane(face, point.at)) : undefined;
  if (sharedEdgeWitness) cues.push(pointCue(sharedEdgeWitness, 'b'));
  const distinct =
    reason.kind === 'join'
      ? traceFaceDistinctness(w, face, cues)
      : sharedEdgeWitness && { kind: 'point' as const, point: sharedEdgeWitness.label };
  const step = renderTraceFace({
    kind: 'face-trace',
    id: `traces-face-${plainName(face.name.display)}`,
    face: face.name,
    alpha: w.first ? w.ctx.alphaTex : undefined,
    first: membershipEvent(a, face),
    second: parallel ? null : membershipEvent(b, face),
    trace: { tex: trace, display: traceDisplay },
    side: side ? sideName : null,
    fresh: fresh.map((p) => membershipEvent(p, face)),
    exit,
    locateOnLine: face.edges.length > 3 && !!side,
    distinct,
    reason,
    landing,
    marked: marked ? edgePlaceEvent(marked, face) : null,
    contextCues,
    contentCues: cues,
    view: onFace(face),
    ...(fresh.length > 0 && !fresh[0].given && !w.ctx.known.some((point) => vEq(point.position, fresh[0].at))
      ? { defines: fresh[0].label.display }
      : {}),
  });
  w.steps.push(step);
  stamp(w, step);
  w.shape.push('trace');
  w.first = false;
  w.emitted.set(face.index, {
    at: a.at,
    direction,
    tex: trace,
    display: traceDisplay,
    extent,
    board: { step, merged: 0, shown: [...extent] },
    line,
    ends: [traceFrom, traceTo],
    shown: side
      ? { tex: `${endpoints[0].label.tex}${endpoints[1].label.tex}`, display: sideName, from: endpoints[0].at, to: endpoints[1].at }
      : { tex: trace, display: traceDisplay, from: lo.at, to: hi.at },
  });
  if (side) w.foundSides.push(side);
}
