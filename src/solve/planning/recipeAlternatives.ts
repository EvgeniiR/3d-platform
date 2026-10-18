/** Deduplicate a finite mathematical candidate set before allocating its shared search budget. */
import { compare, immutable, stableKey } from '../claim/identity';

export function recipeAlternatives<T extends { readonly id: string }>(candidates: readonly (T | null | undefined)[]): readonly T[] {
  const distinct = new Map<string, T>();
  for (const candidate of candidates) {
    if (!candidate) continue;
    const { id, ...meaning } = candidate;
    const key = stableKey(meaning),
      existing = distinct.get(key);
    if (!existing || compare(id, existing.id) < 0) distinct.set(key, candidate);
  }
  const groups = new Map<string, Map<string, T>>();
  for (const candidate of distinct.values()) {
    if (!candidate) continue;
    const { id, ...meaning } = candidate;
    const alternatives = groups.get(id) ?? new Map<string, T>();
    alternatives.set(stableKey(meaning), candidate);
    groups.set(id, alternatives);
  }
  return immutable(
    [...groups]
      .sort(([a], [b]) => compare(a, b))
      .flatMap(([id, alternatives]) =>
        [...alternatives]
          .sort(([a], [b]) => compare(a, b))
          .map(([, candidate], at) => (at === 0 ? candidate : { ...candidate, id: `${id}:alternative:${at + 1}` })),
      ),
  );
}

/** A structural family remains the same when its finite role witnesses differ. */
export function recipeFamily(id: string): string {
  return id.replace(/:alternative:\d+$/u, '');
}
