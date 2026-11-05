/**
 * A point that divides a segment in the ratio 0 or 1 is the segment's end: the authored point K of AA₁ with AK : AA₁ = 0 is A.
 * Whatever the plane holds of K it holds of that end, so the plane through K is also a plane through A.
 */
import { definitionWitnesses } from '../definitions/declarations';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';
import type { Claim } from '../claim/types';
import { RAD_ONE, radEq, radIsZero } from '../../math/rad';
import { findClaim, makeRule, planeNormal, result } from './pilotIncidence';

type Division = Extract<Claim, { kind: 'division' }>;

const inPlane = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
/** The end that a division with the ratio 0 or 1 coincides with. */
export function divisionEnd(claim: Division): string | null {
  if (radIsZero(claim.t)) return claim.a;
  return radEq(claim.t, RAD_ONE) ? claim.b : null;
}
const identifies = (claim: Claim, point: string, endpoint: string): claim is Division =>
  claim.kind === 'division' && claim.point === point && divisionEnd(claim) === endpoint;

/** A demanded membership of a vertex is open to the authored point that divides a segment at that vertex: the plane through the point holds it. */
function* endpointInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'in-plane') return;
  const snapshot = view.snapshot();
  for (const [point, record] of Object.entries(snapshot.points)) {
    const definition = record.definition;
    if (definition.kind !== 'division') continue;
    const share = definitionWitnesses(point, definition).find((claim): claim is Division => claim.kind === 'division');
    // Only a point that is the demanded vertex by its own definition is a candidate; others are not charged.
    if (!share || point === goal.point || divisionEnd(share) !== goal.point) continue;
    if (!view.spend()) return;
    yield {
      kind: 'row',
      obligation: {
        binding: { kind: 'position.endpoint-identification', point, endpoint: goal.point, plane: goal.plane },
        premises: [share, inPlane(point, goal.plane)],
        conditions: [],
      },
    };
  }
}

export const positionEndpointIdentification = makeRule({
  id: 'position.endpoint-identification',
  theorem: {
    inverse: endpointInverse,
    backwardEarly: true,
    reads: ['division', 'in-plane'],
    outputKinds: ['in-plane'],
    outputs: ({ endpoint, plane }) => [inPlane(endpoint, plane)],
    dependencies: ({ point, endpoint, plane }) => ({ points: [point, endpoint], planes: [plane] }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  bound: {
    domain: ({ snapshot }, { point, endpoint, plane }) => point !== endpoint && !!planeNormal(snapshot, plane),
    *select(view, { point, endpoint, plane }) {
      const member = view.lookup(inPlane(point, plane));
      if (!member || !view.spend()) return;
      for (const share of view.matching('division', (claim) => identifies(claim, point, endpoint))) {
        if (!view.spend()) return;
        yield [share, member] as never;
      }
    },
  },
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'position.endpoint-identification') yield binding;
    }
  },
  hypotheses(snapshot, { point, endpoint, plane }, facts) {
    if (point === endpoint || !planeNormal(snapshot, plane)) return null;
    const share = findClaim(facts, 'division', (claim) => identifies(claim, point, endpoint));
    return share ? [share, inPlane(point, plane)] : null;
  },
  conclude: (_snapshot, { endpoint, plane }) => result(inPlane(endpoint, plane)),
});

export const ENDPOINT_IDENTIFICATION_RULES = [positionEndpointIdentification] as const;
