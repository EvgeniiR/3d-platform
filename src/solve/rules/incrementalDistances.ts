/** Individual inverse distance theorems over an authenticated growing domain; all hypotheses remain open. */
import { footOnLine, footOnPlane } from '../../geometry/section';
import { RAD_ONE, radDiv, radIsZero, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub, type V3 } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeAnchors, planeTriple } from '../claim/planes';
import { holds, resolvePlane, resolvePoint } from '../claim/truth';
import type { ClaimPattern, LineRef, RuleBinding, Triple } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { structuralIndex } from '../planning/structure';
import { acquireIndexedDefinition, acquireSemanticPlane } from './incrementalObjects';
import { regularAltitudeFoot } from './regularMetric';
import { isoscelesApex } from './incrementalMeasures';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const length = (line: LineRef): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine(line) });
const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line: canonicalLine(line) });
const member = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
const normal = (line: LineRef, plane: string): ClaimPattern => ({ kind: 'line-perp-plane', line: canonicalLine(line), plane });
const orthogonal = (first: LineRef, second: LineRef): ClaimPattern => ({
  kind: 'orthogonal-directions',
  first: canonicalLine(first),
  second: canonicalLine(second),
});
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
});

function* pointLine(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'distance-to-line-sq') return;
  const snapshot = view.snapshot();
  if (holds(snapshot, on(goal.point, goal.line) as Extract<ClaimPattern, { kind: 'on-line' }>)) {
    yield row({ kind: 'distance.to-line', point: goal.point, line: goal.line, foot: goal.point }, [on(goal.point, goal.line)]);
    return;
  }
  const index = structuralIndex(snapshot),
    proposed = index.footOnLine(goal.point, goal.line);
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
  const seen = new Set<string>();
  const emit = function* (foot: string): Generator<IncrementalGeometryEvent, void, string | null> {
    if (seen.has(foot)) return;
    seen.add(foot);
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

/** Authored and acquired affine relationships retain their original directed shares; they need no new object. */
function* divisionScales(
  view: IncrementalGeometryView,
  goal: { readonly point: string; readonly plane: string },
): IncrementalGeometryCursor {
  for (const [point, record] of Object.entries(view.snapshot().points)) {
    if (!view.spend()) return;
    for (const division of definitionWitnesses(point, record.definition)) {
      if (division.kind !== 'division') continue;
      for (const [a, b] of [
        [division.a, division.b],
        [division.b, division.a],
      ] as const) {
        if (!holds(view.snapshot(), member(a, goal.plane) as Extract<ClaimPattern, { kind: 'in-plane' }>)) continue;
        if (goal.point === point)
          yield row({ kind: 'distance.share-scale', point, a, b, plane: goal.plane }, [
            member(a, goal.plane),
            division,
            { kind: 'distance-sq', point: b, plane: goal.plane },
          ]);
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
  if (!dividedFoot && view.context?.method !== 'volume') yield* divisionScales(view, goal);
  // Every original volume root separately proves its supporting height independent of this distance.
  const base = planeAnchors(snapshot, goal.plane);
  const volume =
    base.length === 3 && !base.includes(goal.point)
      ? row({ kind: 'distance.from-volume', point: goal.point, base: base as unknown as Triple, plane: goal.plane }, [
          { kind: 'tetra-volume-sq', tetra: [goal.point, ...base] as [string, string, string, string] },
          { kind: 'triangle-area-sq', triangle: base as unknown as Triple },
          ...base.map((point) => member(point, goal.plane)),
        ])
      : undefined;
  if (view.context?.method === 'volume') {
    if (volume) yield volume;
    return;
  }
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
  const index = structuralIndex(snapshot);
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
  if (volume) yield volume;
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
  const seen = new Set<string>();
  // Exact scalar screening proposes a division role; it does not prove either perpendicularity or its metric reading.
  if (view.context?.method !== 'volume') {
    const [a, b, c, d] = [...goal.first, ...goal.second].map((point) => resolvePoint(snapshot, point));
    if (a && b && c && d) {
      const u = vSub(b, a),
        v = vSub(d, c),
        w = vSub(c, a),
        uu = vLenSq(u),
        vv = vLenSq(v),
        uv = vDot(u, v);
      const t = radDiv(radSub(radMul(vDot(w, u), vv), radMul(vDot(w, v), uv)), radSub(radMul(uu, vv), radSquare(uv)));
      // A common perpendicular that meets the first line at an index point is proposed below with the index points as its ends
      // (midpoints and their feet); this division role is for a foot that no index point stands for.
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
  }
  for (const [first, second] of [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ] as const) {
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
      yield row(binding, [on(p, first), on(q, second), length([p, q]), orthogonal([p, q], first), orthogonal([p, q], second)]);
    }
    for (const carrier of index.parallels(second)) {
      if (!view.spend()) return;
      const third = carrier.find((point) => !first.includes(point));
      if (!third) continue;
      const points = [first[0], first[1], third] as const;
      if (![...first, ...carrier].every((point) => index.pointsIn(points).includes(point))) continue;
      const admitted = new Map<string, string>();
      for (const point of new Set([...points, ...carrier])) {
        const id = yield* acquireIndexedDefinition(view, point, 'M');
        if (!id) break;
        admitted.set(point, id);
      }
      if (![...points, ...carrier].every((point) => admitted.has(point))) continue;
      const plane = yield* acquireSemanticPlane(view, points.map((point) => admitted.get(point)!) as unknown as Triple);
      if (!plane) continue;
      const actualCarrier = carrier.map((point) => admitted.get(point)!) as unknown as LineRef;
      const point = second[0];
      yield row({ kind: 'distance.lines-plane', first, second, plane, carrier: actualCarrier, point }, [
        { kind: 'line-in-plane', line: first, plane },
        { kind: 'line-in-plane', line: actualCarrier, plane },
        { kind: 'parallel-directions', first: second, second: actualCarrier },
        on(point, second),
        { kind: 'not-parallel-directions', first, second },
        { kind: 'distance-sq', point, plane },
      ]);
    }
  }
  if (view.context?.method !== 'volume' && volume) yield volume;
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
