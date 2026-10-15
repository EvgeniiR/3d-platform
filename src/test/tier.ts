/**
 * The two tiers of the unit suite.
 *
 * `npm test` is the full tier: every grid, every library task, every cell. `npm run test:fast`
 * sets `TEST_TIER=fast` and runs the same files with the heavy sweeps thinned: a sweep keeps
 * its tests and its aggregate checks, but walks a sample of its cells, so a defect class keeps
 * coverage in the fast tier without paying for the whole grid. The full tier runs once, when
 * the work is complete.
 */
export const FAST_TIER = process.env.TEST_TIER === 'fast';

/**
 * Every `stride`-th item in the fast tier, all of them in the full tier. The first item is
 * always kept, so a sample is never empty, and the choice depends only on the position, so a
 * rerun walks the same cells.
 */
export function sampled<T>(items: readonly T[], stride: number): T[] {
  return FAST_TIER ? items.filter((_, index) => index % stride === 0) : [...items];
}

/**
 * The cell budget of a sweep that takes its cells by a stride: the whole budget in the full
 * tier, a `divisor`-th of it (at least 8 cells) in the fast one.
 */
export function budgetFor(fullBudget: number, divisor: number): number {
  return FAST_TIER ? Math.max(8, Math.ceil(fullBudget / divisor)) : fullBudget;
}

/**
 * A lower bound of an aggregate check, for the share of the sweep that ran: half the bound a
 * full sweep must clear, divided by the stride of the sample (rounded down). It may reach 0,
 * and `toBeGreaterThan(0)` then still says the sample found something.
 */
export function boundFor(fullBound: number, stride: number): number {
  return FAST_TIER ? Math.floor(fullBound / (2 * stride)) : fullBound;
}

/**
 * At most `keep` items of every group in the fast tier, evenly spread inside the group, all of
 * them in the full tier. For a sweep over the task book: a sample by position could drop a
 * whole kind of task, a sample by group cannot.
 */
export function sampledPerGroup<T>(items: readonly T[], groupOf: (item: T) => string, keep: number): T[] {
  if (!FAST_TIER) return [...items];
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = groupOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const chosen = new Set<T>();
  for (const members of groups.values()) {
    for (let i = 0; i < Math.min(keep, members.length); i += 1)
      chosen.add(members[Math.floor((i * members.length) / Math.min(keep, members.length))]);
  }
  return items.filter((item) => chosen.has(item));
}
