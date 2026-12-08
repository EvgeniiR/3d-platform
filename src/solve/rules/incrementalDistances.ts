/** Individual inverse distance theorems over an authenticated growing domain; all hypotheses remain open. */
import { footOnLine, footOnPlane } from '../../geometry/section';
import { RAD_ONE, radDiv, radEq, radFromInt, radIsZero, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub, type V3 } from '../../math/vec3';
import { factShape } from '../claim/factShape';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeAnchors, planeTriple } from '../claim/planes';
import { holds, resolvePlane, resolvePoint } from '../claim/truth';
import type { ClaimPattern, LineRef, RuleBinding, Triple } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { structuralIndex } from '../planning/structure';
import { equilateralTriangle } from '../planning/structure/shapes';
import { acquireIndexedDefinition, acquireSemanticPlane, authoredSegmentCarrier } from './incrementalObjects';
import { regularAltitudeFoot } from './regularMetric';
import { isoscelesApex, projectedRightTriangleRoles } from './incrementalMeasures';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const length = (line: LineRef): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine(line) });
const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line: canonicalLine(line) });
const member = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
const normal = (line: LineRef, plane: string): ClaimPattern => ({ kind: 'line-perp-plane', line: canonicalLine(line), plane });
const orthogonal = (first: LineRef, second: LineRef): Extract<ClaimPattern, { kind: 'orthogonal-directions' }> => ({
  kind: 'orthogonal-directions',
  first: canonicalLine(first),
  second: canonicalLine(second),
});
const row = (binding: RuleBinding, premises: readonly ClaimPattern[], eager?: true): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
  eager,
});

/** Transfer a division of a parallel edge to a face with a known planar altitude calculation. */
function* projectedEdgeDistance(
  view: IncrementalGeometryView,
  goal: Extract<ClaimPattern, { kind: 'distance-to-line-sq' }>,
): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const record = snapshot.points[goal.point];
  if (record?.origin !== 'given') return;
  const index = structuralIndex(snapshot);
  const base = authoredSegmentCarrier(snapshot, goal.line) ?? canonicalLine(goal.line);
  for (const division of definitionWitnesses(goal.point, record.definition)) {
    if (division.kind !== 'division' || radIsZero(division.t) || radEq(division.t, RAD_ONE)) continue;
    for (const { cycle, square } of index.structure.rings) {
      if (!view.spend()) return;
      if (!base.every((point) => cycle.includes(point))) continue;
      const ground = Object.keys(snapshot.planes).find((plane) => planeTriple(snapshot, plane)?.every((point) => cycle.includes(point)));
      if (!ground) continue;
      const normalAt = (end: string) => index.structure.normals.find(({ line, ring }) => ring === cycle && line.includes(end));
      const first = normalAt(division.a),
        second = normalAt(division.b);
      if (!first || !second || first.foot === 'centre' || second.foot === 'centre') continue;
      const [a, b] = [first.foot, second.foot];
      const corner = base.includes(a) ? b : a;
      const onSide = corner === a ? b : a;
      const opposite = base.find((point) => point !== onSide);
      if (!opposite || !base.includes(onSide) || base.includes(corner)) continue;
      const equilateral = !square && equilateralTriangle(index, [corner, onSide, opposite]);
      const rightAngle = orthogonal([corner, onSide], [corner, opposite]);
      const top = [division.a, division.b] as const;
      const lower = [a, b] as const;
      const translation = { kind: 'equal-directed-segments', first: top, second: lower } as const;
      if ((!equilateral && (!square || !holds(snapshot, rightAngle))) || !holds(snapshot, translation)) continue;
      const projection = yield {
        kind: 'acquire',
        request: { kind: 'definition', definition: { kind: 'division', a, b, t: division.t }, preferredName: 'P', structural: true },
      };
      if (!projection) continue;
      const foot = yield {
        kind: 'acquire',
        request: {
          kind: 'definition',
          definition: { kind: 'foot-line', point: projection, line: base },
          preferredName: 'H',
          continuation: true,
        },
      };
      if (!foot) continue;
      const vertical = canonicalLine([goal.point, projection]);
      const altitude = canonicalLine([projection, foot]);
      const lateral = [division.a, a] as const;
      const pair = { a: division.a, b: division.b, p: a, q: b, h: goal.point, m: projection };
      const planarFoot = { kind: 'foot-line', point: projection, line: base, foot } as const;
      yield row({ kind: 'distance.to-line', point: goal.point, line: goal.line, foot }, [
        { kind: 'foot-line', point: goal.point, line: base, foot },
        length([goal.point, foot]),
        ...(base.every((point) => goal.line.includes(point)) ? [] : goal.line.map((point) => on(point, base))),
      ]);
      yield row({ kind: 'perpendicular.three', point: goal.point, projection, foot, plane: ground, line: base }, [
        { kind: 'foot-plane', point: goal.point, foot: projection, plane: ground },
        member(projection, ground),
        { kind: 'line-in-plane', line: base, plane: ground },
        planarFoot,
      ]);
      yield row({ kind: 'metric.pythagoras', at: projection, a: goal.point, b: foot }, [
        orthogonal(vertical, altitude),
        length(vertical),
        length(altitude),
      ]);
      if (equilateral) {
        yield row({ kind: 'metric.altitude-sine', point: projection, foot, at: onSide, reference: corner, line: base }, [
          on(projection, [onSide, corner]),
          planarFoot,
          { kind: 'angle', target: { kind: 'rays', at: onSide, first: corner, second: opposite } },
          length([onSide, projection]),
        ]);
        yield row({ kind: 'angle.equilateral', at: onSide, a: corner, b: opposite }, [
          length([onSide, corner]),
          length([onSide, opposite]),
          length([corner, opposite]),
        ]);
      } else {
        yield row({ kind: 'metric.right-triangle-offset-altitude', point: projection, a: onSide, b: opposite, right: corner, foot }, [
          { kind: 'noncollinear', triangle: [corner, onSide, opposite] },
          on(projection, [onSide, corner]),
          rightAngle,
          planarFoot,
          length([projection, onSide]),
          length([corner, opposite]),
          length(base),
        ]);
      }
      yield row({ kind: 'projection.foot-plane', point: goal.point, foot: projection, plane: ground }, [
        member(projection, ground),
        normal(vertical, ground),
      ]);
      yield row({ kind: 'perpendicular.parallel-normal', line: vertical, normal: lateral, plane: ground }, [
        { kind: 'parallel-directions', first: vertical, second: lateral },
        normal(lateral, ground),
      ]);
      yield row({ kind: 'perpendicular.plane-direction', normal: vertical, line: altitude, plane: ground }, [
        normal(vertical, ground),
        { kind: 'line-in-plane', line: altitude, plane: ground },
      ]);
      yield row({ kind: 'metric.equal-segment', first: lateral, second: vertical }, [
        { kind: 'equal-directed-segments', first: [goal.point, projection], second: lateral },
        length(lateral),
      ]);
      yield row(
        {
          kind: radEq(division.t, radDiv(RAD_ONE, radFromInt(2))!) ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer',
          ...pair,
        },
        [translation, division, { kind: 'division', point: projection, a, b, t: division.t }],
      );
      return;
    }
  }
}

