/** Open inverse angle roles; exact screens propose objects and original theorem checkers own every implication. */
import { parseExact } from '../../math/parse';
import { radEq, radIsZero, radSign } from '../../math/rad';
import { vAdd, vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeAnchors, planeTriple } from '../claim/planes';
import { holds, resolvePlane, resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, LineRef, PointDefinition, RuleBinding, Square, Triple } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { structuralIndex } from '../planning/structure';
import { centreId } from '../planning/structure/virtualPoints';
import { sameHalfPlane } from './pilotIncidence';
import { acquireIndexedDefinition as acquireVirtual, acquireSemanticPlane } from './incrementalObjects';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const HALF = parseExact('1/2');
const TWO_THIRDS = parseExact('2/3');
const sameLine = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));
const inside = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line: canonicalLine(line) });
const length = (first: string, second: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([first, second]) });
const parallel = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'parallel-directions', first, second });
const perpendicular = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'orthogonal-directions', first, second });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
});

/**
 * A coordinate match opens a relation obligation; it never aliases the carrier or proves the relation. A carrier that
 * is the segment itself needs no premise for the angle of two lines, while the line-plane theorems state both
 * memberships of such a line (`statesOwnCarrier`).
 */
function realization(
  view: IncrementalGeometryView,
  carrier: LineRef,
  at: string,
  far: string,
  statesOwnCarrier = true,
): readonly ClaimPattern[] | null {
  const actual: LineRef = [at, far];
  if (!statesOwnCarrier && sameLine(carrier, actual)) return [];
  if ([at, far].every((point) => holds(view.snapshot(), on(point, carrier) as Extract<ClaimPattern, { kind: 'on-line' }>)))
    return [on(at, carrier), on(far, carrier)];
  return holds(view.snapshot(), parallel(carrier, actual) as Extract<ClaimPattern, { kind: 'parallel-directions' }>)
    ? [parallel(carrier, actual)]
    : null;
}

/** Whether two segments share their midpoint in the model: then their ends are the vertices of a parallelogram in turn. */
function sameMiddle(view: IncrementalGeometryView, first: LineRef, second: LineRef): boolean {
  const [a, b, c, d] = [...first, ...second].map((point) => resolvePoint(view.snapshot(), point));
  return !!a && !!b && !!c && !!d && new Set([...first, ...second]).size === 4 && radIsZero(vLenSq(vSub(vAdd(a, b), vAdd(c, d))));
}

