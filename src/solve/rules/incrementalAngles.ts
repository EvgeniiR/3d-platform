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
import { equilateralTriangle } from '../planning/structure/shapes';
import { centreId, nativeEdges } from '../planning/structure/virtualPoints';
import { sameHalfPlane } from './pilotIncidence';
import { acquireIndexedDefinition as acquireVirtual, acquireSemanticPlane, authoredSegmentCarrier } from './incrementalObjects';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';
import { isoscelesApex } from './incrementalMeasures';
import { pyramidFaceApothemObligation } from './pyramidDimensions';

const HALF = parseExact('1/2');
const TWO_THIRDS = parseExact('2/3');
const sameLine = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));
const inside = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line: canonicalLine(line) });
const length = (first: string, second: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([first, second]) });
const parallel = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'parallel-directions', first, second });
const perpendicular = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'orthogonal-directions', first, second });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[], eager?: true): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
  eager,
});

/** The producer has selected this closing triangle; equal legs still need two checked measurements. */
function isoscelesClosingAngle(
  view: IncrementalGeometryView,
  target: 'lines' | 'planes',
  at: string,
  a: string,
  b: string,
): IncrementalGeometryEvent | undefined {
  if (
    !view.requestedGoals?.().some((root) => root.kind === 'angle' && root.target.kind === target) ||
    !view.rules?.some(({ id }) => id === 'angle.isosceles-apex') ||
    !view.spend()
  )
    return;
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot);
  if (
    !isoscelesApex(index, at, [a, b]) ||
    equilateralTriangle(index, [at, a, b]) ||
    holds(snapshot, perpendicular([at, a], [at, b]) as Claim)
  )
    return;
  return row({ kind: 'angle.isosceles-apex', at, a, b }, [length(at, a), length(at, b), length(a, b)]);
}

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
  const snapshot = view.snapshot();
  if ([at, far].every((point) => holds(snapshot, on(point, carrier) as Extract<ClaimPattern, { kind: 'on-line' }>)))
    return [on(at, carrier), on(far, carrier)];
  return holds(snapshot, parallel(carrier, actual) as Extract<ClaimPattern, { kind: 'parallel-directions' }>)
    ? [parallel(carrier, actual)]
    : null;
}

