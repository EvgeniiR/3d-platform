/** Exact source-grounded search inventory; no entry is a theorem premise or a proved ratio. */
import { RAD_ONE, radEq, radIsZero } from '../../math/rad';
import { crossSection } from '../../geometry/section';
import { vEq, type V3 } from '../../math/vec3';
import { canonicalLine, compare, factKey, immutable, stableKey } from '../claim/identity';
import { figureFaces, figureVertices } from '../claim/sectionTruth';
import { resolvePlane, resolvePoint } from '../claim/truth';
import type { Cycle, LineRef, Placement, ProofSnapshot } from '../claim/types';
import { definitionOutputs } from '../definitions/declarations';

interface SectionBoundarySlot {
  readonly key: string;
  /** Candidate realization only; school incidence and shares require independent theorem evidence. */
  readonly position: V3;
  readonly vertex?: string;
  readonly edge?: LineRef;
  readonly given: readonly string[];
}
export interface SectionBoundaryInventory {
  readonly family: 'source-boundary';
  readonly slots: readonly SectionBoundarySlot[];
  readonly goalEdges: readonly LineRef[];
  readonly goalCorners: number;
  readonly auxiliaries: number;
}
const edgeKey = (edge: LineRef) => stableKey(canonicalLine(edge));
const cache = new WeakMap<ProofSnapshot, SectionBoundaryInventory | null>();

/** A relative definition may be chained, but coordinate coincidence never supplies its carrier. */
function authoredOnEdge(snapshot: ProofSnapshot, point: string, edge: LineRef, visiting = new Set<string>()): boolean {
  if (edge.includes(point)) return true;
  if (visiting.has(point)) return false;
  const record = snapshot.points[point];
  if (record?.origin !== 'given') return false;
  const d = record.definition;
  if (definitionOutputs(point, d).some((claim) => claim.kind === 'on-line' && edgeKey(claim.line) === edgeKey(edge))) return true;
  if (d.kind !== 'division' && d.kind !== 'midpoint') return false;
  const next = new Set([...visiting, point]);
  return authoredOnEdge(snapshot, d.a, edge, next) && authoredOnEdge(snapshot, d.b, edge, next);
}

/** Definition ancestry proposes an endpoint role; the selected proof still replays its division and incidence. */
function authoredAtVertex(snapshot: ProofSnapshot, point: string, vertex: string, visiting = new Set<string>()): boolean {
  if (point === vertex) return true;
  if (visiting.has(point)) return false;
  const record = snapshot.points[point];
  if (record?.origin !== 'given') return false;
  const d = record.definition;
  if (d.kind !== 'division' && d.kind !== 'midpoint') return false;
  const next = new Set([...visiting, point]);
  if (d.kind === 'division' && radIsZero(d.t)) return authoredAtVertex(snapshot, d.a, vertex, next);
  if (d.kind === 'division' && radEq(d.t, RAD_ONE)) return authoredAtVertex(snapshot, d.b, vertex, next);
  return authoredAtVertex(snapshot, d.a, vertex, next) && authoredAtVertex(snapshot, d.b, vertex, next);
}

/**
 * The original exact figure and plane determine candidate edge slots once. This does not certify
 * construction, incidence, ratios or area: those remain replay obligations of the chosen proof.
 */
export function sectionBoundaryInventory(snapshot: ProofSnapshot): SectionBoundaryInventory | null {
  if (cache.has(snapshot)) return cache.get(snapshot)!;
  const compute = (): SectionBoundaryInventory | null => {
    const figure = snapshot.figure,
      request = snapshot.section;
    if (!figure || !request) return null;
    const plane = resolvePlane(snapshot, request.plane);
    if (!plane) return null;
    const vertices = figureVertices(figure);
    const position = (point: string) => resolvePoint(snapshot, point);
    if (vertices.some((point) => !position(point))) return null;
    const cut = crossSection(
      figureFaces(figure).map((face) => face.map((point) => position(point)!)),
      plane,
    );
    if (!cut.ok || cut.section.kind !== 'polygon' || cut.section.polygon.length > 40) return null;
    const nativeAt = (at: V3) => vertices.find((point) => vEq(position(point)!, at));
    const slots: SectionBoundarySlot[] = [];
    for (let at = 0; at < cut.section.polygon.length; at++) {
      const support = cut.section.supports[at],
        p = cut.section.polygon[at];
      if (support.kind === 'vertex') {
        const vertex = nativeAt(support.at);
        if (!vertex) return null;
        const given = Object.keys(snapshot.points)
          .filter((point) => authoredAtVertex(snapshot, point, vertex))
          .sort(compare);
        slots.push({ key: stableKey(['vertex', vertex]), vertex, position: p, given });
      } else {
        const a = nativeAt(support.from),
          b = nativeAt(support.to);
        if (!a || !b || a === b) return null;
        const edge = canonicalLine([a, b]);
        const given = Object.keys(snapshot.points)
          .filter((point) => authoredOnEdge(snapshot, point, edge) && !!position(point) && vEq(position(point)!, p))
          .sort(compare);
        slots.push({ key: stableKey(['edge', edge]), edge, position: p, given });
      }
    }
    if (new Set(slots.map((slot) => slot.key)).size !== slots.length) return null;
    // Canonicalize both starting slot and orientation, independently of face enumeration.
    const orders = [slots, [...slots].reverse()].flatMap((order) => order.map((_, at) => [...order.slice(at), ...order.slice(0, at)]));
    const ordered = orders.sort((a, b) => compare(stableKey(a.map((slot) => slot.key)), stableKey(b.map((slot) => slot.key))))[0];
    const goalEdges = ordered.flatMap((slot) => (slot.edge && !slot.given.length ? [slot.edge] : []));
    return immutable({ family: 'source-boundary', slots: ordered, goalEdges, goalCorners: goalEdges.length, auxiliaries: 3 });
  };
  let found: SectionBoundaryInventory | null;
  try {
    found = compute();
  } catch {
    found = null;
  }
  if (Object.isFrozen(snapshot)) cache.set(snapshot, found);
  return found;
}

/** One complete source inventory validates every planner's boundary and final goal identity. */
export function boundaryInventoryCycle(inventory: SectionBoundaryInventory, goals: readonly Placement[], proposed?: Cycle): Cycle | null {
  if (goals.length > inventory.slots.length || new Set(goals.map((goal) => goal.point)).size !== goals.length) return null;
  const expected: string[] = [];
  for (const slot of inventory.slots) {
    const given = proposed ? slot.given.filter((point) => proposed.includes(point)) : slot.given.slice(0, 1);
    const constructed = goals.filter(
      (goal) => slot.edge && edgeKey(goal.edge) === edgeKey(slot.edge) && (!proposed || proposed.includes(goal.point)),
    );
    const matches = [...new Set([...given, ...constructed.map((goal) => goal.point)])];
    if (matches.length !== 1) return null;
    expected.push(matches[0]);
  }
  if (new Set(expected).size !== expected.length) return null;
  if (proposed && factKey({ kind: 'convex-polygon', cycle: proposed }) !== factKey({ kind: 'convex-polygon', cycle: expected }))
    return null;
  return expected;
}