function* lineAngles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'lines') return;
  const { first, second } = goal.target;
  for (const relation of [
    perpendicular(first, second),
    parallel(first, second),
    { kind: 'equal-directed-segments' as const, first, second },
    { kind: 'equal-directed-segments' as const, first, second: [second[1], second[0]] as LineRef },
  ]) {
    if (!view.spend()) return;
    if (holds(view.snapshot(), relation as Claim)) yield row({ kind: 'angle.lines-directions', first, second }, [relation]);
  }
  if (holds(view.snapshot(), parallel(first, second) as Extract<ClaimPattern, { kind: 'parallel-directions' }>)) return;
  // Two diameters of an even regular base meet at its centre, where the angle between them is a central angle.
  const index = structuralIndex(view.snapshot());
  for (const ring of index.structure.rings) {
    const n = ring.cycle.length,
      diameter = (carrier: LineRef) => {
        const at = ring.cycle.indexOf(carrier[0]),
          other = ring.cycle.indexOf(carrier[1]);
        return at >= 0 && other >= 0 && Math.abs(at - other) === n / 2;
      };
    if (!ring.stated || ![4, 6, 8, 12].includes(n) || !diameter(first) || !diameter(second) || !view.spend()) continue;
    const proposed = index.centre(ring.cycle) ?? centreId(ring.cycle);
    const centre = proposed ? yield* acquireVirtual(view, proposed, 'O', undefined, true) : null;
    if (!centre) continue;
    for (const a of first)
      for (const b of second) {
        if (!view.spend()) return;
        const left = realization(view, first, centre, a, false),
          right = realization(view, second, centre, b, false);
        if (!left || !right || a === b) continue;
        yield row({ kind: 'angle.lines', first, second, at: centre, a, b }, [
          ...left,
          ...right,
          { kind: 'angle', target: { kind: 'rays', at: centre, first: a, second: b } },
        ]);
      }
  }
  const points = view.points();
  let realized = false;
  for (const at of points) {
    const left: { point: string; premises: readonly ClaimPattern[] }[] = [];
    const right: { point: string; premises: readonly ClaimPattern[] }[] = [];
    for (const far of points) {
      if (!view.spend()) return;
      if (at === far) continue;
      const a = realization(view, first, at, far, false),
        b = realization(view, second, at, far, false);
      if (a) left.push({ point: far, premises: a });
      if (b) right.push({ point: far, premises: b });
    }
    for (const a of left)
      for (const b of right) {
        if (!view.spend()) return;
        if (a.point === b.point) continue;
        realized = true;
        yield row({ kind: 'angle.lines', first, second, at, a: a.point, b: b.point }, [
          ...a.premises,
          ...b.premises,
          { kind: 'angle', target: { kind: 'rays', at, first: a.point, second: b.point } },
        ]);
      }
  }
  // The diagonals of a parallelogram are read at their common midpoint: the midpoint of one lies on the other by the theorem.
  if (!realized && sameMiddle(view, first, second)) {
    if (!view.spend()) return;
    const at = yield { kind: 'acquire', request: { kind: 'midpoint', a: first[0], b: first[1], preferredName: 'O', structural: true } };
    if (at) {
      realized = true;
      const cycle: Square = [first[0], second[0], first[1], second[1]];
      yield row({ kind: 'section.diagonal-midpoints', cycle, point: at }, [
        { kind: 'shape', cycle, property: 'parallelogram' },
        { kind: 'division', point: at, a: first[0], b: first[1], t: HALF },
      ]);
      yield row({ kind: 'angle.lines', first, second, at, a: first[0], b: second[0] }, [
        on(at, first),
        on(first[0], first),
        on(at, second),
        on(second[0], second),
        { kind: 'angle', target: { kind: 'rays', at, first: first[0], second: second[0] } },
      ]);
    }
  }
  // A translation supplies a common origin when no admitted pair realizes both directions.
  if (!realized)
    for (const [at, a] of [first, [first[1], first[0]]] as const) {
      if (!view.spend()) return;
      const definition: PointDefinition = { kind: 'translation', origin: at, from: second[0], to: second[1] };
      const b = yield { kind: 'acquire', request: { kind: 'definition', definition, preferredName: 'T' } };
      if (!b || b === at || b === a) continue;
      yield row({ kind: 'angle.lines', first, second, at, a, b }, [
        { kind: 'equal-directed-segments', first: [at, b], second },
        { kind: 'angle', target: { kind: 'rays', at, first: a, second: b } },
      ]);
    }
}

