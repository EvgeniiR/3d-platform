/** Shared resource accounting for finite source-goal construction proposals; limits never assert geometry. */
interface ConstructionGeneration {
  readonly attempted: number;
  readonly emitted: number;
  readonly unsupported: number;
  readonly unsearched: number;
  readonly limits: { readonly candidates: number; readonly auxiliaries: number };
}
export function boundConstructedPlans<T extends { readonly auxiliaries: Readonly<Record<string, unknown>> }>(
  candidates: readonly (T | null)[],
  limits = { candidates: 8, auxiliaries: 3 },
) {
  if (
    !Number.isSafeInteger(limits.candidates) ||
    limits.candidates < 0 ||
    !Number.isSafeInteger(limits.auxiliaries) ||
    limits.auxiliaries < 0
  )
    throw new Error('Invalid finite source-goal generation limits');
  const supported = candidates.filter((p): p is T => p !== null);
  const fitting = supported.filter((p) => Object.keys(p.auxiliaries).length <= limits.auxiliaries);
  const plans = fitting.slice(0, limits.candidates);
  return {
    plans,
    generation: {
      attempted: candidates.length,
      emitted: plans.length,
      unsupported: candidates.length - supported.length,
      unsearched: supported.length - plans.length,
      limits,
    } satisfies ConstructionGeneration,
  };
}
export function constructionStages(
  id: string,
  g: ConstructionGeneration,
): readonly import('../planning/generationAccounting').GenerationStage[] {
  return [{ id, examined: g.attempted, generated: g.emitted, capHit: g.unsearched > 0, limits: g.limits }];
}
