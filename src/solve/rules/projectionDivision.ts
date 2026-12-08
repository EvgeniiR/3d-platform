import { projectionDivisionInverse } from './projectionDivisionInverse';
/** Orthogonal projection preserves signed division on a noncollapsed projected carrier. */
import { RAD_ONE, radSub } from '../../math/rad';
import { compare, factKey, stableKey } from '../claim/identity';
import type { Claim } from '../claim/types';
import { boundPremises, direction, findClaim, makeRule, planeNormal, result } from './pilotIncidence';

const correspondence = (point: string, foot: string, plane: string): Claim =>
  point === foot ? { kind: 'in-plane', point, plane } : { kind: 'foot-plane', point, foot, plane };

export const projectionDivision = makeRule({
  id: 'projection.division',
  theorem: {
    inverse: projectionDivisionInverse,
    backwardEarly: true,
    forwardFacts: true,
    reads: ['division', 'foot-plane', 'in-plane'],
    outputKinds: ['division'],
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  *bindings(view) {
    // A binding joins a division with the feet of its three points on one plane. On a wake over changed facts only the
    // bindings that read a fact added since the last run are new, and only the facts of the kinds read are charged.
    const added = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
    const divisions: { claim: Extract<Claim, { kind: 'division' }>; fresh: boolean }[] = [],
      feet = new Map<string, Map<string, { foot: string; fresh: boolean }[]>>();
    for (const { claim, key } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (claim.kind !== 'division' && claim.kind !== 'foot-plane' && claim.kind !== 'in-plane') continue;
      const fresh = !added || added.has(key);
      if (fresh && !view.spend()) return;
      if (claim.kind === 'division') divisions.push({ claim, fresh });
      if (claim.kind !== 'foot-plane' && claim.kind !== 'in-plane') continue;
      // Identity feet require the membership itself; a zero perpendicular is not a foot certificate.
      if (claim.kind === 'foot-plane' && claim.point === claim.foot) continue;
      const planes = feet.get(claim.point) ?? new Map<string, { foot: string; fresh: boolean }[]>(),
        targets = planes.get(claim.plane) ?? [];
      targets.push({ foot: claim.kind === 'foot-plane' ? claim.foot : claim.point, fresh });
      planes.set(claim.plane, targets);
      feet.set(claim.point, planes);
    }
    const seen = new Set<string>();
    for (const { claim: d, fresh: divisionFresh } of divisions)
      for (const [a, b] of [
        [d.a, d.b],
        [d.b, d.a],
      ] as const)
        for (const [plane, firstFeet] of feet.get(a) ?? [])
          for (const first of firstFeet)
            for (const second of feet.get(b)?.get(plane) ?? [])
              for (const { foot, fresh: footFresh } of feet.get(d.point)?.get(plane) ?? []) {
                if (!divisionFresh && !first.fresh && !second.fresh && !footFresh) continue;
                if (!view.spend()) return;
                // A projection that fixes all three points reproduces the source division.
                if (a === first.foot && b === second.foot && d.point === foot) continue;
                const binding = {
                    kind: 'projection.division',
                    point: d.point,
                    a,
                    b,
                    foot,
                    firstFoot: first.foot,
                    secondFoot: second.foot,
                    plane,
                  } as const,
                  key = stableKey(binding);
                if (seen.has(key)) continue;
                seen.add(key);
                yield binding;
              }
  },
  bound: {
    domain: (view, b) =>
      !!direction(view.snapshot, [b.a, b.b]) &&
      !!direction(view.snapshot, [b.firstFoot, b.secondFoot]) &&
      !!planeNormal(view.snapshot, b.plane),
    *select(view, b) {
      const feet = boundPremises(view, [
        correspondence(b.a, b.firstFoot, b.plane),
        correspondence(b.b, b.secondFoot, b.plane),
        correspondence(b.point, b.foot, b.plane),
      ]);
      if (!feet) return;
      for (const division of view.matching(
        'division',
        (claim) => claim.point === b.point && ((claim.a === b.a && claim.b === b.b) || (claim.a === b.b && claim.b === b.a)),
      )) {
        if (!view.spend()) return;
        yield [...new Map([division, ...feet].map((claim) => [factKey(claim), claim])).values()];
      }
    },
  },
  hypotheses(snapshot, b, facts) {
    if (!direction(snapshot, [b.a, b.b]) || !direction(snapshot, [b.firstFoot, b.secondFoot]) || !planeNormal(snapshot, b.plane))
      return null;
    const division = findClaim(
      facts,
      'division',
      (claim) => claim.point === b.point && ((claim.a === b.a && claim.b === b.b) || (claim.a === b.b && claim.b === b.a)),
    );
    if (!division) return null;
    const premises = [
      division,
      correspondence(b.a, b.firstFoot, b.plane),
      correspondence(b.b, b.secondFoot, b.plane),
      correspondence(b.point, b.foot, b.plane),
    ];
    // An endpoint can fill the division-point role at t=0 or 1; retain its evidence once.
    return [...new Map(premises.map((claim) => [factKey(claim), claim])).values()];
  },
  conclude(_snapshot, b, premises) {
    const division = premises[0];
    if (division.kind !== 'division') return null;
    return result({
      kind: 'division',
      point: b.foot,
      a: b.firstFoot,
      b: b.secondFoot,
      t: division.a === b.a ? division.t : radSub(RAD_ONE, division.t),
    });
  },
});

export const PROJECTION_DIVISION_RULES = [projectionDivision] as const;