function* pointLine(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'distance-to-line-sq') return;
  const snapshot = view.snapshot();
  if (holds(snapshot, on(goal.point, goal.line) as Extract<ClaimPattern, { kind: 'on-line' }>)) {
    yield row({ kind: 'distance.to-line', point: goal.point, line: goal.line, foot: goal.point }, [on(goal.point, goal.line)]);
    return;
  }
  yield* projectedEdgeDistance(view, goal);
  const index = structuralIndex(snapshot);
  // A named subdivision can put the perpendicular in a smaller triangle. Use its full carrier as
  // another base for the altitude, with the two memberships open to the original source.
  const reference = authoredSegmentCarrier(snapshot, goal.line);
  if (reference && view.spend()) {
    const indexedFoot = index.footOnLine(goal.point, reference);
    const foot = indexedFoot ? yield* acquireIndexedDefinition(view, indexedFoot, 'H') : null;
    const perpendicular =
      foot ?? (yield { kind: 'acquire', request: { kind: 'foot-line', point: goal.point, line: reference, preferredName: 'H' } });
    if (perpendicular && perpendicular !== goal.point)
      yield row({ kind: 'distance.to-line', point: goal.point, line: goal.line, foot: perpendicular }, [
        { kind: 'foot-line', point: goal.point, line: reference, foot: perpendicular },
        length([goal.point, perpendicular]),
        ...goal.line.map((point) => on(point, reference)),
      ]);
  }
  const proposed = index.footOnLine(goal.point, goal.line);
  const feet = new Set<string>();
  // A midpoint on the target carrier exposes the median theorem; a coincident midpoint of another diagonal does not, and a point
  // the figure already holds at the foot needs no new one.
  if (!(proposed && snapshot.points[proposed]) && isoscelesApex(index, goal.point, goal.line)) {
    const midpoint = yield {
      kind: 'acquire',
      request: { kind: 'midpoint', a: goal.line[0], b: goal.line[1], preferredName: 'H', structural: true },
    };
    if (midpoint && midpoint !== goal.point) {
      feet.add(midpoint);
      yield row({ kind: 'distance.to-line', point: goal.point, line: goal.line, foot: midpoint }, [
        { kind: 'foot-line', point: goal.point, line: goal.line, foot: midpoint },
        length([goal.point, midpoint]),
      ]);
    }
  }
  // Retain the projection argument as a rival: measuring two equal legs can cost more than using a known planar projection.
  let foot = proposed ? yield* acquireIndexedDefinition(view, proposed, 'H') : null;
  if (!foot) foot = yield { kind: 'acquire', request: { kind: 'foot-line', point: goal.point, line: goal.line, preferredName: 'H' } };
  if (foot && foot !== goal.point && !feet.has(foot))
    yield row({ kind: 'distance.to-line', point: goal.point, line: goal.line, foot }, [
      { kind: 'foot-line', point: goal.point, line: goal.line, foot },
      length([goal.point, foot]),
    ]);
}

/** The share of the side `first`-`second` at which a vertex of a regular polygon of the figure has its altitude foot, if it has one. */
function regularFootShare(view: IncrementalGeometryView, vertex: string, first: string, second: string) {
  const snapshot = view.snapshot();
  for (const ring of structuralIndex(snapshot).structure.rings) {
    if (!view.spend()) return null;
    const share = regularAltitudeFoot(ring.cycle, vertex, [first, second]);
    if (share && holds(snapshot, { kind: 'regular-polygon', cycle: ring.cycle } as Extract<ClaimPattern, { kind: 'regular-polygon' }>))
      return share;
  }
  return null;
}

/**
 * The foot on a plane of a point that divides a segment, as the same division of the feet of the segment's ends. An end in the plane
 * is its own foot; the other end's foot must be an index point. Exact positions decide, the theorems still check every premise.
 */
function* divisionFoot(
  view: IncrementalGeometryView,
  point: string,
  plane: string,
  immediate = false,
): Generator<IncrementalGeometryEvent, string | null, string | null> {
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot),
    record = snapshot.points[point],
    target = resolvePlane(snapshot, plane),
    position = resolvePoint(snapshot, point);
  if (!record || !target || !position) return null;
  const exact = footOnPlane(position, target);
  if (!exact) return null;
  for (const division of definitionWitnesses(point, record.definition)) {
    if (division.kind !== 'division' || division.point !== point) continue;
    const feet: string[] = [];
    for (const end of [division.a, division.b]) {
      if (!view.spend()) return null;
      const indexed = holds(snapshot, member(end, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>) ? end : index.foot(end, plane);
      const foot = indexed ? yield* acquireIndexedDefinition(view, indexed, 'O', undefined, immediate, immediate) : null;
      if (!foot) break;
      feet.push(foot);
    }
    if (feet.length !== 2 || feet[0] === feet[1]) continue;
    const divided: string | null = yield {
      kind: 'acquire',
      request: {
        kind: 'definition',
        definition: { kind: 'division', a: feet[0], b: feet[1], t: division.t },
        preferredName: 'H',
        ...(immediate ? ({ structural: true, continuation: true } as const) : {}),
      },
    };
    const placed = divided && resolvePoint(view.snapshot(), divided);
    if (divided && divided !== point && placed && vEq(placed, exact)) return divided;
  }
  return null;
}

