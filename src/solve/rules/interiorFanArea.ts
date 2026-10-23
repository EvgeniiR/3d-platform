/** Strict diagonal membership and every consecutive sector certify an interior fan. */
import { RAD_ONE, RAD_ZERO, radAdd, radSign, radSqrt, radSquare, radSub, type Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, RuleBinding, RuleView, Triple } from '../claim/types';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.area-interior-fan' }>;
const triangleKey = (triangle: Triple) => factKey({ kind: 'noncollinear', triangle });
const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });

export function interiorFanTriangles(cycle: Cycle, centre: string): readonly Triple[] {
  return cycle.map((point, at) => [centre, point, cycle[(at + 1) % cycle.length]]);
}

function* requested(view: RuleView): Iterable<Binding> {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind !== 'section.area-interior-fan') continue;
    for (let role = 0; role < binding.cycle.length + 2; role++) for (const _fact of view.facts) if (!view.spend()) return;
    yield binding;
  }
}
function fan(binding: Binding, facts: readonly Claim[]) {
  const { cycle, centre, diagonal } = binding;
  if (cycle.length < 4 || cycle.length > 40 || new Set(cycle).size !== cycle.length || cycle.includes(centre)) return null;
  const first = cycle.indexOf(diagonal[0]),
    second = cycle.indexOf(diagonal[1]);
  if (first < 0 || second < 0 || first === second || (first + 1) % cycle.length === second || (second + 1) % cycle.length === first)
    return null;
  const convex = findClaim(facts, 'convex-polygon', (claim) => cycleKey(claim.cycle) === cycleKey(cycle));
  const division = findClaim(facts, 'division', (claim) => claim.point === centre && sameLine([claim.a, claim.b], diagonal));
  if (!convex || !division || radSign(division.t) <= 0 || radSign(radSub(RAD_ONE, division.t)) <= 0) return null;
  const areas: Claim[] = [];
  let sum: Rad = RAD_ZERO;
  for (const triangle of interiorFanTriangles(cycle, centre)) {
    const area = findClaim(
      facts,
      'triangle-area-sq',
      (claim) => triangleKey(claim.triangle) === triangleKey(triangle) && radSign(claim.value) > 0,
    );
    if (!area) return null;
    const root = radSqrt(area.value);
    if (!root) return null;
    areas.push(area);
    sum = radAdd(sum, root);
  }
  return { premises: [convex, division, ...areas], output: { kind: 'polygon-area-sq' as const, cycle, value: radSquare(sum) } };
}

export const sectionAreaInteriorFan = makeRule({
  id: 'section.area-interior-fan',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  bindings: requested,
  hypotheses: (_snapshot, binding, facts) => fan(binding, facts)?.premises ?? null,
  conclude(_snapshot, binding, premises) {
    const checked = fan(binding, premises);
    return checked ? result(checked.output) : null;
  },
});
