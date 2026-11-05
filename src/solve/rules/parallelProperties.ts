import { incrementalPositions } from './positionInverse';
/** Direction evidence remains a consumed theorem hypothesis, including signed scale relations. */
import { radIsZero } from '../../math/rad';
import { canonicalLine, compare, factKey, stableKey } from '../claim/identity';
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
  theorem: { inverse: incrementalPositions },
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
  theorem: {
    forwardFacts: true,
    inverse: incrementalPositions,
    outputKinds: ['parallel-directions'],
    reads: ['parallel-directions', 'directed-scale', 'equal-directed-segments'],
    outputs: (binding) => {
      return [{ kind: 'parallel-directions', first: binding.first, second: binding.second }];
    },
    dependencies: (binding) => ({ points: [...binding.first, ...binding.via, ...binding.second], planes: [] }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const seen = new Set<string>();
    for (const binding of view.requestedParallelBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind !== 'parallel.transitive') continue;
      seen.add(stableKey(binding));
      yield binding;
    }
    // Join actual direction relations through their common carrier; arbitrary line tuples
    // and coordinate-selected directions never become theorem hypotheses.
    // Semi-naive join: a pair of ends whose two relations were both present when this proposer last ran has already
    // been proposed in this authenticated domain, so only pairs touching a newly checked relation are enumerated.
    const changed = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
    type End = { line: LineRef; changed: boolean };
    const adjacency = new Map<string, { via: LineRef; ends: Map<string, End> }>();
    // The adjacency covers every relation, but only a relation that is new can start a pair, so only those are charged.
    for (const { claim, key: fact } of view.facts) {
      if (!isParallelEvidence(claim)) continue;
      const charged = !changed || changed.has(fact);
      if (charged && !view.spend()) return;
      for (const [via, end] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const) {
        if (charged && !view.spend()) return;
        const canonical = canonicalLine(via),
          key = stableKey(canonical);
        const group = adjacency.get(key) ?? { via: canonical, ends: new Map<string, End>() };
        const other = canonicalLine(end),
          otherKey = stableKey(other);
        group.ends.set(otherKey, { line: other, changed: !!group.ends.get(otherKey)?.changed || !!changed?.has(fact) });
        adjacency.set(key, group);
      }
    }
    for (const [, group] of [...adjacency].sort(([a], [b]) => compare(a, b))) {
      const ends = [...group.ends].sort(([a], [b]) => compare(a, b)).map(([, end]) => end);
      for (let a = 0; a < ends.length; a++)
        for (let b = a + 1; b < ends.length; b++) {
          if (changed && !ends[a].changed && !ends[b].changed) continue;
          if (!view.spend()) return;
          const binding = { kind: 'parallel.transitive' as const, first: ends[a].line, via: group.via, second: ends[b].line };
          const key = stableKey(binding);
          if (seen.has(key)) continue;
          seen.add(key);
          yield binding;
        }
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
