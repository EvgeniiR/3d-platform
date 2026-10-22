/** Shared current section plan admission, independent of search and presentation. */
import { factKey, stableKey } from '../claim/identity';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { cycleKey } from './goalValue';
import type { PreparedSectionTask } from './prepare';

export function sectionCompetitionAdmission(task: PreparedSectionTask): 'definitions' | 'configuration' | null {
  if (!task.plans.length || new Set(task.plans.map((p) => p.recipe.id)).size !== task.plans.length) return 'definitions';
  if (
    task.plans.some(
      ({ recipe, snapshot }) =>
        !SECTION_AUTHORITY.validate(snapshot) ||
        stableKey(recipe.question) !== stableKey(task.question) ||
        snapshot.section?.kind !== task.question.kind ||
        snapshot.section.plane !== task.question.plane ||
        stableKey(snapshot.section.goalCorners) !== stableKey(recipe.goalCorners) ||
        recipe.demands.some(
          ({ binding }) =>
            binding.kind === 'section.boundary' &&
            factKey({ kind: 'section-boundary', plane: binding.plane, cycle: binding.cycle }) !== cycleKey(recipe),
        ) ||
        stableKey(snapshot.admission) !== stableKey(task.plans[0].snapshot.admission),
    )
  )
    return 'definitions';
  if (
    task.plans.some(
      ({ recipe }) =>
        !recipe.ruleIds.includes(task.question.kind === 'section' ? 'section.area-goal' : 'section.kind-goal') ||
        !recipe.demands.some(
          (d) =>
            (d.binding.kind === 'section.area-goal' || d.binding.kind === 'section.kind-goal') &&
            d.binding.kind === (task.question.kind === 'section' ? 'section.area-goal' : 'section.kind-goal') &&
            factKey({ kind: 'section-boundary', plane: d.binding.plane, cycle: d.binding.cycle }) === cycleKey(recipe),
        ),
    )
  )
    return 'configuration';
  return null;
}
