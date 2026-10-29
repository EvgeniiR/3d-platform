import type { SchoolProofWitnessRank } from './schoolProofSearchTypes';

/** Resolve an unperformed semantic choice without reordering issued choices or changing performed evidence. */
export function selectImprovedWitness<T>(
  compatible: readonly T[],
  rankOf: (witness: T) => SchoolProofWitnessRank | undefined,
): T | undefined {
  let selected = compatible[0];
  if (selected === undefined) return undefined;
  let rank = rankOf(selected);
  if (!rank || !Number.isFinite(rank.cost) || rank.cost < 0) return selected;
  for (const witness of compatible.slice(1)) {
    const candidate = rankOf(witness);
    if (candidate?.objective === rank.objective && Number.isFinite(candidate.cost) && candidate.cost >= 0 && candidate.cost < rank.cost) {
      selected = witness;
      rank = candidate;
    }
  }
  return selected;
}