/** A square's diagonal midpoint supplies the endpoint foot without opening a second construction branch. */
function squareCentreShare(view: IncrementalGeometryView, point: string, plane: string): boolean {
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot);
  const definition = snapshot.points[point]?.definition;
  if (!definition) return false;
  const triple = planeTriple(snapshot, plane);
  if (!triple) return false;
  for (const division of definitionWitnesses(point, definition)) {
    if (division.kind !== 'division' || radSign(division.t) <= 0 || radSign(radSub(RAD_ONE, division.t)) <= 0) continue;
    for (const ring of index.structure.rings) {
      if (!view.spend()) return false;
      if (!ring.square || !triple.every((vertex) => ring.cycle.includes(vertex))) continue;
      const centre = index.centre(ring.cycle);
      if (
        centre &&
        ((ring.cycle.includes(division.a) && index.foot(division.b, plane) === centre) ||
          (ring.cycle.includes(division.b) && index.foot(division.a, plane) === centre))
      )
        return true;
    }
  }
  return false;
}

/** Reuse the legs of a right triangle to propose its normal section and its hypotenuse. */
function* rightAltitudeSection(view: IncrementalGeometryView, point: string, foot: string, plane: string): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const definition = snapshot.points[foot]?.definition;
  if (definition?.kind !== 'foot-line' || definition.point !== point) return;
  const [a, b] = definition.line;
  const first = canonicalLine([point, a]),
    second = canonicalLine([point, b]);
  const corner = orthogonal(first, second);
  if (!holds(snapshot, corner) || !definition.line.every((end) => holds(snapshot, { kind: 'in-plane', point: end, plane }))) return;
  const anchors = planeAnchors(snapshot, plane);
  for (let firstAt = 0; firstAt < anchors.length; firstAt++)
    for (let secondAt = firstAt + 1; secondAt < anchors.length; secondAt++) {
      if (!view.spend()) return;
      const line = canonicalLine([anchors[firstAt], anchors[secondAt]]);
      const acrossFirst = orthogonal(line, first),
        acrossSecond = orthogonal(line, second);
      if (!holds(snapshot, acrossFirst) || !holds(snapshot, acrossSecond)) continue;
      const section = yield* acquireSemanticPlane(view, [point, a, b]);
      if (!section || section === plane) return;
      const edge = canonicalLine(definition.line),
        altitude = canonicalLine([point, foot]);
      const inPlane = (line: LineRef, plane: string): ClaimPattern => ({ kind: 'line-in-plane', line, plane });
      yield row(
        { kind: 'perpendicular.two-directions', line, first, second, intersection: point, plane: section },
        [acrossFirst, acrossSecond, inPlane(first, section), inPlane(second, section), on(point, first), on(point, second)],
        true,
      );
      yield row({ kind: 'perpendicular.planes', first: plane, second: section, line }, [inPlane(line, plane), normal(line, section)], true);
      yield row(
        { kind: 'perpendicular.plane-section', first: section, second: plane, edge, line: altitude, at: foot },
        [
          { kind: 'planes-perpendicular', first: section, second: plane },
          inPlane(edge, section),
          inPlane(edge, plane),
          inPlane(altitude, section),
          orthogonal(altitude, edge),
          on(foot, edge),
          on(foot, altitude),
        ],
        true,
      );
      yield row({ kind: 'metric.pythagoras', at: point, a, b }, [corner, length(first), length(second)], true);
      yield row(
        { kind: 'metric.right-triangle-altitude', at: point, a, b, foot },
        [corner, length(first), length(second), length(edge), { kind: 'foot-line', point, line: edge, foot }],
        true,
      );
      return;
    }
}