function* lineRayRealizations(view: IncrementalGeometryView, carrier: LineRef, at: string, far: string) {
  const direct = realization(view, carrier, at, far, false);
  if (!direct) return;
  if (direct[0]?.kind === 'parallel-directions') {
    // A ray on an authored subsegment can reuse the original side's parallel direction and memberships.
    const snapshot = view.snapshot();
    const support = authoredSegmentCarrier(snapshot, [at, far]);
    if (support && holds(snapshot, parallel(carrier, support) as Claim))
      yield [parallel(carrier, support), on(at, support), on(far, support)];
  }
  yield direct;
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
  yield* centralLineAngle(view, first, second);
  yield* projectedSideAngle(view, first, second);
  const points = view.points();
  const lifted = view.rules?.some(({ id }) => id === 'parallel.translation-composition');
  let realized = false;
  for (const at of points) {
    const left: { point: string; premises: readonly ClaimPattern[] }[] = [];
    const right: { point: string; premises: readonly ClaimPattern[] }[] = [];
    for (const far of points) {
      if (!view.spend()) return;
      if (at === far) continue;
      for (const premises of lineRayRealizations(view, first, at, far)) left.push({ point: far, premises });
      for (const premises of lineRayRealizations(view, second, at, far)) right.push({ point: far, premises });
    }
    for (const a of left)
      for (const b of right) {
        if (!view.spend()) return;
        if (a.point === b.point) continue;
        realized = true;
        if (
          lifted &&
          (a.premises.some(({ kind }) => kind === 'parallel-directions') || b.premises.some(({ kind }) => kind === 'parallel-directions'))
        ) {
          const angle = isoscelesClosingAngle(view, 'lines', at, a.point, b.point);
          if (angle) yield angle;
        }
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

/** Both named lines are diameters of one stated regular polygon, possibly written using a given division. */
function* centralLineAngle(view: IncrementalGeometryView, first: LineRef, second: LineRef): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const index = structuralIndex(snapshot);
  const firstDiameter = authoredSegmentCarrier(snapshot, first) ?? first;
  const secondDiameter = authoredSegmentCarrier(snapshot, second) ?? second;
  for (const { cycle, stated } of index.structure.rings) {
    const apart = (a: string, b: string) => Math.abs(cycle.indexOf(a) - cycle.indexOf(b));
    const diameter = ([a, b]: LineRef) => cycle.includes(a) && cycle.includes(b) && apart(a, b) === cycle.length / 2;
    if (!stated || ![4, 6, 8, 12].includes(cycle.length) || !diameter(firstDiameter) || !diameter(secondDiameter)) continue;
    if (!view.spend()) return;
    const proposed = index.centre(cycle) ?? centreId(cycle);
    const centre = proposed ? yield* acquireVirtual(view, proposed, 'O', undefined, true) : null;
    if (!centre) continue;
    const definition = view.snapshot().points[centre]?.definition;
    const midpoint =
      definition &&
      definitionWitnesses(centre, definition).find(
        (claim) => claim.kind === 'division' && radEq(claim.t, HALF) && diameter([claim.a, claim.b]),
      );
    const regular: ClaimPattern = { kind: 'regular-polygon', cycle };
    const polygonCentre: ClaimPattern = { kind: 'polygon-centre', cycle, point: centre };
    if (midpoint?.kind === 'division') yield row({ kind: 'regular.centre', cycle, centre }, [regular, midpoint]);
    for (const [named, full] of [
      [first, firstDiameter],
      [second, secondDiameter],
    ] as const) {
      yield row({ kind: 'regular.diameter-incidence', cycle, centre, diameter: full }, [regular, polygonCentre]);
      if (!sameLine(named, full))
        for (const point of [centre, ...full]) {
          if (named.includes(point)) continue;
          yield row({ kind: 'incidence.replace-carrier', point, line: named, carrier: full }, [
            ...[point, ...named].filter((end) => !full.includes(end)).map((end) => on(end, full)),
          ]);
        }
    }
    for (const a of firstDiameter)
      for (const b of secondDiameter) {
        if (!view.spend()) return;
        const gap = apart(a, b);
        // Among the two possible angles, present the non-obtuse one directly.
        if (a === b || 4 * Math.min(gap, cycle.length - gap) > cycle.length) continue;
        const left = realization(view, first, centre, a, false);
        const right = realization(view, second, centre, b, false);
        if (!left || !right) continue;
        const angle: ClaimPattern = { kind: 'angle', target: { kind: 'rays', at: centre, first: a, second: b } };
        yield row({ kind: 'regular.central-angle', cycle, centre, first: a, second: b }, [regular, polygonCentre]);
        yield row({ kind: 'angle.lines', first, second, at: centre, a, b }, [...left, ...right, angle]);
      }
  }
}

/** Project a named oblique subsegment onto a stated equilateral face, then use the half-side and the face diagonal. */
function* projectedSideAngle(view: IncrementalGeometryView, first: LineRef, second: LineRef): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const index = structuralIndex(snapshot);
  for (const [diagonal, direction] of [
    [first, second],
    [second, first],
  ] as const) {
    const carrier = authoredSegmentCarrier(snapshot, diagonal);
    if (!carrier) continue;
    for (const normal of index.structure.normals) {
      if (!view.spend()) return;
      if (normal.source !== 'prism-lateral' || normal.foot === 'centre' || normal.ring.length !== 3) continue;
      const projection = normal.foot;
      const offPlane = normal.line.find((end) => end !== projection)!;
      if (!carrier.includes(offPlane)) continue;
      const at = carrier.find((end) => end !== offPlane)!;
      if (at === projection || !normal.ring.includes(at)) continue;
      const other = normal.ring.find((end) => end !== projection && end !== at)!;
      const side = canonicalLine([at, other]);
      if (!holds(snapshot, parallel(direction, side) as Claim)) continue;
      const plane = yield* acquireSemanticPlane(view, normal.ring as Triple);
      if (!plane) continue;
      const proposed = structuralIndex(view.snapshot()).midpoint(at, other);
      const midpoint = proposed ? yield* acquireVirtual(view, proposed, 'M') : null;
      if (!midpoint) continue;
      const definition = view.snapshot().points[midpoint]?.definition;
      const half =
        definition &&
        definitionWitnesses(midpoint, definition).find(
          (claim) => claim.kind === 'division' && radEq(claim.t, HALF) && sameLine([claim.a, claim.b], side),
        );
      if (half?.kind !== 'division') continue;
      const along = realization(view, direction, at, midpoint, false);
      const oblique = realization(view, diagonal, at, offPlane, false);
      if (!along || !oblique) continue;
      yield row({ kind: 'metric.division-length', point: midpoint, a: half.a, b: half.b }, [half, length(at, other)]);
      yield row({ kind: 'metric.pythagoras', at: projection, a: at, b: offPlane }, [
        perpendicular(normal.line, [projection, at]),
        length(projection, at),
        length(projection, offPlane),
      ]);
      yield row({ kind: 'perpendicular.three', point: offPlane, projection, foot: midpoint, plane, line: side }, [
        { kind: 'foot-plane', point: offPlane, foot: projection, plane },
        inside(projection, plane),
        { kind: 'line-in-plane', line: side, plane },
        { kind: 'foot-line', point: projection, foot: midpoint, line: side },
      ]);
      yield row({ kind: 'angle.right-ratio', at, a: offPlane, b: midpoint, right: midpoint }, [
        perpendicular([midpoint, offPlane], [midpoint, at]),
        length(at, midpoint),
        length(at, offPlane),
      ]);
      const [a, b] = diagonal === first ? [offPlane, midpoint] : [midpoint, offPlane];
      yield row({ kind: 'angle.lines', first, second, at, a, b }, [
        ...oblique,
        ...along,
        { kind: 'angle', target: { kind: 'rays', at, first: a, second: b } },
      ]);
    }
  }
}

interface CentreMedian {
  readonly cycle: Triple;
  readonly side: LineRef;
  readonly baseVertex: string;
  readonly apex: string;
}

/** A regular triangle's median contains the foot of a stated normal from the other side of the dihedral. */
function centreMedian(view: IncrementalGeometryView, side: LineRef, first: string, second: string): CentreMedian | undefined {
  const { rings, normals } = structuralIndex(view.snapshot()).structure;
  for (const [baseVertex, apex] of [
    [first, second],
    [second, first],
  ] as const) {
    const vertices: Triple = [...side, baseVertex];
    if (side.includes(baseVertex)) continue;
    const ring = rings.find(
      ({ cycle, regular }) => regular && cycle.length === vertices.length && vertices.every((p) => cycle.includes(p)),
    );
    if (
      ring &&
      normals.some(
        ({ ring: ground, foot, line }) =>
          foot === 'centre' && line.includes(apex) && ground.length === vertices.length && vertices.every((p) => ground.includes(p)),
      )
    )
      return { cycle: ring.cycle as Triple, side, baseVertex, apex };
  }
}

function* edgeDihedrals(view: IncrementalGeometryView, median?: CentreMedian): IncrementalGeometryCursor {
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
  if (median && feet[0] === feet[1]) {
    const { cycle, side, baseVertex, apex } = median;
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
      yield row({ kind: 'regular.centre', cycle, centre, medianMidpoint: midpoint }, [
        { kind: 'regular-polygon', cycle },
        { kind: 'division', point: midpoint, a: side[0], b: side[1], t: HALF },
        { kind: 'division', point: centre, a: baseVertex, b: midpoint, t: TWO_THIRDS },
      ]);
      const [a, b] = canonicalLine([midpoint, apex]);
      yield row({ kind: 'angle.right-tangent', at: midpoint, a: apex, b: centre, right: centre }, [
        perpendicular([centre, midpoint], [centre, apex]),
        length(centre, a),
        length(centre, b),
      ]);
      yield linearDihedral(edge, { first: centre, second: apex, firstFoot: midpoint, secondFoot: midpoint }, apex);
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

function angleFromDihedral(
  first: string,
  second: string,
  edge: LineRef,
  firstSide: string,
  secondSide: string,
  eager?: true,
): IncrementalGeometryEvent {
  return row(
    { kind: 'angle.planes', first, second, edge, firstSide, secondSide },
    [
      ...edge.map((point) => inside(point, first)),
      ...edge.map((point) => inside(point, second)),
      inside(firstSide, first),
      inside(secondSide, second),
      { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSide, second: secondSide } },
    ],
    eager,
  );
}

function* parallelSectionSides(
  view: IncrementalGeometryView,
  plane: string,
  at: string,
  members: ReadonlySet<string>,
  edges: readonly LineRef[],
) {
  const snapshot = view.snapshot();
  const index = structuralIndex(snapshot);
  const vertex = index.position(at);
  if (!vertex) return;
  const anchors = planeAnchors(snapshot, plane).filter((point) => point !== at);
  const candidates = new Map<string, LineRef>();
  const offer = (side: LineRef) => candidates.set(stableKey(side), side);
  for (let a = 0; a < anchors.length; a++) {
    for (let b = a + 1; b < anchors.length; b++) offer(canonicalLine([anchors[a], anchors[b]]));
  }
  // A face can be named through a constructed point. Its indexed native sides still supply the same possible section.
  for (const side of edges) {
    if (!side.includes(at) && side.every((point) => members.has(point))) offer(side);
  }
  for (const side of candidates.values()) {
    if (!view.spend()) return;
    const midpoint = index.midpoint(...side);
    if (!midpoint || midpoint === at) continue;
    const [centre, start, end] = [midpoint, ...side].map((point) => index.position(point));
    if (!centre || !start || !end) continue;
    const direction = vSub(end, start);
    if (radIsZero(vDot(vSub(centre, vertex), direction))) yield { side, midpoint, direction };
  }
}

/** Parallel lines in the two planes give the direction of their common edge through the known intersection. */
function* parallelNormalSection(
  view: IncrementalGeometryView,
  first: string,
  second: string,
  at: string,
  firstPoints: readonly string[],
  secondPoints: ReadonlySet<string>,
): IncrementalGeometryCursor {
  const edges = nativeEdges(structuralIndex(view.snapshot()).structure.faces);
  const left = [...parallelSectionSides(view, first, at, new Set(firstPoints), edges)];
  const right = [...parallelSectionSides(view, second, at, secondPoints, edges)];
  for (const a of left)
    for (const b of right) {
      if (!view.spend()) return;
      const alongPair = parallel(a.side, b.side);
      if (!holds(view.snapshot(), alongPair as Claim)) continue;
      const h = yield* acquireVirtual(view, a.midpoint, 'H', undefined, true, true);
      const j = yield* acquireVirtual(view, b.midpoint, 'J', undefined, true, true);
      if (!h || !j || h === j || h === at || j === at) continue;
      const q = yield {
        kind: 'acquire',
        request: {
          kind: 'definition',
          definition: { kind: 'translation', origin: at, from: a.side[0], to: a.side[1] },
          preferredName: 'T',
          structural: true,
          continuation: true,
        },
      };
      if (!q || q === at) continue;
      const edge = canonicalLine([at, q]);
      yield row({ kind: 'parallel.transitive', first: edge, via: a.side, second: b.side }, [parallel(edge, a.side), alongPair], true);
      for (const [plane, side, middle] of [
        [first, a.side, h],
        [second, b.side, j],
      ] as const) {
        const members = side.map((point) => inside(point, plane));
        yield row(
          { kind: 'incidence.parallel-carrier', point: q, through: at, along: side, plane },
          [parallel(edge, side), inside(at, plane), ...members],
          true,
        );
        yield row({ kind: 'incidence.line-in-plane', line: side, plane }, members, true);
        yield row(
          { kind: 'incidence.point-on-contained-line', point: middle, line: side, plane },
          [on(middle, side), { kind: 'line-in-plane', line: side, plane }],
          true,
        );
        const median = canonicalLine([at, middle]);
        const apothem = pyramidFaceApothemObligation(view.snapshot(), at, middle, side);
        if (apothem) yield { kind: 'row', obligation: apothem, eager: true };
        else
          yield row(
            { kind: 'metric.isosceles-altitude', vertex: at, a: side[0], b: side[1], midpoint: middle },
            [
              { kind: 'division', point: middle, a: side[0], b: side[1], t: HALF },
              length(at, side[0]),
              length(at, side[1]),
              length(...side),
            ],
            true,
          );
        yield row(
          { kind: 'parallel.perpendicular-transfer', first: side, second: edge, normal: median },
          [parallel(edge, side), perpendicular(median, side)],
          true,
        );
      }
      // Equal directed sides transport their midpoints by the same displacement as their endpoints.
      if (radEq(vLenSq(a.direction), vLenSq(b.direction))) {
        const [x, y] = a.side;
        const [p, r] = radSign(vDot(a.direction, b.direction)) > 0 ? b.side : [b.side[1], b.side[0]];
        const across: LineRef = [x, p];
        yield row(
          { kind: 'parallel.midpoint-transfer', a: x, b: y, p, q: r, h, m: j },
          [
            { kind: 'equal-directed-segments', first: a.side, second: [p, r] },
            { kind: 'division', point: h, a: x, b: y, t: HALF },
            { kind: 'division', point: j, a: p, b: r, t: HALF },
          ],
          true,
        );
        yield row(
          { kind: 'metric.equal-segment', first: across, second: [h, j] },
          [{ kind: 'equal-directed-segments', first: [h, j], second: across }, length(...across)],
          true,
        );
      }
      const angle = isoscelesClosingAngle(view, 'planes', at, h, j);
      if (angle) yield angle;
      yield linearDihedral(edge, { first: h, second: j, firstFoot: at, secondFoot: at }, j);
      yield angleFromDihedral(first, second, edge, h, j, true);
    }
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
          yield angleFromDihedral(first, second, edge, firstSide, secondSide);
        }
    }
  // The inverse area-projection theorem has independent area subgoals, not a precomputed metric tail.
  // A triangle whose projected vertices are already indexed can give the area reading before new constructions compete.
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
  if (common.length === 1 && !footed.length) yield* parallelNormalSection(view, first, second, common[0], firstPoints, secondPoints);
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
    triple: Triple = [at, far, along],
  ): Generator<IncrementalGeometryEvent, boolean, string | null> {
    const section = yield* acquireSemanticPlane(view, triple);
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
  const carrier = authoredSegmentCarrier(initial, line);
  const seen = new Set<string>();
  // A stated normal through the endpoint already makes the projected triangle right-angled.
  if (view.context?.method !== 'volume') {
    const [u, v] = carrier ?? line;
    for (const [at, far] of [
      [u, v],
      [v, u],
    ] as const) {
      if (!view.spend()) return;
      const realized = realization(view, line, at, far);
      if (!realized || !holds(initial, { kind: 'in-plane', point: at, plane })) continue;
      const native = index.structure.normals.find(
        ({ line, foot, ring }) =>
          foot !== 'centre' &&
          foot !== at &&
          foot !== far &&
          line.includes(far) &&
          ring.includes(at) &&
          holds(initial, { kind: 'line-perp-plane', line, plane }) &&
          holds(initial, { kind: 'in-plane', point: foot, plane }),
      );
      if (!native) continue;
      const { foot } = native;
      const upright: LineRef = [foot, far],
        projected: LineRef = [foot, at];
      const orthogonal = perpendicular(upright, projected);
      yield row({ kind: 'angle.line-plane-projection', line, plane, at, far, foot }, [
        inside(at, plane),
        ...realized,
        { kind: 'foot-plane', point: far, plane, foot },
        { kind: 'angle', target: { kind: 'rays', at, first: far, second: foot } },
      ]);
      for (const kind of ['angle.right-tangent', 'angle.right-ratio'] as const)
        yield row({ kind, at, a: far, b: foot, right: foot }, [orthogonal, length(foot, at), length(foot, far)], true);
      yield row(
        { kind: 'perpendicular.plane-direction', normal: upright, line: projected, plane },
        [
          { kind: 'line-perp-plane', line: upright, plane },
          { kind: 'line-in-plane', line: projected, plane },
        ],
        true,
      );
      seen.add(stableKey([at, far, foot]));
    }
  }
  // A normal edge and the diagonals of its supporting square give a perpendicular section
  // with a right triangle at a native vertex. Its projection line needs only the square centre.
  if (view.context?.method === 'synthetic') {
    const inTarget = new Set(index.pointsIn(plane));
    for (const { line: upright, foot: far, ring } of index.structure.normals) {
      if (!view.spend()) return;
      if (far === 'centre' || ring.length !== 4) continue;
      const at = upright.find((point) => point !== far);
      if (!at || !inTarget.has(at)) continue;
      const realized = realization(view, line, at, far);
      const square = index.structure.rings.find(({ cycle, square }) => square && cycle.every((point) => ring.includes(point)));
      if (!realized || !square) continue;
      const vertex = ring.indexOf(far);
      const opposite = ring[(vertex + 2) % 4];
      const cross: LineRef = [ring[(vertex + 1) % 4], ring[(vertex + 3) % 4]];
      if (!cross.every((point) => inTarget.has(point)) || index.foot(far, plane)) continue;
      const cycle = square.cycle as Square;
      // The full square diagonals give the section's orthogonality before its centre is constructed.
      yield row({ kind: 'square.diagonal-directions', square: cycle }, [{ kind: 'square', cycle }], true);
      const centre = index.centre(ring);
      const along = centre && (yield* acquireVirtual(view, centre, 'O', undefined, true));
      if (!along) continue;
      const definition = view.snapshot().points[along]?.definition;
      const midpoint =
        definition && definitionWitnesses(along, definition).find((claim) => claim.kind === 'division' && radEq(claim.t, HALF));
      if (midpoint && view.rules?.some(({ id }) => id === 'section.diagonal-midpoints'))
        yield row({ kind: 'section.diagonal-midpoints', cycle, point: along }, [{ kind: 'square', cycle }, midpoint], true);
      yield* sectionRow(at, far, along, realized, [at, far, opposite]);
    }
  }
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
  const available = [...new Set([...(carrier ?? []), ...line, ...index.onLine(line), ...anchors, ...index.pointsIn(plane)])];
  for (const atCandidate of available) {
    if (!view.spend()) return;
    if (!index.pointsIn(plane).includes(atCandidate)) continue;
    const at = yield* acquireVirtual(view, atCandidate, 'O');
    if (!at) continue;
    for (const far of new Set([...(carrier ?? []), ...view.points()])) {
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
      const nativeAltitude: boolean =
        view.context?.method === 'synthetic' &&
        source?.kind === 'regular-pyramid' &&
        far === source.apex &&
        source.base.includes(at) &&
        planeTriple(view.snapshot(), plane)?.every((point) => source.base.includes(point)) === true;
      const inverseSquareAltitude =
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
      const projectionFirst = nativeAltitude || inverseSquareAltitude || directLeg;
      if (!projectionFirst) yield distanceReading;
      const proposed = structuralIndex(view.snapshot()).foot(far, plane);
      if (!proposed)
        for (const candidate of sectionPoints(at, far)) {
          if (!view.spend()) return;
          const along = yield* acquireVirtual(view, candidate, 'O');
          if (along) yield* sectionRow(at, far, along, realized);
        }
      let foot: string | null = proposed ? yield* acquireVirtual(view, proposed, nativeAltitude ? 'O' : 'H') : null;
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
        if (inverseSquareAltitude && foot !== at) yield* squarePyramidMidpointTriangle(view, pyramid.base as Square, at, far, foot);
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
      const definition = snapshot.points[moved]?.definition;
      if (definition?.kind === 'midpoint' || definition?.kind === 'division') {
        const side = canonicalLine([definition.a, definition.b]);
        const endpoints = side.map((point) => inside(point, carrier));
        if (endpoints.every((claim) => holds(view.snapshot(), claim as Claim))) {
          const contained: ClaimPattern = { kind: 'line-in-plane', line: side, plane: carrier };
          yield row({ kind: 'incidence.line-in-plane', line: side, plane: carrier }, endpoints);
          yield row({ kind: 'incidence.point-on-contained-line', point: moved, line: side, plane: carrier }, [on(moved, side), contained]);
        }
      }
      yield row({ kind: 'angle.dihedral-half-plane', edge, first, second, firstSame, secondSame }, [
        { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSame, second: secondSame } },
        inside(moved, carrier),
      ]);
    }
}

