import { tr } from '../i18n/messages';
import { crossLines } from '../geometry/cross';
import { type V3, vEq, vSub } from '../math/vec3';
import { nameLabel } from './helpers';
import { type KnownPoint } from './planarRatio';
import { type StepKind } from './routes';
import { type Pt, type SolutionStep } from './types';
import {
  BuiltPoint,
  Candidate,
  Direction,
  Face,
  FaceEdge,
  INEXPRESSIBLE,
  Introduced,
  Origin,
  PremiseDirection,
  RouteState,
  TRACE_STUCK,
  Trace,
  TraceLine,
  Walk,
  WalkState,
} from './traceTypes';
import { inPlane, onLine, pointKey, withinSegment } from './traceFaces';
import { premiseDirections } from './traceDirections';
import { auxLetters } from './traceContext';
import { directionsOn, faceOf, sectionReach } from './traceReach';
import { howOf, introduce, ptOf, traceHow } from './traceBoard';
import { continueEdge, drawSection } from './traceWording';
import { writeFaceTrace } from './traceWording';

/**
 * One walk round the section: which trace to draw next on which face, what it costs the class to reach
 * its points, and the order in which faces are drawn, first the ones a face needs. The wording of the
 * steps is in `traceWording.ts`.
 */

/** The price of a corner whose side a given point and a premise draw at once (`candidatesFor`). */
const PREMISE_FIRST_COST = 2.5;

/** The price of drawing a trace by a parallel rather than by a second point (`directionCost`). */
const PARALLEL_COST = 2;

/**
 * One walk around the section from the starting side, forward or backward along the
 * cycle of sides. Each walk starts from a clean board: its own points, its own letters.
 */
export function walk(rc: RouteState, forward: boolean): Walk {
  const w = { rc, ctx: rc.ctx } as WalkState;

  const onBoard = new Map(w.ctx.introduced);
  w.onBoard = onBoard;
  const allocateAux = auxLetters(w.ctx);
  w.allocateAux = allocateAux;
  w.outOfTurn = 0;
  w.merges = 0;
  const steps: SolutionStep[] = [];
  w.steps = steps;
  const emitted = new Map<number, Trace>();
  w.emitted = emitted;
  const foundSides: [V3, V3][] = [];
  w.foundSides = foundSides;
  const built: { point: Omit<BuiltPoint, 'how'>; intro: Introduced }[] = [];
  w.built = built;
  const shape: StepKind[] = [];
  w.shape = shape;
  w.first = true;

  w.failure = null;

  /*
   * Why the walk closes.
   *
   * The section Q = α ∩ P of a convex polyhedron is a convex polygon, and its boundary is
   * α ∩ ∂P. A face meets α in a point, a segment or the whole face; the last case was sent
   * away above, so every side of Q is α ∩ (one face) — or an edge of P, which two faces
   * share. Two sides of Q meet at every vertex of Q, and a straight angle is impossible:
   * a vertex of Q lies on an edge of P or on a vertex of P, and a segment of α ∩ P through
   * it in both directions would put an extreme point of P strictly inside a segment of P.
   * So from the side we stand on, the vertex ahead belongs to exactly one other side, and
   * stepping onto it never repeats a side until the first one comes back: the sides form
   * one cycle, `chainSides` is that cycle, and the loop below runs once around it.
   */
  // With a target, only its trace and what it needs: the minimal steps before it.
  for (let step = 0; !w.rc.target && step < w.rc.cycle.length && !w.failure; step += 1) {
    const side = w.rc.cycle[(w.rc.startIndex + (forward ? step : w.rc.cycle.length - step)) % w.rc.cycle.length];
    // A side two faces share is found once, by whichever of them was drawn first.
    if (side.faces.some((index) => emitted.has(index))) continue;
    const face =
      side.faces.map((index) => faceOf(w.rc, index)).find((candidate) => w.rc.traceRound.has(candidate.index)) ??
      faceOf(w.rc, side.faces[0]);
    emitFace(w, face);
  }
  if (w.rc.target) emitFace(w, w.rc.target);
  const drawn = w.rc.target ? emitted.get(w.rc.target.index) : undefined;
  if (w.rc.target && !drawn && !w.failure) w.failure = w.ctx.mismatch;

  // ─── provenance, in the planar ratio engine's terms ───
  const premisePoints = [...w.ctx.field.lines.flat(), ...(w.ctx.field.parallelTo ?? [])];
  w.premisePoints = premisePoints;
  // One board point per place (`onBoard` is keyed by position), so no two known points share a position.
  const boardKnown = [...onBoard.values()].flatMap((intro): KnownPoint[] => {
    const how = howOf(w, intro);
    return how ? [{ point: ptOf(w, intro), how }] : [];
  });
  const plane = drawn ? { line: [ptOf(w, drawn.ends[0]), ptOf(w, drawn.ends[1])] as [Pt, Pt], points: boardKnown } : null;
  return {
    steps,
    failure: w.failure,
    outOfTurn: w.outOfTurn,
    merges: w.merges,
    shape,
    plane,
    known: boardKnown,
    built: built.map(({ point, intro }) => ({
      ...point,
      how: howOf(w, intro) ?? { kind: 'vertex' },
      ...(intro.vertex && intro.origin && !intro.given ? { via: traceHow(w, intro.origin) } : {}),
    })),
    used: w.rc.route.filter((section) => emitted.has(section.index)),
  };
}