/** A section trace is proposed one carrier at a time; numeric projection supplies no incidence or perpendicular premise. */
function* perpendicularFeet(
  view: IncrementalGeometryView,
  point: string,
  plane: string,
  dividedFoot: string | null,
): Generator<IncrementalGeometryEvent, FootFallback | undefined, string | null> {
  const initial = view.snapshot(),
    index = structuralIndex(initial),
    target = resolvePlane(initial, plane),
    position = resolvePoint(initial, point);
  if (!target || !position) return;
  const exact = footOnPlane(position, target);
  if (!exact || vEq(exact, position)) return;
  const requestedDistance = view.requestedGoals?.().some((root) => root.kind === 'distance-sq' && root.plane === plane);
  const seen = new Set<string>();
  const emit = function* (foot: string): Generator<IncrementalGeometryEvent, void, string | null> {
    if (seen.has(foot)) return;
    seen.add(foot);
    if (requestedDistance) yield* rightAltitudeSection(view, point, foot, plane);
    yield row({ kind: 'distance.perpendicular', point, foot, plane }, [
      member(foot, plane),
      normal([point, foot], plane),
      length([point, foot]),
    ]);
    yield row({ kind: 'distance.from-foot', point, foot, plane }, [{ kind: 'foot-plane', point, foot, plane }, length([point, foot])]);
  };
  // A point that divides a segment projects onto the same division of the projections of its ends: the foot is placed by its
  // share, and the parallels through the ends give the height and the foot's position as similar triangles. These rows come
  // first: an index point at the same place proves its perpendicular by the longer route of a foot with no share.
  const division = dividedFoot ?? (yield* divisionFoot(view, point, plane));
  if (division) yield* emit(division);
  const indexed = index.foot(point, plane);
  if (indexed) {
    const foot = yield* acquireIndexedDefinition(view, indexed, 'H');
    if (foot && foot !== point) yield* emit(foot);
  }
  // A foot that the figure names itself stands at the exact foot: a foot-line object constructed there adds a point and no argument.
  if ([...seen].some((foot) => initial.points[foot]?.origin === 'given')) return;
  const members = index.pointsIn(plane);
  // Points of one carrier line give one foot; a second pair on the same line would only wait for another object.
  const carried: { readonly a: V3; readonly direction: V3 }[] = [];
  for (let at = 0; at < members.length; at++)
    for (let other = at + 1; other < members.length; other++) {
      if (!view.spend()) return;
      const a = index.position(members[at]),
        b = index.position(members[other]);
      if (!a || !b || vIsZero(vSub(a, b))) continue;
      const projection = footOnLine(position, a, b);
      if (!projection || !vEq(projection, exact)) continue;
      const direction = vSub(b, a);
      if (carried.some((line) => vIsZero(vCross(line.direction, direction)) && vIsZero(vCross(line.direction, vSub(a, line.a))))) continue;
      const first = yield* acquireIndexedDefinition(view, members[at], 'O');
      const second = yield* acquireIndexedDefinition(view, members[other], 'M');
      if (!first || !second || first === second) continue;
      // The perpendicular from a vertex of a regular polygon to the line of a side meets it at a known share of that side: the
      // foot is placed by that share and the side altitude of the polygon gives the length, with no foot-line bookkeeping.
      const share = regularFootShare(view, point, first, second);
      if (share) {
        const divided = yield {
          kind: 'acquire',
          request: { kind: 'definition', definition: { kind: 'division', a: share.a, b: share.b, t: share.t }, preferredName: 'H' },
        };
        if (divided && divided !== point && !seen.has(divided)) {
          seen.add(divided);
          yield row({ kind: 'distance.perpendicular', point, foot: divided, plane }, [
            member(divided, plane),
            normal([point, divided], plane),
            length([point, divided]),
          ]);
        }
      }
      const foot = yield {
        kind: 'acquire',
        request: { kind: 'foot-line', point, line: canonicalLine([first, second]), preferredName: 'H' },
      };
      if (!foot) continue;
      carried.push({ a, direction });
      yield* emit(foot);
    }
  if (seen.size) return;
  // The foot of the plane is a blind object (no structural point stands for it): the figure's own proposals of the goal go first.
  return function* () {
    const triple = planeTriple(view.snapshot(), plane);
    if (triple) {
      const foot = yield {
        kind: 'acquire',
        request: { kind: 'definition', definition: { kind: 'foot-plane', point, plane: triple }, preferredName: 'H' },
      };
      if (foot) yield* emit(foot);
    }
  };
}
type FootFallback = () => Generator<IncrementalGeometryEvent, void, string | null>;

/** A midpoint at the foot of a native height supplies a reference distance for an authored share. */
function* midpointScale(
  view: IncrementalGeometryView,
  goal: { readonly point: string; readonly plane: string },
): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const record = snapshot.points[goal.point];
  const definition = record?.definition;
  if (record?.origin !== 'given' || definition?.kind !== 'division') return;
  if (view.rules && !view.rules.some(({ id }) => id === 'distance.share-scale')) return;
  const index = structuralIndex(snapshot);
  const midpoint = index.midpoint(definition.a, definition.b);
  const inPlane = index.pointsIn(goal.plane);
  if (!midpoint || midpoint === goal.point || inPlane.includes(midpoint)) return;
  const hasNativeHeight = index.structure.normals.some(
    ({ ring, foot, line }) =>
      foot === 'centre' && index.centre(ring) === midpoint && line.some((end) => inPlane.includes(index.canonical(end))),
  );
  if (!hasNativeHeight) return;
  for (const [a, share] of [
    [definition.a, definition.t],
    [definition.b, radSub(RAD_ONE, definition.t)],
  ] as const) {
    if (!view.spend()) return;
    if (!inPlane.includes(a)) continue;
    const reference = yield* acquireIndexedDefinition(view, midpoint, 'Q', undefined, true, true);
    if (!reference || reference === goal.point) continue;
    yield row(
      { kind: 'distance.share-scale', point: goal.point, a, b: reference, plane: goal.plane },
      [
        member(a, goal.plane),
        { kind: 'division', point: goal.point, a, b: reference, t: radMul(share, radFromInt(2)) },
        { kind: 'distance-sq', point: reference, plane: goal.plane },
      ],
      true,
    );
  }
}

/** Authored and acquired affine relationships retain their original directed shares; they need no new object. */
function* divisionScales(
  view: IncrementalGeometryView,
  goal: { readonly point: string; readonly plane: string },
): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const rings = structuralIndex(snapshot).structure.rings;
  const inPlane = (point: string) => holds(snapshot, member(point, goal.plane) as Extract<ClaimPattern, { kind: 'in-plane' }>);
  for (const [point, record] of Object.entries(snapshot.points)) {
    if (!view.spend()) return;
    for (const division of definitionWitnesses(point, record.definition)) {
      if (division.kind !== 'division') continue;
      for (const [a, b] of [
        [division.a, division.b],
        [division.b, division.a],
      ] as const) {
        if (!inPlane(a)) continue;
        if (goal.point === point) {
          // A divided side ending in the target plane can reuse a native regular-polygon
          // altitude. Open it before committing to the general triangle of the divided point.
          const useSideAltitude =
            record.origin === 'given' &&
            rings.some(({ cycle, regular }) => {
              const at = cycle.indexOf(a);
              if (!regular || cycle.length !== 6 || at < 0) return false;
              const adjacent = [cycle[(at + cycle.length - 1) % cycle.length], cycle[(at + 1) % cycle.length]];
              return adjacent.includes(b) && adjacent.some((end) => end !== b && inPlane(end));
            });
          yield row(
            { kind: 'distance.share-scale', point, a, b, plane: goal.plane },
            [member(a, goal.plane), division, { kind: 'distance-sq', point: b, plane: goal.plane }],
            useSideAltitude ? true : undefined,
          );
        }
        if (goal.point === b)
          yield row({ kind: 'distance.affine-scale', point, a, b, plane: goal.plane, inverse: true }, [
            member(a, goal.plane),
            division,
            { kind: 'distance-sq', point, plane: goal.plane },
          ]);
      }
    }
  }
}

