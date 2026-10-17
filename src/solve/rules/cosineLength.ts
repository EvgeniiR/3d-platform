/** The cosine theorem uses proved squared lengths and an actual signed ray angle. */
import { RAD_ONE, radAdd, radFromInt, radMul, radSign, radSqrt, radSub } from '../../math/rad';
import { stableKey } from '../claim/identity';
import type { Claim, RuleBinding, RuleRegistry, RuleSpec, RuleView } from '../claim/types';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'length.cosine' }>;
const distinct = ({ at, first, second }: Binding) => new Set([at, first, second]).size === 3;
function angleMatches(claim: Extract<Claim, { kind: 'angle' }>, binding: Binding): boolean {
  const t = claim.target,
    { at, first, second } = binding,
    { cosSquared: q, cosSign: s } = claim.value;
  return (
    t.kind === 'rays' &&
    t.at === at &&
    ((t.first === first && t.second === second) || (t.first === second && t.second === first)) &&
    radSign(q) >= 0 &&
    radSign(radSub(RAD_ONE, q)) > 0 &&
    (s === -1 || s === 0 || s === 1) &&
    (s === 0) === (radSign(q) === 0)
  );
}
function* bindings(view: RuleView): Iterable<Binding> {
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind === 'angle' && claim.target.kind === 'rays') {
      const { at, first, second } = claim.target;
      yield { kind: 'length.cosine', at, first, second };
    }
  }
}
const schema = makeRule({
  id: 'length.cosine',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  bindings,
  bound: {
    domain: (_view, binding) => distinct(binding),
    *select(view, binding) {
      for (const first of view.matching('length-sq', (c) => sameLine(c.segment, [binding.at, binding.first]) && radSign(c.value) > 0))
        for (const second of view.matching('length-sq', (c) => sameLine(c.segment, [binding.at, binding.second]) && radSign(c.value) > 0))
          for (const angle of view.matching('angle', (c) => angleMatches(c, binding))) {
            if (!view.spend()) return;
            yield [first, second, angle];
          }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    if (!distinct(binding)) return null;
    const first = findClaim(facts, 'length-sq', (c) => sameLine(c.segment, [binding.at, binding.first]) && radSign(c.value) > 0);
    const second = findClaim(facts, 'length-sq', (c) => sameLine(c.segment, [binding.at, binding.second]) && radSign(c.value) > 0);
    const angle = findClaim(facts, 'angle', (c) => angleMatches(c, binding));
    return first && second && angle ? [first, second, angle] : null;
  },
  conclude(_snapshot, binding, premises) {
    const [first, second, angle] = premises;
    if (first.kind !== 'length-sq' || second.kind !== 'length-sq' || angle.kind !== 'angle') return null;
    const sum = radAdd(first.value, second.value);
    const { cosSquared, cosSign } = angle.value;
    const root = cosSign === 0 ? null : radSqrt(radMul(radMul(first.value, second.value), cosSquared));
    if (cosSign !== 0 && !root) return null;
    const value = root ? radSub(sum, radMul(radFromInt(2 * cosSign), root)) : sum;
    return radSign(value) > 0 ? result({ kind: 'length-sq', segment: line(binding.first, binding.second), value }) : null;
  },
});
export const lengthCosine: RuleSpec = Object.freeze({
  ...schema,
  *propose(view: RuleView) {
    const seen = new Set<string>();
    for (const binding of bindings(view)) {
      if (!view.spend()) return;
      const key = stableKey(binding);
      if (seen.has(key)) continue;
      seen.add(key);
      yield* schema.boundDiscovery!.propose(view, binding);
    }
  },
});
export const COSINE_LENGTH_RULES: RuleRegistry = Object.freeze([lengthCosine]);