/** A pair of equal directed box edges translates a perpendicular ray onto the other given foot. */
function* boxDihedralTransport(view: IncrementalGeometryView, edge: LineRef, first: string, second: string): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const index = structuralIndex(snapshot);
  if (!index.structure.normals.some(({ source }) => source === 'box-edge')) return;
  const axes = index.structure.equalClasses;
  if (!axes.some((axis) => axis.some((line) => sameLine(line, edge)))) return;
  const firstFoot = edge.find((foot) => holds(snapshot, { kind: 'foot-line', point: first, line: edge, foot }));
  const secondFoot = edge.find((foot) => holds(snapshot, { kind: 'foot-line', point: second, line: edge, foot }));
  if (!firstFoot || !secondFoot || firstFoot === secondFoot || firstFoot === first || secondFoot === second) return;
  for (const [fixed, moved, at, from] of [
    [first, second, firstFoot, secondFoot],
    [second, first, secondFoot, firstFoot],
  ] as const) {
    if (!view.spend()) return;
    const axis = axes.find((lines) => lines.some((line) => sameLine(line, [from, moved])));
    if (!axis) continue;
    for (const line of axis) {
      if (!line.includes(at)) continue;
      const ray = line.find((point) => point !== at)!;
      const translation = { kind: 'equal-directed-segments' as const, first: [at, ray] as LineRef, second: [from, moved] as LineRef };
      if (ray === fixed || !holds(snapshot, translation)) continue;
      yield row(
        {
          kind: 'angle.dihedral-realization',
          edge,
          first: fixed,
          second: moved,
          firstFoot: at,
          secondFoot: from,
          at,
          firstRay: fixed,
          secondRay: ray,
        },
        [
          { kind: 'foot-line', point: fixed, line: edge, foot: at },
          { kind: 'foot-line', point: moved, line: edge, foot: from },
          on(at, edge),
          translation,
          { kind: 'angle', target: { kind: 'rays', at, first: fixed, second: ray } },
        ],
        true,
      );
    }
  }
}