/** A division of an adjacent side of a regular hexagon scales its exterior altitude.
 * The lateral direction witnesses why this base-plane altitude is also normal to the side plane. */
function* regularSideDivisionDistance(view: IncrementalGeometryView, goal: PlaneDistanceGoal): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const record = snapshot.points[goal.point];
  if (record?.origin !== 'given') return;
  const index = structuralIndex(snapshot);
  const inPlane = (point: string) => holds(snapshot, member(point, goal.plane) as Extract<ClaimPattern, { kind: 'in-plane' }>);
  for (const division of definitionWitnesses(goal.point, record.definition)) {
    if (division.kind !== 'division' || radSign(division.t) <= 0 || radSign(radSub(RAD_ONE, division.t)) <= 0) continue;
    for (const [corner, vertex] of [
      [division.a, division.b],
      [division.b, division.a],
    ]) {
      if (!inPlane(corner) || inPlane(vertex)) continue;
      for (const { cycle, regular } of index.structure.rings) {
        const at = cycle.indexOf(corner);
        if (!regular || cycle.length !== 6 || at < 0 || !view.spend()) continue;
        const neighbours = [cycle[(at + 5) % 6], cycle[(at + 1) % 6]];
        if (!neighbours.includes(vertex)) continue;
        const sideEnd = neighbours.find((point) => point !== vertex && inPlane(point));
        if (!sideEnd) continue;
        const ground = Object.keys(snapshot.planes).find((plane) => planeTriple(snapshot, plane)?.every((point) => cycle.includes(point)));
        const lateral = index.structure.normals.find(
          ({ foot, line, ring }) => foot === sideEnd && ring === cycle && line.every(inPlane),
        )?.line;
        const side = canonicalLine([corner, sideEnd]);
        const reference = regularAltitudeFoot(cycle, vertex, side);
        if (!ground || !lateral || !reference) continue;
        const outside = yield {
          kind: 'acquire',
          request: { kind: 'definition', definition: { kind: 'division', ...reference }, preferredName: 'Q', structural: true },
        };
        if (!outside) continue;
        const t = division.a === corner ? division.t : radSub(RAD_ONE, division.t);
        const foot = yield {
          kind: 'acquire',
          request: { kind: 'definition', definition: { kind: 'division', a: corner, b: outside, t }, preferredName: 'H', structural: true },
        };
        if (!foot) continue;
        const fullHeight = canonicalLine([vertex, outside]),
          height = canonicalLine([goal.point, foot]);
        yield row({ kind: 'distance.perpendicular', point: goal.point, foot, plane: goal.plane }, [
          member(foot, goal.plane),
          normal(height, goal.plane),
          length(height),
        ]);
        yield row(
          { kind: 'similarity.parallel-division', vertex: corner, first: vertex, second: outside, point: goal.point, image: foot },
          [division, { kind: 'division', point: foot, a: corner, b: outside, t }, length(fullHeight)],
        );
        yield row({ kind: 'perpendicular.parallel-normal', line: height, normal: fullHeight, plane: goal.plane }, [
          { kind: 'parallel-directions', first: height, second: fullHeight },
          normal(fullHeight, goal.plane),
        ]);
        yield row({ kind: 'regular.side-altitude', cycle, vertex, side, foot: outside }, [
          { kind: 'regular-polygon', cycle },
          { kind: 'division', point: outside, ...reference },
          on(outside, side),
          length(side),
        ]);
        yield row({ kind: 'perpendicular.plane-direction', normal: lateral, line: fullHeight, plane: ground }, [
          normal(lateral, ground),
          { kind: 'line-in-plane', line: fullHeight, plane: ground },
        ]);
        yield row(
          {
            kind: 'perpendicular.two-directions',
            line: fullHeight,
            first: side,
            second: lateral,
            intersection: sideEnd,
            plane: goal.plane,
          },
          [
            orthogonal(fullHeight, side),
            orthogonal(fullHeight, lateral),
            { kind: 'line-in-plane', line: side, plane: goal.plane },
            { kind: 'line-in-plane', line: lateral, plane: goal.plane },
            on(sideEnd, side),
            on(sideEnd, lateral),
          ],
        );
        return;
      }
    }
  }
}

function* symmetricDistances(
  view: IncrementalGeometryView,
  goal: { readonly point: string; readonly plane: string },
  index: ReturnType<typeof structuralIndex>,
): IncrementalGeometryCursor {
  for (const other of index.domain) {
    if (!view.spend()) return;
    if (other === goal.point) continue;
    const proposed = index.midpoint(goal.point, other);
    if (!proposed || !index.pointsIn(goal.plane).includes(proposed)) continue;
    const centre = yield* acquireIndexedDefinition(view, proposed, 'O');
    if (!centre) continue;
    yield row({ kind: 'distance.equal-transfer', point: goal.point, other, plane: goal.plane }, [
      { kind: 'equal-plane-distances', first: goal.point, second: other, plane: goal.plane },
      { kind: 'distance-sq', point: other, plane: goal.plane },
    ]);
  }
}

type PlaneDistanceGoal = Extract<ClaimPattern, { kind: 'distance-sq' }>;
const volumeDistance = ({ point, plane }: PlaneDistanceGoal, face: Triple) =>
  row({ kind: 'distance.from-volume', point, base: face, plane }, [
    { kind: 'tetra-volume-sq', tetra: [point, ...face] },
    { kind: 'triangle-area-sq', triangle: face },
    ...face.map((memberPoint) => member(memberPoint, plane)),
  ]);