function* edgeDihedrals(view: IncrementalGeometryView, useEdgeMedian: boolean): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'dihedral') return;
  const { edge, first, second } = goal.target;
  const feet: string[] = [];
  for (const point of [first, second]) {
    if (!view.spend()) return;
    const proposed = structuralIndex(view.snapshot()).footOnLine(point, edge);
    const foot = proposed
      ? yield* acquireVirtual(view, proposed, 'H')
      : yield { kind: 'acquire', request: { kind: 'foot-line', point, line: edge, preferredName: 'H' } };
    if (!foot || foot === point) return;
    feet.push(foot);
  }
  const pyramid = view.snapshot().figure;
  const baseVertex = useEdgeMedian && pyramid?.kind === 'regular-pyramid' ? pyramid.base.find((point) => !edge.includes(point)) : undefined;
  if (
    pyramid?.kind === 'regular-pyramid' &&
    baseVertex &&
    edge.every((point) => pyramid.base.includes(point)) &&
    [first, second].includes(baseVertex) &&
    [first, second].includes(pyramid.apex) &&
    feet[0] === feet[1]
  ) {
    const midpoint = feet[0];
    const centre = yield {
      kind: 'acquire',
      request: {
        kind: 'definition',
        definition: { kind: 'division', a: baseVertex, b: midpoint, t: TWO_THIRDS },
        preferredName: 'O',
        structural: true,
      },
    };
    if (centre) {
      yield row({ kind: 'regular.centre', cycle: pyramid.base, centre, medianMidpoint: midpoint }, [
        { kind: 'regular-polygon', cycle: pyramid.base },
        { kind: 'division', point: midpoint, a: edge[0], b: edge[1], t: HALF },
        { kind: 'division', point: centre, a: baseVertex, b: midpoint, t: TWO_THIRDS },
      ]);
      const [a, b] = canonicalLine([midpoint, pyramid.apex]);
      yield row({ kind: 'angle.right-tangent', at: midpoint, a: pyramid.apex, b: centre, right: centre }, [
        perpendicular([centre, midpoint], [centre, pyramid.apex]),
        length(centre, a),
        length(centre, b),
      ]);
      yield linearDihedral(edge, { first: centre, second: pyramid.apex, firstFoot: midpoint, secondFoot: midpoint }, pyramid.apex);
      const [firstSame, secondSame] = [first, second].map((point) => (point === baseVertex ? centre : point));
      const plane = yield* acquireSemanticPlane(view, [edge[0], edge[1], centre]);
      if (plane)
        yield row({ kind: 'angle.dihedral-half-plane', edge, first, second, firstSame, secondSame }, [
          { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSame, second: secondSame } },
          inside(baseVertex, plane),
        ]);
    }
  }
  // The measure of a dihedral angle does not depend on which side is named first, so either side may be the one that is
  // translated. The translated end is often a point of the figure (a vertex or a midpoint) for one orientation and not
  // for the other; its position only proposes the role, and the directed equality with the other side stays an open
  // premise of the linear-angle theorem. The constructed translation of the named order follows these roles.
  const orientations = [
    { first, second, firstFoot: feet[0], secondFoot: feet[1] },
    ...(feet[0] === feet[1] ? [] : [{ first: second, second: first, firstFoot: feet[1], secondFoot: feet[0] }]),
  ];
  const position = (point: string) => resolvePoint(view.snapshot(), point);
  for (const side of orientations) {
    const [atFirst, atSecond, atSide] = [side.firstFoot, side.secondFoot, side.second].map(position);
    if (side.firstFoot === side.secondFoot) {
      yield linearDihedral(edge, side, side.second);
      return;
    }
    if (!atFirst || !atSecond || !atSide) continue;
    const located = structuralIndex(view.snapshot()).locate(vAdd(atFirst, vSub(atSide, atSecond)));
    if (!located || located === side.second || located === side.firstFoot || !view.spend()) continue;
    const figurePoint = yield* acquireVirtual(view, located, 'T');
    if (figurePoint) yield linearDihedral(edge, side, figurePoint);
  }
  const { firstFoot, secondFoot } = orientations[0];
  const translated: string | null = yield {
    kind: 'acquire',
    request: {
      kind: 'definition',
      definition: { kind: 'translation', origin: firstFoot, from: secondFoot, to: second },
      preferredName: 'T',
    },
  };
  if (translated) yield linearDihedral(edge, orientations[0], translated);
}