export function* incrementalAngleRoots(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind === 'angle' && view.goal.target.kind === 'lines') yield* lineAngles(view);
  else if (view.goal.kind === 'angle' && view.goal.target.kind === 'line-plane') yield* linePlaneAngles(view);
  else if (view.goal.kind === 'angle' && view.goal.target.kind === 'dihedral') {
    const snapshot = view.snapshot();
    const { edge, first, second } = view.goal.target;
    const named = !!view.requestedGoals?.().some((goal) => goal.kind === 'angle' && goal.target.kind === 'dihedral');
    if (
      view
        .requestedGoals?.()
        .some(
          (goal) =>
            goal.kind === 'angle' &&
            goal.target.kind === 'dihedral' &&
            sameLine(goal.target.edge, edge) &&
            [goal.target.first, goal.target.second].every((point) => point === first || point === second),
        )
    )
      yield* boxDihedralTransport(view, edge, first, second);
    // An authored subsegment keeps the question's edge and half-planes while the original base side supplies its median.
    const subsegment = named ? authoredSegmentCarrier(snapshot, edge) : undefined;
    const median = named ? centreMedian(view, subsegment ?? edge, first, second) : undefined;
    if (!median && !subsegment) yield* halfPlaneReplacements(view);
    yield* edgeDihedrals(view, median);
    if (median || subsegment) yield* halfPlaneReplacements(view);
  } else if (view.goal.kind === 'angle' && view.goal.target.kind === 'planes') yield* planeAngles(view);
  else if (view.goal.kind === 'length-sq') yield* translatedLengths(view);
}