/** Only a proved target-plane membership lets an independent tetrahedron use its full face. */
function* fullVolumeBases(view: IncrementalGeometryView, goal: PlaneDistanceGoal, anchors: Triple): IncrementalGeometryCursor {
  const { point, plane } = goal;
  if (!view.rules?.some(({ id }) => id === 'area.projected-right-triangle')) return;
  const snapshot = view.snapshot();
  for (const third of anchors) {
    if (!view.spend()) return;
    const edge = canonicalLine(anchors.filter((anchor) => anchor !== third) as [string, string]);
    const carrier = authoredSegmentCarrier(snapshot, edge);
    const replacement = carrier?.find((end) => !edge.includes(end));
    const common = carrier?.find((end) => edge.includes(end));
    if (!carrier || !replacement || !common || anchors.includes(replacement) || replacement === point) continue;
    const base: Triple = [carrier[0], carrier[1], third];
    // Start with structural bases whose area already has the right-triangle calculation available.
    if (projectedRightTriangleRoles(snapshot, base, view.spend, point).next().done) continue;
    yield row(
      { kind: 'parallel.on-line', first: edge, second: carrier },
      edge.map((end) => on(end, carrier)),
    );
    yield row({ kind: 'incidence.parallel-carrier', point: replacement, through: common, along: edge, plane }, [
      { kind: 'parallel-directions', first: edge, second: carrier },
      ...[...new Set([common, ...edge])].map((end) => member(end, plane)),
    ]);
    yield volumeDistance(goal, base);
  }
}

/** A native height over an alternative right triangle proposes a volume without the requested altitude. */
function hasNativeRightVolumeBase(view: IncrementalGeometryView, point: string, anchors: Triple): boolean {
  const snapshot = view.snapshot();
  const tetrahedron = [point, ...anchors];
  let alternate = false;
  for (const { line, ring } of structuralIndex(snapshot).structure.normals) {
    if (!view.spend()) return false;
    // A native perpendicular to the requested plane is an even more direct construction.
    if (line.includes(point) && anchors.every((vertex) => ring.includes(vertex))) return false;
    if (alternate) continue;
    const apex = line.find((vertex) => anchors.includes(vertex) && !ring.includes(vertex));
    if (!apex) continue;
    const base = tetrahedron.filter((vertex) => vertex !== apex);
    if (!base.every((vertex) => ring.includes(vertex))) continue;
    alternate = base.some((vertex) => {
      const [a, b] = base.filter((other) => other !== vertex);
      return holds(snapshot, orthogonal([vertex, a], [vertex, b]));
    });
  }
  return alternate;
}

function* pointPlane(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'distance-sq') return;
  const snapshot = view.snapshot();
  if (holds(snapshot, member(goal.point, goal.plane) as Extract<ClaimPattern, { kind: 'in-plane' }>))
    yield row({ kind: 'distance.zero', point: goal.point, plane: goal.plane }, [member(goal.point, goal.plane)]);
  const dividedFoot =
    view.context?.method !== 'volume' && squareCentreShare(view, goal.point, goal.plane)
      ? yield* divisionFoot(view, goal.point, goal.plane, true)
      : null;
  if (!dividedFoot && view.context?.method !== 'volume') {
    yield* midpointScale(view, goal);
    yield* divisionScales(view, goal);
  }
  // Every original volume root separately proves its supporting height independent of this distance.
  const base = planeAnchors(snapshot, goal.plane);
  const original = base.length === 3 && !base.includes(goal.point) ? (base as Triple) : undefined;
  if (view.context?.method === 'volume') {
    if (!original) return;
    yield* fullVolumeBases(view, goal, original);
    yield volumeDistance(goal, original);
    return;
  }
  const roots = view.requestedGoals?.() ?? [];
  const pointPlaneRoot = roots.some((root) => root.kind === 'distance-sq' && root.point === goal.point && root.plane === goal.plane);
  const skewReduction = roots.some(({ kind }) => kind === 'distance-between-lines-sq');
  const earlyVolume =
    original &&
    (pointPlaneRoot || skewReduction) &&
    view.rules?.some(({ id }) => id === 'distance.from-volume') &&
    hasNativeRightVolumeBase(view, goal.point, original)
      ? original
      : undefined;
  if (earlyVolume) yield volumeDistance(goal, earlyVolume);
  if (pointPlaneRoot) yield* regularSideDivisionDistance(view, goal);
  if (skewReduction) yield* symmetricDistances(view, goal, structuralIndex(snapshot));
  const footFallback = yield* perpendicularFeet(view, goal.point, goal.plane, dividedFoot);
  if (dividedFoot) yield* divisionScales(view, goal);
  // A point of the plane can project onto a candidate normal through the target. The incidence and normal stay open.
  const targetPlane = resolvePlane(snapshot, goal.plane),
    position = resolvePoint(snapshot, goal.point);
  const roleIndex = structuralIndex(snapshot);
  if (targetPlane && position)
    for (const end of roleIndex.domain) {
      if (!view.spend()) return;
      const other = roleIndex.position(end);
      if (!other || end === goal.point || !vIsZero(vCross(vSub(other, position), targetPlane.normal))) continue;
      const actual = yield* acquireIndexedDefinition(view, end, 'N');
      if (!actual) continue;
      const carrier = canonicalLine([goal.point, actual]);
      for (const point of [...base].sort()) {
        if (!view.spend()) return;
        const value = resolvePoint(view.snapshot(), point);
        if (!value || !footOnLine(value, position, other)) continue;
        const foot = yield { kind: 'acquire', request: { kind: 'foot-line', point, line: carrier, preferredName: 'H' } };
        if (foot && foot !== goal.point)
          yield row({ kind: 'distance.perpendicular', point: goal.point, foot, plane: goal.plane }, [
            member(foot, goal.plane),
            normal([goal.point, foot], goal.plane),
            length([goal.point, foot]),
          ]);
      }
    }
  if (!skewReduction) yield* symmetricDistances(view, goal, roleIndex);
  // Equal distances along a connector parallel to the plane are a separate open theorem, not a section recipe.
  const carriers = roleIndex.pointsIn(goal.plane);
  for (const proposed of roleIndex.all) {
    if (!view.spend()) return;
    if (proposed === goal.point || carriers.includes(proposed)) continue;
    const connector = canonicalLine([goal.point, proposed]);
    if (!roleIndex.parallels(connector).some((carrier) => carrier.every((point) => carriers.includes(point)))) continue;
    const other = yield* acquireIndexedDefinition(view, proposed, 'M');
    if (other && other !== goal.point)
      yield row({ kind: 'distance.equal-transfer', point: goal.point, other, plane: goal.plane }, [
        { kind: 'equal-plane-distances', first: goal.point, second: other, plane: goal.plane },
        { kind: 'distance-sq', point: other, plane: goal.plane },
      ]);
  }
  if (original && !earlyVolume) yield volumeDistance(goal, original);
  if (footFallback) yield* footFallback();
}