function linearDihedral(
  edge: LineRef,
  { first, second, firstFoot, secondFoot }: { first: string; second: string; firstFoot: string; secondFoot: string },
  translated: string,
): IncrementalGeometryEvent {
  return row({ kind: 'angle.linear-dihedral', edge, first, second, firstFoot, secondFoot, translated }, [
    on(firstFoot, edge),
    perpendicular([firstFoot, first], edge),
    on(secondFoot, edge),
    perpendicular([secondFoot, second], edge),
    ...(firstFoot === secondFoot
      ? []
      : [{ kind: 'equal-directed-segments' as const, first: [firstFoot, translated] as LineRef, second: [secondFoot, second] as LineRef }]),
    { kind: 'angle', target: { kind: 'rays', at: firstFoot, first, second: translated } },
  ]);
}

function* squarePyramidMidpointTriangle(
  view: IncrementalGeometryView,
  base: Square,
  at: string,
  apex: string,
  foot: string,
): IncrementalGeometryCursor {
  const definition = view.snapshot().points[at]?.definition;
  const division = definition && definitionWitnesses(at, definition).find((claim) => claim.kind === 'division' && radEq(claim.t, HALF));
  if (division?.kind !== 'division' || !base.some((point, index) => sameLine([point, base[(index + 1) % 4]], [division.a, division.b])))
    return;
  const vertex = base[0];
  const [a, b] = canonicalLine([division.a, division.b]);
  yield row({ kind: 'regular.radius', cycle: base, centre: foot, vertex, sideMidpoint: at }, [
    { kind: 'regular-polygon', cycle: base },
    { kind: 'polygon-centre', point: foot, cycle: base },
    { kind: 'division', point: at, a, b, t: HALF },
    length(a, b),
  ]);
  yield row({ kind: 'metric.pythagoras-leg', at: foot, a: vertex, b: apex }, [
    perpendicular([foot, vertex], [foot, apex]),
    length(foot, vertex),
    length(vertex, apex),
  ]);
  const ends = canonicalLine([at, apex]);
  yield row({ kind: 'angle.right-tangent', at, a: apex, b: foot, right: foot }, [
    perpendicular([foot, at], [foot, apex]),
    length(foot, ends[0]),
    length(foot, ends[1]),
  ]);
}

function* planeAngles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'planes') return;
  const { first, second } = goal.target,
    initial = view.snapshot(),
    index = structuralIndex(initial);
  const firstPoints = index.pointsIn(first),
    secondPoints = new Set(index.pointsIn(second));
  const common = firstPoints.filter((point) => secondPoints.has(point));
  for (let i = 0; i < common.length; i++)
    for (let j = i + 1; j < common.length; j++) {
      if (!view.spend()) return;
      const a = yield* acquireVirtual(view, common[i], 'O');
      const b = yield* acquireVirtual(view, common[j], 'P');
      if (!a || !b || a === b) continue;
      const edge: LineRef = canonicalLine([a, b]);
      for (const firstSide of planeAnchors(view.snapshot(), first))
        for (const secondSide of planeAnchors(view.snapshot(), second)) {
          if (!view.spend()) return;
          if (holds(view.snapshot(), on(firstSide, edge) as Claim) || holds(view.snapshot(), on(secondSide, edge) as Claim)) continue;
          yield row({ kind: 'angle.planes', first, second, edge, firstSide, secondSide }, [
            ...edge.map((point) => inside(point, first)),
            ...edge.map((point) => inside(point, second)),
            inside(firstSide, first),
            inside(secondSide, second),
            { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSide, second: secondSide } },
          ]);
        }
    }
  // The inverse area-projection theorem has independent area subgoals, not a precomputed metric tail.
  // Planes without a common edge have no linear angle to read, so this theorem is their route. A direction the figure's own feet
  // project takes no auxiliary point; beside it the other direction would spend the auxiliaries on the same theorem.
  const directions = [
    [first, second],
    [second, first],
  ] as const;
  const footed =
    common.length < 2
      ? directions.filter(([source, target]) =>
          planeTriple(initial, source)?.every((point) => holds(initial, inside(point, target) as Claim) || index.foot(point, target)),
        )
      : [];
  for (const [source, target] of footed.length ? footed : directions) {
    const triangle = planeTriple(view.snapshot(), source);
    if (!triangle) continue;
    const projected: string[] = [];
    const placements: ClaimPattern[] = [];
    for (const point of triangle) {
      if (!view.spend()) return;
      if (holds(view.snapshot(), inside(point, target) as Claim)) {
        projected.push(point);
        placements.push(inside(point, source), inside(point, target));
        continue;
      }
      const proposed = structuralIndex(view.snapshot()).foot(point, target);
      let foot = proposed ? yield* acquireVirtual(view, proposed, 'H') : null;
      if (!foot) foot = yield { kind: 'acquire', request: { kind: 'plane-projection', point, plane: target, preferredName: 'H' } };
      if (!foot) {
        const triple = planeTriple(view.snapshot(), target);
        if (triple)
          foot = yield {
            kind: 'acquire',
            request: {
              kind: 'definition',
              definition: { kind: 'foot-plane', point, plane: triple },
              preferredName: 'H',
            },
          };
      }
      if (!foot) break;
      projected.push(foot);
      placements.push(inside(point, source), inside(foot, target), { kind: 'foot-plane', point, foot, plane: target });
    }
    if (projected.length !== 3 || new Set(projected).size !== 3) continue;
    const feet = projected as unknown as Triple;
    // The original theorem is symmetric in plane targets but keeps its vertex correspondence directed.
    yield row({ kind: 'angle.area-projection', first: source, second: target, triangle, projected: feet }, [
      { kind: 'triangle-area-sq', triangle },
      { kind: 'triangle-area-sq', triangle: feet },
      ...new Map(placements.map((claim) => [stableKey(claim), claim])).values(),
    ]);
  }
}