/**
 * A candidate point for the trace on `face`, with what it would cost the class to reach
 * it: nothing for a given point, 1 for a point already on the board, 3 for a point the
 * trace of an emitted face still has to be continued to, and more than 10 for one on the
 * trace of a face not drawn yet — except a corner on the side of a crossed face that a
 * given point and a premise draw at once (`PREMISE_FIRST_COST`): that side is drawn
 * anyway, from nothing before it, so drawing it first adds no step and no point off the
 * figure, which is how the board takes both parallels of «через K и L ∥ SC» before the
 * side between their ends.
 */
function premiseReady(w: WalkState, source: Face): boolean {
  return (
    w.ctx.sideOf.has(source.index) &&
    w.ctx.givenIntro.some((intro) => intro.given!.memberships.has(source.index)) &&
    premiseDirections(w.ctx, source).length > 0
  );
}

function candidatesFor(w: WalkState, face: Face): Candidate[] {
  const found = new Map<string, Candidate>();
  const offer = (candidate: Candidate) => {
    const current = found.get(candidate.intro.key);
    if (!current || candidate.cost < current.cost) found.set(candidate.intro.key, candidate);
  };
  for (const intro of w.ctx.givenIntro) if (intro.given!.memberships.has(face.index)) offer({ intro, cost: 0 });
  for (const source of w.ctx.read.faces) {
    const round = w.rc.traceRound.get(source.index);
    if (round === undefined) continue;
    for (const edge of source.edges) {
      const at = w.ctx.edgePoints.get(edge.key);
      if (!at) continue;
      const key = pointKey(at);
      const vertex = w.ctx.vertexKeys.has(key);
      const reaches = vertex ? face.vertices.some((v) => vEq(v, at)) : edge.other === face.index || source.index === face.index;
      if (!reaches) continue;
      const already = w.onBoard.get(key);
      if (already) {
        offer({ intro: already, cost: already.given ? 0 : 1 });
        continue;
      }
      const stub: Introduced = { at, key, label: w.ctx.labelAt.get(key) ?? nameLabel(''), vertex, onEdge: edge };
      if (w.emitted.has(source.index)) offer({ intro: stub, cost: 3, source, edge });
      else if (source.index !== face.index)
        offer({
          intro: stub,
          cost: premiseReady(w, source) && withinSegment(edge, at) ? PREMISE_FIRST_COST : 10 + round + 1,
          source,
          edge,
        });
    }
  }
  // Along the lines of the route's sections, priced as between faces.
  for (const reach of sectionReach(w.rc, face)) {
    const round = w.rc.traceRound.get(reach.source.index);
    if (round === undefined) continue;
    const already = w.onBoard.get(reach.key);
    if (already) {
      offer({ intro: already, cost: already.given ? 0 : 1 });
      continue;
    }
    const stub: Introduced = {
      at: reach.at,
      key: reach.key,
      label: w.ctx.labelAt.get(reach.key) ?? nameLabel(''),
      vertex: w.ctx.vertexKeys.has(reach.key),
      onEdge: reach.line,
    };
    offer({ intro: stub, cost: w.emitted.has(reach.source.index) ? 3 : 10 + round + 1, source: reach.source, edge: reach.own });
  }
  // Cheapest first; among the given points, the order of the statement, so the trace on
  // the face of «M, N, K» is called MN and not NM.
  const slot = (intro: Introduced) => (intro.given ? w.ctx.givenIntro.indexOf(intro) : w.ctx.givenIntro.length);
  return [...found.values()].sort(
    (left, right) =>
      left.cost - right.cost || slot(left.intro) - slot(right.intro) || left.intro.label.display.localeCompare(right.intro.label.display),
  );
}

