/** A demanded projected division reuses its source's checked division and requests the original endpoint correspondences. */
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import { planeId, stableKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';

export function* projectionDivisionInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'division') return;
  const snapshot = view.snapshot(),
    definition = snapshot.points[goal.point]?.definition;
  const feet = view.factsOfKinds?.('foot-plane') ?? view.facts?.() ?? [];
  const sources = new Map<string, Set<string>>();
  for (const claim of feet) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (claim.kind !== 'foot-plane' || claim.foot !== goal.point) continue;
    const planes = sources.get(claim.point) ?? new Set<string>();
    planes.add(claim.plane);
    sources.set(claim.point, planes);
  }
  if (definition?.kind === 'foot-plane') {
    const planes = sources.get(definition.point) ?? new Set<string>();
    planes.add(planeId(definition.plane));
    sources.set(definition.point, planes);
  }
  if (!sources.size) return;
  const divisions = view.factsOfKinds?.('division') ?? view.facts?.() ?? [];
  const seen = new Set<string>();
  const correspondence = (point: string, foot: string, plane: string): Extract<Claim, { kind: 'in-plane' | 'foot-plane' }> =>
    point === foot ? { kind: 'in-plane', point, plane } : { kind: 'foot-plane', point, foot, plane };
  for (const division of divisions) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (division.kind !== 'division' || !sources.has(division.point)) continue;
    const source = division.point,
      planes = sources.get(source)!;
    for (const reversed of [false, true]) {
      const a = reversed ? division.b : division.a,
        b = reversed ? division.a : division.b;
      const t = reversed ? radSub(RAD_ONE, division.t) : division.t;
      if (!radEq(t, goal.t)) continue;
      for (const plane of planes) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        if (!snapshot.planes[plane]) continue;
        const roles = [correspondence(a, goal.a, plane), correspondence(b, goal.b, plane), correspondence(source, goal.point, plane)];
        // Exact positions select a correspondence only; the original foot and membership rules still prove all three.
        if (!roles.every((claim) => holds(snapshot, claim))) continue;
        const binding = {
          kind: 'projection.division' as const,
          point: source,
          a,
          b,
          foot: goal.point,
          firstFoot: goal.a,
          secondFoot: goal.b,
          plane,
        };
        const key = stableKey(binding);
        if (seen.has(key)) continue;
        seen.add(key);
        const premises = [...new Map([division, ...roles].map((claim) => [stableKey(claim), claim])).values()];
        yield { kind: 'row', obligation: { binding, premises, conditions: [] } };
      }
    }
  }
}

/** A requested projected subsegment opens the signed-share theorem from its checked source and foot. */
export function* projectedDivisionLengthRoles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'length-sq') return;
  const snapshot = view.snapshot();
  const feet = view.factsOfKinds?.('foot-plane') ?? view.facts?.() ?? [];
  const anchors = feet.filter(
    (claim): claim is Extract<Claim, { kind: 'foot-plane' }> =>
      claim.kind === 'foot-plane' && view.goal.kind === 'length-sq' && view.goal.segment.includes(claim.foot),
  );
  if (!anchors.length) return;
  const divisions = view.factsOfKinds?.('division') ?? view.facts?.() ?? [];
  const native = Object.entries(snapshot.points)
    .filter(([, record]) => record.origin === 'given')
    .map(([point]) => point);
  const correspondence = (point: string, foot: string, plane: string): Claim =>
    point === foot ? { kind: 'in-plane', point, plane } : { kind: 'foot-plane', point, foot, plane };
  const seen = new Set<string>();
  for (const anchor of anchors) {
    const endpoint = view.goal.segment.find((point) => point !== anchor.foot);
    if (!endpoint || !native.includes(endpoint)) continue;
    for (const division of divisions) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      if (division.kind !== 'division' || division.point !== anchor.point) continue;
      for (const endpointFirst of [true, false])
        for (const other of native) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          const firstFoot = endpointFirst ? endpoint : other,
            secondFoot = endpointFirst ? other : endpoint;
          if (firstFoot === secondFoot) continue;
          const first = correspondence(division.a, firstFoot, anchor.plane),
            second = correspondence(division.b, secondFoot, anchor.plane);
          // Coordinates select existing endpoint roles only; all three original correspondences remain proof obligations.
          if (!holds(snapshot, first) || !holds(snapshot, second)) continue;
          const binding = {
            kind: 'projection.division' as const,
            point: division.point,
            a: division.a,
            b: division.b,
            foot: anchor.foot,
            firstFoot,
            secondFoot,
            plane: anchor.plane,
          };
          const key = stableKey(binding);
          if (seen.has(key)) continue;
          seen.add(key);
          // Table the requested numeric reduction before its supporting relation can wake other readers.
          yield {
            kind: 'row',
            obligation: {
              binding: { kind: 'metric.division-length', point: anchor.foot, a: firstFoot, b: secondFoot },
              premises: [
                { kind: 'division', point: anchor.foot, a: firstFoot, b: secondFoot, t: division.t },
                { kind: 'length-sq', segment: [firstFoot, secondFoot] },
              ],
              conditions: [],
            },
          };
        }
    }
  }
}
