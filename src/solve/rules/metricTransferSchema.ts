/** Open ordered operands of the original segment-equality transfer theorem. */
import { canonicalLine, stableKey } from '../claim/identity';
import type { BackwardObligation, Claim, LineRef } from '../claim/types';
type Equality = Extract<Claim, { kind: 'equal-directed-segments' | 'equal-length' }>;
const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
export function equalSegmentObligation(first: LineRef, second: LineRef, relation: Equality): BackwardObligation | null {
  if (!((same(relation.first, first) && same(relation.second, second)) || (same(relation.first, second) && same(relation.second, first))))
    return null;
  return {
    binding: { kind: 'metric.equal-segment', first: canonicalLine(first), second: canonicalLine(second) },
    premises: [relation, { kind: 'length-sq', segment: canonicalLine(first) }],
    conditions: [],
  };
}
