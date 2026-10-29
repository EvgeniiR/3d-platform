/** Audited theorem-role symmetries for method identity only; checked applications retain their original ordered roles. */
import { compare } from '../claim/identity';
import type { LineRef, RuleBinding } from '../claim/types';

export function theoremChoiceSymmetry(binding: RuleBinding): {
  readonly binding: RuleBinding;
  readonly exchangedLegs?: readonly [LineRef, LineRef];
} {
  // Pythagoras adds the two leg squares. Exchanging a/b exchanges exactly those two length hypotheses;
  // it does not authorize permutations of other premises, or the asymmetric theorem solved for one leg.
  if (binding.kind === 'metric.pythagoras' && compare(binding.a, binding.b) > 0)
    return {
      binding: { ...binding, a: binding.b, b: binding.a },
      exchangedLegs: [
        [binding.at, binding.a],
        [binding.at, binding.b],
      ],
    };
  return { binding };
}