/*
 * Two points or one point and a parallel.
 *
 * A trace through two points already on the board needs no theorem and no new drawing,
 * so it wins whenever it is available. Where the second point would have to be made —
 * an edge continued outside the figure to an auxiliary point, or the trace of another face
 * drawn out of turn — a parallel the figure states is shorter: one step, drawn inside the
 * face, with no point off the figure. `PARALLEL_COST` sits between the two, and the edge
 * of the plane is preferred to a parallel face at equal cost, because its parallel line
 * is an edge of the face being drawn on rather than a line on the opposite side — but
 * only when the two parallel lines share a face, whose drawing shows the parallelism
 * plainly; across the figure, a parallel face reads better. Among the edges of the face,
 * one not through the known point is taken: a line is not drawn «through C parallel
 * to BC».
 */
// A premise is the statement's own reason and needs no trace before it: the line in the
// face's plane costs the parallel alone, one carried over by the figure a little more.
function directionCost(w: WalkState, direction: Direction, through: V3): number {
  if (direction.kind === 'premise') return PARALLEL_COST + (direction.along ? 0.1 : direction.parallelFace ? 0.2 : 0);
  return (
    (w.emitted.has(direction.carrier.index) ? 0 : 10 + w.rc.traceRound.get(direction.carrier.index)!) +
    PARALLEL_COST +
    (direction.kind === 'faces'
      ? 0.5
      : (onLine(direction.along, through) ? 0.2 : 0) +
        (w.ctx.read.faces.some(
          (f) =>
            inPlane(f, direction.edge.from) &&
            inPlane(f, direction.edge.to) &&
            inPlane(f, direction.along.from) &&
            inPlane(f, direction.along.to),
        )
          ? 0
          : 0.6))
  );
}

/**
 * A side two faces share is an edge of both, and one trace step draws it: the second
 * face takes that trace as its own, with nothing new to show. Checked again once the
 * face's prerequisites are drawn, since drawing them may have drawn the twin.
 */
function inheritTwin(w: WalkState, face: Face): boolean {
  const own = w.ctx.sideOf.get(face.index);
  const twin =
    own &&
    [...w.emitted.entries()].find(([index]) => {
      const other = w.ctx.sideOf.get(index);
      return other && ((vEq(other[0], own[0]) && vEq(other[1], own[1])) || (vEq(other[0], own[1]) && vEq(other[1], own[0])));
    });
  if (!twin) return false;
  w.emitted.set(face.index, { ...twin[1], extent: [...twin[1].extent] });
  return true;
}

/**
 * Draws the trace on `face`, first drawing what it needs. `wanted` is the edge of this
 * face whose line a caller needs the trace's meeting with: a trace on a face plane the
 * section does not cross has no side to be named by, and is named by that meeting.
 */