function* skew(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'distance-between-lines-sq') return;
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot);
  const volume =
    new Set([...goal.first, ...goal.second]).size === 4
      ? row({ kind: 'distance.lines-volume', first: goal.first, second: goal.second }, [
          { kind: 'tetra-volume-sq', tetra: [...goal.first, ...goal.second] },
          length(goal.first),
          length(goal.second),
          { kind: 'angle', target: { kind: 'lines', first: goal.first, second: goal.second } },
        ])
      : undefined;
  if (view.context?.method === 'volume' && volume) yield volume;
  if (view.context?.method !== 'volume' && view.rules?.some(({ id }) => id === 'distance.lines-common-perpendicular')) {
    const stated = new Set(
      Object.values(snapshot.sources)
        .filter(({ claim }) => claim.kind === 'length-sq')
        .map(({ claim }) => factShape(claim)),
    );
    for (const p of goal.first)
      for (const q of goal.second) {
        if (!view.spend()) return;
        const span = [p, q] as const;
        const firstNormal = { kind: 'orthogonal-directions', first: span, second: goal.first } as const;
        const secondNormal = { kind: 'orthogonal-directions', first: span, second: goal.second } as const;
        if (!stated.has(factShape(length(span)))) continue;
        const statedNormal = (carrier: LineRef) =>
          index.structure.normals.some(
            ({ line, ring }) => line.includes(p) && line.includes(q) && carrier.every((end) => ring.includes(end)),
          );
        if (!statedNormal(goal.first) || !statedNormal(goal.second)) continue;
        // The source already gives the length and both perpendicular directions. No auxiliary point is required.
        yield row({ kind: 'distance.lines-common-perpendicular', first: goal.first, second: goal.second, p, q }, [
          on(p, goal.first),
          on(q, goal.second),
          length(span),
          firstNormal,
          secondNormal,
        ]);
        return;
      }
  }
  const deferredPlanes: [LineRef, LineRef, LineRef, Triple][] = [];
  const placePlane = function* (first: LineRef, second: LineRef, carrier: LineRef, points: Triple): IncrementalGeometryCursor {
    const admitted = new Map<string, string>();
    for (const point of new Set([...points, ...carrier])) {
      const id = yield* acquireIndexedDefinition(view, point, 'M');
      if (!id) break;
      admitted.set(point, id);
    }
    if (![...points, ...carrier].every((point) => admitted.has(point))) return;
    const plane = yield* acquireSemanticPlane(view, points.map((point) => admitted.get(point)!) as unknown as Triple);
    if (!plane) return;
    const actualCarrier = carrier.map((point) => admitted.get(point)!) as unknown as LineRef;
    const point = second[0];
    yield row({ kind: 'distance.lines-plane', first, second, plane, carrier: actualCarrier, point }, [
      { kind: 'line-in-plane', line: first, plane },
      { kind: 'line-in-plane', line: actualCarrier, plane },
      { kind: 'parallel-directions', first: second, second: actualCarrier },
      on(point, second),
      // The intersecting carriers in the receiving plane prove the projected lines meet.
      { kind: 'not-parallel-directions', first, second: actualCarrier },
      { kind: 'distance-sq', point, plane },
    ]);
  };
  const seen = new Set<string>();
  // The exact coordinates propose a division role; both perpendicularities and its length still need checked proofs.
  const commonPerpendicularFromDivision = function* (): IncrementalGeometryCursor {
    const [a, b, c, d] = [...goal.first, ...goal.second].map((point) => resolvePoint(snapshot, point));
    if (a && b && c && d) {
      const u = vSub(b, a),
        v = vSub(d, c),
        w = vSub(c, a),
        uu = vLenSq(u),
        vv = vLenSq(v),
        uv = vDot(u, v);
      const t = radDiv(radSub(radMul(vDot(w, u), vv), radMul(vDot(w, v), uv)), radSub(radMul(uu, vv), radSquare(uv)));
      // A common perpendicular that meets the first line at an index point already has a construction role
      // (a midpoint or a given point); this division role is for a foot that no index point stands for.
      const at = t && index.locate(vAdd(a, vScale(u, t)));
      if (t && !at && view.spend()) {
        const p = yield {
          kind: 'acquire',
          request: { kind: 'definition', definition: { kind: 'division', a: goal.first[0], b: goal.first[1], t }, preferredName: 'M' },
        };
        const q = p ? yield { kind: 'acquire', request: { kind: 'foot-line', point: p, line: goal.second, preferredName: 'N' } } : null;
        if (p && q && p !== q) {
          const binding = { kind: 'distance.lines-common-perpendicular' as const, first: goal.first, second: goal.second, p, q };
          seen.add(stableKey(binding));
          yield row(binding, [
            on(p, goal.first),
            on(q, goal.second),
            length([p, q]),
            orthogonal([p, q], goal.first),
            orthogonal([p, q], goal.second),
          ]);
        }
      }
    }
  };
  const orientations = [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ] as const;
  const receiving = orientations.map(([first, second]) => {
    const pointsOnFirst = index.onLine(first);
    const hullEnds = pointsOnFirst.filter((point) => index.structure.faces.some((face) => face.includes(point)));
    const [a, b] = hullEnds.length >= 2 ? hullEnds : first;
    return { first, second, a, b, pointsOnFirst, parallels: index.parallels(second) };
  });
  // Equal sides of the receiving triangle give a structural median proof a head start.
  // Elsewhere keep the direct construction first so a less promising plane cannot exhaust its allowance.
  const planeFirst =
    view.context?.method !== 'volume' &&
    receiving.some(({ a, b, pointsOnFirst, parallels }) =>
      parallels.some((carrier) => {
        const third = carrier.find((point) => !pointsOnFirst.includes(point));
        return third !== undefined && equilateralTriangle(index, [a, b, third]);
      }),
    );
  if (view.context?.method !== 'volume' && !planeFirst) yield* commonPerpendicularFromDivision();
  for (const { first, second, a, b, pointsOnFirst, parallels } of receiving) {
    const candidates = view.context?.method === 'volume' ? [] : index.onLine(first);
    for (const proposed of candidates) {
      if (!view.spend()) return;
      const pPosition = index.position(proposed),
        a = index.position(second[0]),
        b = index.position(second[1]);
      if (!pPosition || !a || !b) continue;
      const qPosition = footOnLine(pPosition, a, b);
      if (!qPosition || vEq(qPosition, pPosition)) continue;
      const delta = vSub(qPosition, pPosition),
        u = vSub(index.position(first[1])!, index.position(first[0])!);
      // Exact screening only: the theorem still demands both independently checked perpendicularities.
      if (!radIsZero(vDot(delta, u))) continue;
      const p = yield* acquireIndexedDefinition(view, proposed, 'M');
      if (!p) continue;
      const indexed = index.footOnLine(proposed, second);
      let q = indexed ? yield* acquireIndexedDefinition(view, indexed, 'N') : null;
      if (!q) q = yield { kind: 'acquire', request: { kind: 'foot-line', point: p, line: second, preferredName: 'N' } };
      if (!q || p === q) continue;
      const binding = { kind: 'distance.lines-common-perpendicular' as const, first, second, p, q },
        key = stableKey(binding);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!holds(view.snapshot(), orthogonal([p, q], first) as Extract<ClaimPattern, { kind: 'orthogonal-directions' }>)) continue;
      if (view.rules?.some(({ id }) => id === 'incidence.replace-carrier'))
        for (const [foot, named] of [
          [p, first],
          [q, second],
        ] as const) {
          const carrier = authoredSegmentCarrier(snapshot, named);
          if (!carrier || named.includes(foot)) continue;
          // The authored subsegment and the foot lie on one carrier. No ratio along it is needed.
          const memberships = [...new Set([foot, ...named])].filter((point) => !carrier.includes(point));
          yield row(
            { kind: 'incidence.replace-carrier', point: foot, line: named, carrier },
            memberships.map((point) => on(point, carrier)),
          );
        }
      yield row(binding, [on(p, first), on(q, second), length([p, q]), orthogonal([p, q], first), orthogonal([p, q], second)]);
    }
    for (const carrier of parallels) {
      if (!view.spend()) return;
      const third = carrier.find((point) => !first.includes(point));
      if (!third) continue;
      const points = [a, b, third] as const;
      const members = index.pointsIn(points);
      if (![...first, ...carrier].every((point) => members.includes(point))) {
        // The chosen anchor can be a point of the first line omitted from its task field.
        // Try the corrected plane after the ordinary candidates retain their search order.
        const offLine = carrier.find((point) => !pointsOnFirst.includes(point));
        if (pointsOnFirst.includes(third) && offLine) deferredPlanes.push([first, second, carrier, [a, b, offLine]]);
        continue;
      }
      yield* placePlane(first, second, carrier, points);
    }
  }
  if (planeFirst) yield* commonPerpendicularFromDivision();
  if (view.context?.method !== 'volume' && volume) yield volume;
  for (const candidate of deferredPlanes) yield* placePlane(...candidate);
}