function* linePlaneAngles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'line-plane') return;
  const { line, plane } = goal.target;
  const initial = view.snapshot(),
    index = structuralIndex(initial),
    anchors = planeAnchors(initial, plane);
  const carriers = new Map<string, LineRef>();
  carriers.set(stableKey(canonicalLine(line)), line);
  // Corresponding ends of two stated divisions can give the direction in this plane even when its written triple omits an end.
  const [left, right] = line.map((point) => initial.points[point]?.definition);
  if ((left?.kind === 'midpoint' || left?.kind === 'division') && (right?.kind === 'midpoint' || right?.kind === 'division'))
    for (const a of [left.a, left.b])
      for (const b of [right.a, right.b]) {
        if (!view.spend()) return;
        if (a === b) continue;
        const carrier = canonicalLine([a, b]);
        carriers.set(stableKey(carrier), carrier);
      }
  for (let i = 0; i < anchors.length; i++)
    for (let j = i + 1; j < anchors.length; j++) {
      if (!view.spend()) return;
      const carrier = canonicalLine([anchors[i], anchors[j]]);
      carriers.set(stableKey(carrier), carrier);
    }
  for (const carrier of carriers.values()) {
    if (!view.spend()) return;
    if (
      !holds(initial, parallel(line, carrier) as Extract<ClaimPattern, { kind: 'parallel-directions' }>) ||
      !carrier.every((point) => holds(initial, inside(point, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>))
    )
      continue;
    yield row({ kind: 'angle.line-plane-parallel', line, plane, parallel: carrier }, [
      ...(sameLine(line, carrier) ? [] : [parallel(line, carrier)]),
      { kind: 'line-in-plane', line: carrier, plane },
    ]);
  }
  /** The points of the plane on the projection of the segment `at`-`far`, when the plane through it along the normal holds them. */
  const sectionPoints = (at: string, far: string) => {
    const current = structuralIndex(view.snapshot()),
      target = resolvePlane(view.snapshot(), plane),
      origin = current.position(at),
      end = current.position(far);
    if (!target || !origin || !end) return [];
    const direction = vSub(end, origin);
    return current.pointsIn(plane).filter((candidate) => {
      const position = current.position(candidate);
      if (!position || candidate === at || candidate === far || !view.spend()) return false;
      const along = vSub(position, origin),
        normal = vCross(direction, along);
      return !radIsZero(vLenSq(normal)) && radIsZero(vDot(normal, target.normal)) && radSign(vDot(direction, along)) > 0;
    });
  };
  const sectionRow = function* (
    at: string,
    far: string,
    along: string,
    realized: readonly ClaimPattern[],
  ): Generator<IncrementalGeometryEvent, boolean, string | null> {
    const section = yield* acquireSemanticPlane(view, [at, far, along]);
    if (!section || section === plane) return false;
    yield row({ kind: 'angle.line-plane-section', line, plane, section, at, far, along }, [
      { kind: 'planes-perpendicular', first: section, second: plane },
      { kind: 'line-in-plane', line: [at, far], plane: section },
      { kind: 'line-in-plane', line: [at, along], plane: section },
      { kind: 'line-in-plane', line: [at, along], plane },
      ...realized,
      { kind: 'angle', target: { kind: 'rays', at, first: far, second: along } },
    ]);
    return true;
  };
  // A segment perpendicular to a line of the plane stands in a perpendicular section through the foot of its far end on that line.
  // This foot comes before any blind foot on the plane: a figure point on the projection needs no foot, and the next loop reads it.
  for (const at of anchors)
    for (const far of view.points()) {
      if (!view.spend()) return;
      const realized = far === at ? null : realization(view, line, at, far);
      if (!realized || structuralIndex(view.snapshot()).foot(far, plane) || sectionPoints(at, far).length) continue;
      const atPosition = resolvePoint(view.snapshot(), at),
        farPosition = resolvePoint(view.snapshot(), far);
      const [first, second] = anchors.filter((point) => point !== at);
      const [p, q] = [first, second].map((point) => resolvePoint(view.snapshot(), point));
      if (!atPosition || !farPosition || !p || !q || !radIsZero(vDot(vSub(farPosition, atPosition), vSub(q, p)))) continue;
      const along: string | null = yield {
        kind: 'acquire',
        request: { kind: 'foot-line', point: far, line: [first, second], preferredName: 'M' },
      };
      if (along && along !== at && along !== far) yield* sectionRow(at, far, along, realized);
    }
  const available = [...new Set([...line, ...index.onLine(line), ...anchors, ...index.pointsIn(plane)])];
  const seen = new Set<string>();
  for (const atCandidate of available) {
    if (!view.spend()) return;
    if (!index.pointsIn(plane).includes(atCandidate)) continue;
    const at = yield* acquireVirtual(view, atCandidate, 'O');
    if (!at) continue;
    for (const far of view.points()) {
      if (!view.spend()) return;
      if (far === at) continue;
      const realized = realization(view, line, at, far);
      if (!realized) continue;
      const distanceReading = row({ kind: 'angle.line-plane-distance', line, plane, at, far }, [
        inside(at, plane),
        ...realized,
        { kind: 'distance-sq', point: far, plane },
        length(at, far),
      ]);
      const source = view.snapshot().figure;
      const nativeAltitude =
        source?.kind === 'regular-pyramid' &&
        source.mode === 'side-lateral-edge' &&
        source.base.length === 4 &&
        far === source.apex &&
        planeTriple(view.snapshot(), plane)?.every((point) => source.base.includes(point));
      const placement: PointDefinition | undefined = view.snapshot().points[far]?.definition;
      // A division on a normal edge already gives the perpendicular leg by its stated share.
      const directLeg =
        view.context?.method !== 'volume' &&
        (placement?.kind === 'division' || placement?.kind === 'midpoint') &&
        holds(view.snapshot(), { kind: 'line-perp-plane', line: [placement.a, placement.b], plane }) &&
        [placement.a, placement.b].some((end) => holds(view.snapshot(), { kind: 'in-plane', point: end, plane }));
      // Keep the distance reading as a rival when a projected triangle can read its perpendicular leg directly.
      const projectionFirst = nativeAltitude || directLeg;
      if (!projectionFirst) yield distanceReading;
      const proposed = structuralIndex(view.snapshot()).foot(far, plane);
      if (!proposed)
        for (const candidate of sectionPoints(at, far)) {
          if (!view.spend()) return;
          const along = yield* acquireVirtual(view, candidate, 'O');
          if (along) yield* sectionRow(at, far, along, realized);
        }
      let foot: string | null = proposed ? yield* acquireVirtual(view, proposed, 'H') : null;
      if (!foot && view.context?.method === 'volume') {
        const triple = planeTriple(view.snapshot(), plane);
        if (triple)
          foot = yield {
            kind: 'acquire',
            request: { kind: 'definition', definition: { kind: 'foot-plane', point: far, plane: triple }, preferredName: 'H' },
          };
      }
      // A foot on a declared plane carrier carries the stronger incidence needed by later metric subgoals.
      if (!foot) foot = yield { kind: 'acquire', request: { kind: 'plane-projection', point: far, plane, preferredName: 'H' } };
      if (!foot) {
        const triple = planeTriple(view.snapshot(), plane);
        if (triple)
          foot = yield {
            kind: 'acquire',
            request: {
              kind: 'definition',
              definition: { kind: 'foot-plane', point: far, plane: triple },
              preferredName: 'H',
            },
          };
      }
      if (!foot || foot === far) {
        if (projectionFirst) yield distanceReading;
        continue;
      }
      const targetPlane = planeTriple(view.snapshot(), plane);
      // The height of a regular pyramid over the centre of its base gives this foot, and its forward rule comes late on a many-sided base.
      const pyramid = view.snapshot().figure;
      if (pyramid?.kind === 'regular-pyramid' && far === pyramid.apex && targetPlane?.every((point) => pyramid.base.includes(point))) {
        yield row({ kind: 'pyramid.height-direction', apex: far, centre: foot, base: plane }, [
          { kind: 'polygon-centre', point: foot, cycle: pyramid.base },
        ]);
        if (nativeAltitude && foot !== at) yield* squarePyramidMidpointTriangle(view, pyramid.base as Square, at, far, foot);
      }
      if (
        targetPlane &&
        foot !== at &&
        (view.context?.method === 'volume' || view.snapshot().points[foot]?.definition.kind === 'foot-plane')
      ) {
        const namedFoot: string | null =
          view.snapshot().points[foot]?.definition.kind === 'foot-plane'
            ? foot
            : yield {
                kind: 'acquire',
                request: { kind: 'definition', definition: { kind: 'foot-plane', point: far, plane: targetPlane }, preferredName: 'H' },
              };
        if (namedFoot && namedFoot !== at && namedFoot !== far)
          yield row({ kind: 'angle.line-plane-distance', line, plane, at, far, foot: namedFoot }, [
            inside(at, plane),
            ...realized,
            { kind: 'distance-sq', point: far, plane },
            length(at, far),
          ]);
      }
      const key = stableKey([at, far, foot]);
      if (seen.has(key)) continue;
      seen.add(key);
      const premises: ClaimPattern[] = [inside(at, plane), ...realized, { kind: 'foot-plane', point: far, plane, foot }];
      if (at !== foot) premises.push({ kind: 'angle', target: { kind: 'rays', at, first: far, second: foot } });
      yield row({ kind: 'angle.line-plane-projection', line, plane, at, far, foot }, premises);
      if (projectionFirst) yield distanceReading;
    }
  }
  for (const normal of index.normals(plane)) {
    if (!view.spend()) return;
    const first = yield* acquireVirtual(view, normal.line[0], 'O');
    const second = yield* acquireVirtual(view, normal.line[1], 'H');
    if (!first || !second || first === second) continue;
    const witness: LineRef = [first, second];
    yield row({ kind: 'angle.line-plane-normal', line, plane, normal: witness }, [
      { kind: 'line-perp-plane', line: witness, plane },
      { kind: 'angle', target: { kind: 'lines', first: line, second: witness } },
    ]);
  }
}

