/** Direction evidence remains a consumed theorem hypothesis, including signed scale relations. */
import { radIsZero } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, LineRef } from '../claim/types';
import { direction, makeRule, result, sameLine } from './pilotIncidence';

export type ParallelEvidence = Extract<Claim, { kind: 'parallel-directions' | 'directed-scale' | 'equal-directed-segments' }>;
export const isParallelEvidence = (claim: Claim): claim is ParallelEvidence =>
  claim.kind === 'parallel-directions' ||
  claim.kind === 'equal-directed-segments' ||
  (claim.kind === 'directed-scale' && !radIsZero(claim.scale));

/** Preserve the original parallel schema when present; otherwise retain the actual directed producer. */
export function parallelEvidence(facts: readonly Claim[], first: LineRef, second: LineRef): ParallelEvidence | undefined {
  const matches = (claim: Claim): claim is ParallelEvidence =>
    isParallelEvidence(claim) &&
    ((sameLine(claim.first, first) && sameLine(claim.second, second)) || (sameLine(claim.first, second) && sameLine(claim.second, first)));
  return facts.find((claim): claim is ParallelEvidence => claim.kind === 'parallel-directions' && matches(claim)) ?? facts.find(matches);
}

export const regularParallelChords = makeRule({
  id: 'regular.parallel-chords',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const binding of view.requestedParallelBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'regular.parallel-chords') yield binding;
    }
  },
  hypotheses(snapshot, { cycle, first, second }, facts) {
    const n = cycle.length;
    if (
      ![3, 4, 6, 8, 12].includes(n) ||
      new Set(cycle).size !== n ||
      !direction(snapshot, first) ||
      !direction(snapshot, second) ||
      sameLine(first, second)
    )
      return null;
    const indices = [...first, ...second].map((point) => cycle.indexOf(point));
    if (indices.some((index) => index < 0) || (indices[0] + indices[1]) % n !== (indices[2] + indices[3]) % n) return null;
    const key = factKey({ kind: 'regular-polygon', cycle });
    const regular = facts.find(
      (claim) =>
        (claim.kind === 'regular-polygon' || claim.kind === 'square') && factKey({ kind: 'regular-polygon', cycle: claim.cycle }) === key,
    );
    return regular ? [regular] : null;
  },
  conclude: (_snapshot, { first, second }) => result({ kind: 'parallel-directions', first, second }),
});

export const parallelTransitive = makeRule({
  id: 'parallel.transitive',
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const binding of view.requestedParallelBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'parallel.transitive') yield binding;
    }
  },
  hypotheses(snapshot, { first, via, second }, facts) {
    if (
      ![first, via, second].every((line) => direction(snapshot, line)) ||
      sameLine(first, via) ||
      sameLine(via, second) ||
      sameLine(first, second)
    )
      return null;
    const left = parallelEvidence(facts, first, via),
      right = parallelEvidence(facts, via, second);
    return left && right && factKey(left) !== factKey(right) ? [left, right] : null;
  },
  conclude: (_snapshot, { first, second }) => result({ kind: 'parallel-directions', first, second }),
});

export const PARALLEL_PROPERTY_RULES = [regularParallelChords, parallelTransitive] as const;