export function* incrementalDistanceRoots(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind === 'distance-to-line-sq') yield* pointLine(view);
  else if (view.goal.kind === 'distance-sq') yield* pointPlane(view);
  else if (view.goal.kind === 'distance-between-lines-sq') yield* skew(view);
  else if (view.goal.kind === 'foot-line')
    yield row({ kind: 'projection.foot-line', point: view.goal.point, line: view.goal.line, foot: view.goal.foot }, [
      on(view.goal.foot, view.goal.line),
      orthogonal([view.goal.point, view.goal.foot], view.goal.line),
    ]);
  else if (view.goal.kind === 'equal-plane-distances') {
    const goal = view.goal,
      index = structuralIndex(view.snapshot());
    const proposed = index.midpoint(goal.first, goal.second);
    if (proposed && index.pointsIn(goal.plane).includes(proposed)) {
      const centre = yield* acquireIndexedDefinition(view, proposed, 'O');
      if (centre)
        yield row({ kind: 'distance.central-symmetry', first: goal.first, second: goal.second, centre, plane: goal.plane }, [
          { kind: 'division', point: centre, a: goal.first, b: goal.second, t: parseExact('1/2') },
          member(centre, goal.plane),
        ]);
    }
    const connector = canonicalLine([goal.first, goal.second]),
      members = index.pointsIn(goal.plane);
    for (const proposedCarrier of index.parallels(connector)) {
      if (!view.spend()) return;
      if (!proposedCarrier.every((point) => members.includes(point))) continue;
      const first = yield* acquireIndexedDefinition(view, proposedCarrier[0], 'M');
      const second = yield* acquireIndexedDefinition(view, proposedCarrier[1], 'N');
      if (!first || !second || first === second) continue;
      const carrier = canonicalLine([first, second]);
      for (const kind of ['parallel-directions', 'equal-directed-segments'] as const)
        yield row({ kind: 'distance.parallel-line', point: goal.first, other: goal.second, line: connector, carrier, plane: goal.plane }, [
          on(goal.first, connector),
          on(goal.second, connector),
          { kind, first: connector, second: carrier },
          { kind: 'line-in-plane', line: carrier, plane: goal.plane },
        ]);
    }
  }
}
