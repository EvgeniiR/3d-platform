/** A common homothety transfers one proved triangle area through all three correspondences. */
import { radMul, radSign, radSquare } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, RuleBinding, RuleView, Triple } from '../claim/types';
import { homothetyRatios } from './homothetyRatios';
import { findClaim, makeRule, result } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'area.triangle-homothety' }>;
const validTriangle = (triangle: Triple) => triangle.length === 3 && new Set(triangle).size === 3;
const triangleKey = (triangle: Triple) => factKey({ kind: 'noncollinear', triangle });

function* requested(view: RuleView): Iterable<Binding> {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind !== 'area.triangle-homothety') continue;
    // One area and three division lookups; no unrequested tuple enumeration.
    for (let role = 0; role < 4; role++) for (const _fact of view.facts) if (!view.spend()) return;
    yield binding;
  }
}
function homothety(snapshot: Parameters<typeof homothetyRatios>[0], binding: Binding, facts: readonly Claim[]) {
  const { apex, first, second } = binding;
  if (!validTriangle(first) || !validTriangle(second) || first.includes(apex) || second.includes(apex)) return null;
  const area = findClaim(
    facts,
    'triangle-area-sq',
    (claim) => triangleKey(claim.triangle) === triangleKey(second) && radSign(claim.value) > 0,
  );
  const ratios = homothetyRatios(snapshot, apex, first, second, facts);
  if (!area || !ratios) return null;
  const output: Claim = {
    kind: 'triangle-area-sq',
    triangle: first,
    value: radMul(radSquare(radSquare(ratios.scale)), area.value),
  };
  const premises: readonly Claim[] = [area, ...ratios.divisions];
  return premises.some((claim) => factKey(claim) === factKey(output)) ? null : { premises, output };
}

export const areaTriangleHomothety = makeRule({
  id: 'area.triangle-homothety',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  bindings: requested,
  hypotheses: (snapshot, binding, facts) => homothety(snapshot, binding, facts)?.premises ?? null,
  conclude(snapshot, binding, premises) {
    const checked = homothety(snapshot, binding, premises);
    return checked ? result(checked.output) : null;
  },
});
