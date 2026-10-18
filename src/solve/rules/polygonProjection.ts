/** A noncollapsed orthogonal projection is an injective affine map on the source plane. */
import { RAD_ONE, radCmp, radSign } from '../../math/rad';
import { factKey } from '../claim/identity';
import { validFanCycle } from '../claim/polygonFans';
import type { Claim, Cycle, RuleBinding, RuleRegistry } from '../claim/types';
import { boundPremises, findClaim, makeRule, result } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'polygon.projection-convex' }>;
const convex = (cycle: Cycle): Claim => ({ kind: 'convex-polygon', cycle });
function support({ cycle, projected, first, second }: Binding): readonly Claim[] {
  const memberships: Claim[] = [],
    feet: Claim[] = [];
  for (let i = 0; i < cycle.length; i++) {
    memberships.push({ kind: 'in-plane', point: cycle[i], plane: first }, { kind: 'in-plane', point: projected[i], plane: second });
    if (cycle[i] !== projected[i]) feet.push({ kind: 'foot-plane', point: cycle[i], plane: second, foot: projected[i] });
  }
  return [convex(cycle), ...memberships, ...feet];
}
function positiveAngle(claim: Claim, first: string, second: string): claim is Extract<Claim, { kind: 'angle' }> {
  return (
    claim.kind === 'angle' &&
    claim.target.kind === 'planes' &&
    ((claim.target.first === first && claim.target.second === second) ||
      (claim.target.first === second && claim.target.second === first)) &&
    claim.value.cosSign === 1 &&
    radSign(claim.value.cosSquared) > 0 &&
    radCmp(claim.value.cosSquared, RAD_ONE) <= 0
  );
}
function domain({ cycle, projected }: Binding) {
  return validFanCycle(cycle) && validFanCycle(projected) && cycle.length === projected.length;
}

export const polygonProjectionConvex = makeRule({
  id: 'polygon.projection-convex',
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'inline',
  *bindings(view) {
    const facts: Claim[] = [],
      memberships = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      facts.push(claim);
      if (claim.kind === 'in-plane') memberships.add(factKey(claim));
    }
    const on = (point: string, plane: string) => memberships.has(factKey({ kind: 'in-plane', point, plane }));
    for (const angle of facts) {
      if (!view.spend()) return;
      if (angle.kind !== 'angle' || angle.target.kind !== 'planes') continue;
      for (const [first, second] of [
        [angle.target.first, angle.target.second],
        [angle.target.second, angle.target.first],
      ]) {
        if (!positiveAngle(angle, first, second)) continue;
        for (const parent of facts) {
          if (!view.spend()) return;
          if (parent.kind !== 'convex-polygon' || !validFanCycle(parent.cycle)) continue;
          const cycle = parent.cycle;
          if (view.requestedPolygons && !view.requestedPolygons.some((cycle) => factKey(convex(cycle)) === factKey(parent))) continue;
          const choices: string[][] = [];
          for (const point of cycle) {
            if (!view.spend()) return;
            const images: string[] = [];
            if (on(point, first)) {
              if (on(point, second)) images.push(point);
              for (const claim of facts) {
                if (!view.spend()) return;
                if (claim.kind === 'foot-plane' && claim.point === point && claim.plane === second && on(claim.foot, second))
                  images.push(claim.foot);
              }
            }
            choices.push([...new Set(images)]);
          }
          let exhausted = false;
          function* visit(at: number, projected: Cycle): Iterable<Binding> {
            if (exhausted) return;
            if (!view.spend()) {
              exhausted = true;
              return;
            }
            if (at === cycle.length) {
              const binding: Binding = { kind: 'polygon.projection-convex', cycle, projected, first, second };
              if (domain(binding)) yield binding;
              return;
            }
            for (const image of choices[at]) {
              if (projected.includes(image)) continue;
              yield* visit(at + 1, [...projected, image]);
            }
          }
          yield* visit(0, []);
          if (exhausted) return;
        }
      }
    }
  },
  bound: {
    domain: (_view, binding) => domain(binding),
    *select(view, binding) {
      const premises = boundPremises(view, support(binding));
      if (!premises) return;
      for (const angle of view.matching('angle', (claim) => positiveAngle(claim, binding.first, binding.second)))
        yield [...premises, angle];
    },
  },
  hypotheses(_snapshot, binding, facts) {
    if (!domain(binding)) return null;
    const angle = findClaim(facts, 'angle', (claim) => positiveAngle(claim, binding.first, binding.second));
    return angle ? [...support(binding), angle] : null;
  },
  conclude(_snapshot, { projected }) {
    return result(convex(projected));
  },
});

export const POLYGON_PROJECTION_RULES: RuleRegistry = [polygonProjectionConvex];
