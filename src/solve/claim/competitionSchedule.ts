/** Canonical scheduling across one complete competition inventory; fairness is not completeness. */
import { compare, stableKey } from './identity';
import type { CompetitionPlan } from './competition';

/** Fair technique batches ensure many equivalent fans cannot hide a projection or a height proof. */
function techniqueSchedule(plans: readonly CompetitionPlan[]): CompetitionPlan[] {
  const classes = new Map<string, CompetitionPlan[]>();
  for (const plan of plans) {
    const key = plan.searchClass ?? 'unclassified';
    const batch = classes.get(key) ?? [];
    batch.push(plan);
    classes.set(key, batch);
  }
  const families = [...classes]
    .sort(([a], [b]) => compare(a, b))
    .map(([, batch]) => {
      const approaches = new Map<string, CompetitionPlan[]>();
      for (const plan of batch) {
        const key = plan.searchApproach ?? 'unclassified';
        const group = approaches.get(key) ?? [];
        group.push(plan);
        approaches.set(key, group);
      }
      return [...approaches.values()]
        .map((group) => group.sort((a, b) => (a.searchPriority ?? 0) - (b.searchPriority ?? 0) || compare(a.id, b.id)))
        .sort(
          (a, b) =>
            (a[0].searchPriority ?? 0) - (b[0].searchPriority ?? 0) || compare(a[0].searchApproach ?? '', b[0].searchApproach ?? ''),
        );
    });
  const result: CompetitionPlan[] = [];
  for (let depth = 0; result.length < plans.length; depth++) {
    const batches = families.map((groups) => groups.flatMap((group) => (group[depth] ? [group[depth]] : [])));
    const count = batches.reduce((sum, batch) => sum + batch.length, 0);
    for (let index = 0, added = 0; added < count; index++)
      for (const batch of batches)
        if (index < batch.length) {
          result.push(batch[index]);
          added++;
        }
  }
  return result;
}
export function candidateSchedule(plans: readonly CompetitionPlan[]): CompetitionPlan[] {
  const scheduled = techniqueSchedule(plans);
  const lanes = new Map<string, { plan: CompetitionPlan; construction?: string }[]>();
  for (const plan of scheduled) {
    const technique = plan.searchClass ?? 'unclassified';
    const lane = lanes.get(technique) ?? [];
    lane.push({ plan, construction: plan.snapshot.section ? stableKey(plan.snapshot) : undefined });
    lanes.set(technique, lane);
  }
  const visited = new Map<string, Set<string>>();
  return scheduled.map((slot) => {
    const technique = slot.searchClass ?? 'unclassified',
      lane = lanes.get(technique)!;
    const seen = visited.get(technique) ?? new Set<string>();
    // Preserve the first opportunity of each technique. In its later slots, new admitted
    // constructions precede formula siblings, without displacing another technique's first proof.
    const fresh = lane.findIndex(({ construction }) => construction === undefined || !seen.has(construction));
    const [{ plan, construction }] = lane.splice(fresh < 0 ? 0 : fresh, 1);
    if (construction !== undefined) seen.add(construction);
    visited.set(technique, seen);
    return plan;
  });
}

/** Initial breadth capacity, not a promise to reorder until each technique appears twice. */
export function sectionInitialSlots(plans: readonly Pick<CompetitionPlan, 'searchClass'>[]): number {
  const counts = new Map<string, number>();
  for (const plan of plans) {
    const technique = plan.searchClass ?? 'unclassified';
    counts.set(technique, Math.min(2, (counts.get(technique) ?? 0) + 1));
  }
  return [...counts.values()].reduce((sum, count) => sum + count, 0);
}
