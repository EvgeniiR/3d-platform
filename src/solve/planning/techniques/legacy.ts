/**
 * Plans that exist before the technique registry: their tier, and the engineering seam that removes named recipes.
 * A leaf module (no solver imports) so the plan deduplication can use it.
 */

export type PlanTier = 'primary' | 'fallback';

/** `goal.*` plans are the general fallbacks; recipes and `technique.*` plans are primary. The suffix of an alternative is ignored. */
export function planTier(id: string): PlanTier {
  return id.startsWith('goal.') || id.startsWith('technique.goal.') ? 'fallback' : 'primary';
}

let disabled: ReadonlySet<string> | undefined;

/**
 * Engineering seam for offline comparison (the grid's `--disable-recipes`, retirement slices): inside `run`, plans with these
 * ids (or `prefix*`) are dropped where plans are deduplicated, as are their `:alternative:n` variants. Never a production input. Plans
 * are matched by id, so it reaches recipes only; a solve memoized outside the scope is not re-solved, call the family's
 * prepare directly in tests.
 */
export function withDisabledRecipes<T>(ids: readonly string[], run: () => T): T {
  const outer = disabled;
  disabled = new Set([...(outer ?? []), ...ids]);
  try {
    return run();
  } finally {
    disabled = outer;
  }
}

/** A disabled id ending in `*` stands for every recipe whose id starts with the rest (a numbered family of recipes). */
export const disabledRecipe = (id: string): boolean => {
  if (!disabled) return false;
  const base = id.replace(/:alternative:\d+$/u, '');
  return disabled.has(base) || [...disabled].some((entry) => entry.endsWith('*') && base.startsWith(entry.slice(0, -1)));
};

/** The plans that the scope leaves; the identity when no recipe is disabled. */
export function withoutDisabledRecipes<T extends { readonly id: string }>(plans: readonly T[]): readonly T[] {
  return disabled ? plans.filter((plan) => !disabledRecipe(plan.id)) : plans;
}

/** What makes two plans the same plan: everything but the name and the technique that produced it. */
export function planMeaning<T extends { readonly id: string }>(plan: T): Omit<T, 'id' | 'technique'> {
  const { id: _id, technique: _technique, ...meaning } = plan as T & { readonly technique?: string };
  return meaning;
}