/** A translation's reflected endpoint is measured by the existing median identity, with its midpoint still an open construction. */
function* translatedLengths(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'length-sq') return;
  for (const point of goal.segment) {
    if (!view.spend()) return;
    const definition = view.snapshot().points[point]?.definition;
    if (definition?.kind !== 'translation') continue;
    const vertex = goal.segment.find((id) => id !== point)!;
    const midpoint = yield {
      kind: 'acquire',
      request: {
        kind: 'midpoint',
        a: definition.origin,
        b: definition.to,
        preferredName: 'M',
        continuation: true,
      },
    };
    if (!midpoint) continue;
    yield row(
      { kind: 'metric.translation-length', point, origin: definition.origin, from: definition.from, to: definition.to, vertex, midpoint },
      [
        { kind: 'equal-directed-segments', first: [definition.origin, point], second: [definition.from, definition.to] },
        { kind: 'division', point: midpoint, a: definition.origin, b: definition.to, t: HALF },
        length(vertex, midpoint),
        length(vertex, definition.from),
        length(definition.from, midpoint),
      ],
    );
  }
}

/**
 * A point of a half-plane stands for it. The projection of the other side's point onto the plane of this one, when the
 * figure has it, is such a point and often lies on the common perpendicular of the edge that the linear angle needs.
 */