function emitFace(w: WalkState, face: Face, visiting = new Set<number>(), wanted?: FaceEdge): void {
  if (w.emitted.has(face.index) || w.failure) return;
  if (inheritTwin(w, face)) return;
  if (visiting.has(face.index)) {
    w.failure = tr('Построение методом следов возвращается к грани {{0}} и не завершается. {{1}}', [face.name.display, w.ctx.chooseOther]);
    return;
  }
  if (visiting.size > 0) w.outOfTurn += 1;
  visiting.add(face.index);
  // A face not drawn yet may be drawn out of turn only from an earlier round of the
  // closure, which is what made this face reachable: that keeps the recursion finite.
  const round = w.rc.traceRound.get(face.index) ?? Number.POSITIVE_INFINITY;
  const usable = (source: Face): boolean =>
    w.emitted.has(source.index) || (!visiting.has(source.index) && (w.rc.traceRound.get(source.index) ?? Number.POSITIVE_INFINITY) < round);
  const points = candidatesFor(w, face).filter((candidate) => !candidate.source || usable(candidate.source));
  let plan: { pair: [Candidate, Candidate]; cost: number } | { point: Candidate; direction: Direction; cost: number } | null =
    points.length >= 2 ? { pair: [points[0], points[1]], cost: points[0].cost + points[1].cost } : null;
  if (points.length >= 1) {
    for (const direction of directionsOn(w.rc, face, usable)) {
      const cost = points[0].cost + directionCost(w, direction, points[0].intro.at);
      if (!plan || cost < plan.cost) plan = { point: points[0], direction, cost };
    }
  }
  if (!plan) {
    w.failure = tr('{{0}} {{1}} не строится. {{2}}', [TRACE_STUCK, face.name.display, w.ctx.chooseOther]);
    return;
  }
  const realize = (candidate: Candidate): Introduced | null => {
    if (candidate.source && !w.emitted.has(candidate.source.index)) emitFace(w, candidate.source, visiting, candidate.edge);
    if (w.failure) return null;
    let intro = w.onBoard.get(candidate.intro.key);
    if (!intro && candidate.source && candidate.edge)
      intro =
        continueEdge(
          w,
          candidate.source,
          candidate.edge,
          candidate.intro.at,
          candidate.source.section || face.section ? face : undefined,
        ) ?? undefined;
    if (!intro) {
      w.failure = w.ctx.mismatch;
      return null;
    }
    return intro;
  };
  const parallel = 'direction' in plan ? plan.direction : null;
  if (parallel && parallel.kind !== 'premise') emitFace(w, parallel.carrier, visiting);
  if (w.failure) return;
  const ready: Introduced[] = [];
  for (const candidate of 'pair' in plan ? plan.pair : [plan.point]) {
    const intro = realize(candidate);
    if (!intro) return;
    ready.push(intro);
  }
  if (inheritTwin(w, face)) return;
  const [a, b] = ready;
  const carrier = parallel && parallel.kind !== 'premise' ? w.emitted.get(parallel.carrier.index)! : null;
  const direction = !parallel
    ? vSub(b.at, a.at)
    : parallel.kind === 'premise'
      ? vSub(parallel.premise.to, parallel.premise.from)
      : parallel.kind === 'line'
        ? vSub(parallel.edge.to, parallel.edge.from)
        : carrier!.direction;
  // The segment the step prints after «∥»: the same one the premise event and the branches below name.
  const named = (): [V3, V3] => {
    if (!parallel) throw new Error('a join has no reference');
    const segment =
      parallel.kind === 'faces'
        ? carrier!.shown
        : parallel.kind === 'premise'
          ? parallel.along && !onLine(parallel.along, a.at)
            ? parallel.along
            : parallel.premise
          : onLine(parallel.along, a.at)
            ? parallel.edge
            : parallel.along;
    return [segment.from, segment.to];
  };
  const line: TraceLine = !parallel
    ? { kind: 'join', through: [a, b] }
    : {
        kind: 'parallel',
        through: a,
        named: named(),
        along:
          parallel.kind === 'premise'
            ? [parallel.premise.from, parallel.premise.to]
            : parallel.kind === 'line'
              ? [parallel.edge.from, parallel.edge.to]
              : [carrier!.shown.from, carrier!.shown.to],
      };
  const origin = (edge: FaceEdge): Origin => ({ carrier: face, on: edge, line });
  const side = w.ctx.sideOf.get(face.index);
  const endpoints: Introduced[] = [];
  for (const edge of face.edges) {
    // The construction's own operation — the trace against the edge's line — must land
    // exactly where the closure put the point; anything else is a defect, not a step.
    const at = w.ctx.edgePoints.get(edge.key) ?? null;
    const meet = crossLines(a.at, direction, edge.from, vSub(edge.to, edge.from));
    if (!meet.ok && meet.why === 'inexpressible') {
      w.failure = INEXPRESSIBLE;
      return;
    }
    const agree = at === null ? !meet.ok && meet.why === 'parallel' : meet.ok && vEq(meet.at, at);
    if (!agree) {
      w.failure = w.ctx.mismatch;
      return;
    }
    if (at && side && withinSegment(edge, at) && !endpoints.some((p) => vEq(p.at, at)))
      endpoints.push(introduce(w, at, edge, origin(edge)));
  }
  if (side && (endpoints.length !== 2 || !endpoints.every((p) => vEq(p.at, side[0]) || vEq(p.at, side[1])))) {
    w.failure = w.ctx.mismatch;
    return;
  }
  if (face.section) {
    drawSection(w, face, ready, parallel as PremiseDirection | null, direction, line, wanted);
    return;
  }
  // A parallel on a face plane the section does not cross is named by its meeting with the
  // line of the edge a neighbour needs — or, drawn for no one in particular, the first.
  let marked: Introduced | null = null;
  if (parallel && !side) {
    const pick = [wanted, ...face.edges].find((edge): edge is FaceEdge => {
      const at = edge && face.edges.includes(edge) ? w.ctx.edgePoints.get(edge.key) : null;
      return !!at && !w.ctx.vertexKeys.has(pointKey(at)) && !vEq(at, a.at);
    });
    if (!pick) {
      w.failure = w.ctx.mismatch;
      return;
    }
    marked = introduce(w, w.ctx.edgePoints.get(pick.key)!, pick, origin(pick));
  }
  writeFaceTrace(w, { face, a, b, ready, parallel, carrier, direction, line, side, endpoints, marked });
}
