import { incrementalPositions } from './positionInverse';
/** Concurrency reads retained strict divisions; realization supplies rejection checks only. */
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { direction, makeRule, result, sameLine } from './pilotIncidence';

type ConcurrentBinding = Extract<RuleBinding, { kind: 'position.concurrent' }>;

function premises(snapshot: ProofSnapshot, binding: ConcurrentBinding, facts: readonly Claim[]): Claim[] | null {
  if (binding.segments.length !== 3 || !binding.segments.every((segment) => direction(snapshot, segment))) return null;
  const retained: Claim[] = [];
  for (const segment of binding.segments) {
    let division: Claim | undefined;
    for (const claim of facts) {
      if (claim.kind !== 'division' || claim.point !== binding.point || !sameLine([claim.a, claim.b], segment)) continue;
      // Only the strict-interior test changes orientation; the actual producer is retained.
      const share = claim.a === segment[0] ? claim.t : radSub(RAD_ONE, claim.t);
      if (radSign(share) > 0 && radSign(radSub(RAD_ONE, share)) > 0) {
        division = claim;
        break;
      }
    }
    if (!division) return null;
    retained.push(division);
  }
  const nonparallel = factKey({ kind: 'not-parallel-directions', first: binding.segments[0], second: binding.segments[1] });
  for (const claim of facts) {
    if (claim.kind === 'not-parallel-directions' && factKey(claim) === nonparallel) return [...retained, claim];
  }
  return null;
}

export const positionConcurrent = makeRule({
  id: 'position.concurrent',
  theorem: { inverse: incrementalPositions },
  family: 'definition',
  chapter: 'parallelism',
  cost: 0,
  // The audited shared proposer accepts only explicit requested bindings and charges its work.
  *bindings() {},
  hypotheses: premises,
  conclude: (_snapshot, binding) => result({ kind: 'segments-concurrent', segments: binding.segments, point: binding.point }),
});

export const CONCURRENCY_RULES: readonly RuleSpec[] = [positionConcurrent];