function* halfPlaneReplacements(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'dihedral') return;
  const { edge, first, second } = goal.target;
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot),
    onEdge = new Set(index.onLine(edge));
  for (const [moved, fixed] of [
    [first, second],
    [second, first],
  ] as const)
    for (const plane of Object.keys(snapshot.planes)) {
      if (!view.spend()) return;
      if (!edge.every((point) => holds(snapshot, inside(point, plane) as Claim)) || !holds(snapshot, inside(moved, plane) as Claim))
        continue;
      const proposed = index.foot(fixed, plane);
      if (!proposed || proposed === moved || proposed === fixed || onEdge.has(proposed)) continue;
      const replacement = yield* acquireVirtual(view, proposed, 'O');
      if (!replacement || !sameHalfPlane(view.snapshot(), edge, moved, replacement)) continue;
      const [firstSame, secondSame] = moved === first ? [replacement, second] : [first, replacement];
      const carrier = yield* acquireSemanticPlane(view, [edge[0], edge[1], replacement]);
      if (!carrier) continue;
      yield row({ kind: 'angle.dihedral-half-plane', edge, first, second, firstSame, secondSame }, [
        { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSame, second: secondSame } },
        inside(moved, carrier),
      ]);
    }
}

export function* incrementalAngleRoots(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind === 'angle' && view.goal.target.kind === 'lines') yield* lineAngles(view);
  else if (view.goal.kind === 'angle' && view.goal.target.kind === 'line-plane') yield* linePlaneAngles(view);
  else if (view.goal.kind === 'angle' && view.goal.target.kind === 'dihedral') {
    const figure = view.snapshot().figure;
    // For a named dihedral, start with its actual edge. A dihedral opened by an angle of planes keeps the
    // ordinary projection route, which can choose either half-plane and still needs the unsigned reduction.
    const useEdgeMedian =
      figure?.kind === 'regular-pyramid' &&
      figure.base.length === 3 &&
      view.goal.target.edge.every((point) => figure.base.includes(point)) &&
      !!view.requestedGoals?.().some((goal) => goal.kind === 'angle' && goal.target.kind === 'dihedral');
    if (!useEdgeMedian) yield* halfPlaneReplacements(view);
    yield* edgeDihedrals(view, useEdgeMedian);
    if (useEdgeMedian) yield* halfPlaneReplacements(view);
  } else if (view.goal.kind === 'angle' && view.goal.target.kind === 'planes') yield* planeAngles(view);
  else if (view.goal.kind === 'length-sq') yield* translatedLengths(view);
}
