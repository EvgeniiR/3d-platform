/** The current preparation inventory checks, shared without running any planner or generator. */
import { bindingPoints } from '../claim/replay';
import { claimPoints } from '../claim/truth';
import { factKey, stableKey } from '../claim/identity';
import { boundaryInventoryCycle } from '../rules/sectionBoundaryInventory';
import type { prepareSectionSource } from './prepare';
import type { SectionPlanRecipe } from './types';

type AdmittedSection = Extract<ReturnType<typeof prepareSectionSource>, { readonly status: 'ready' }>;
export function validateSectionRecipeInventory(
  { base, question, inventory }: Pick<AdmittedSection, 'base' | 'question' | 'inventory'>,
  recipe: SectionPlanRecipe,
): void {
  const corners = new Set(recipe.goalCorners.map((p) => p.point));
  const expectedCycle = boundaryInventoryCycle(inventory, recipe.goalCorners, recipe.cycle);
  if (
    !expectedCycle ||
    stableKey(recipe.question) !== stableKey(question) ||
    factKey({ kind: 'convex-polygon', cycle: recipe.cycle }) !== factKey({ kind: 'convex-polygon', cycle: expectedCycle }) ||
    recipe.goalCorners.length !== inventory.goalCorners ||
    corners.size !== inventory.goalCorners ||
    recipe.demands.some((demand) => !recipe.ruleIds.includes(demand.binding.kind)) ||
    new Set(recipe.cycle).size !== recipe.cycle.length
  )
    throw new Error('Invalid bounded section recipe');
  for (const [id, p] of Object.entries(base.planes))
    if (recipe.planes[id] && stableKey(recipe.planes[id]) !== stableKey(p)) throw new Error('Section recipe rewrites a retained plane');
  // Reference projection only: this temporary inventory grants no snapshot or theorem authority.
  const objects = { ...base, points: { ...base.points, ...recipe.auxiliaries }, planes: { ...recipe.planes, ...base.planes } };
  for (const demand of recipe.demands) {
    const references = [...bindingPoints(objects, demand.binding), ...demand.facts.flatMap((fact) => claimPoints(objects, fact))];
    if (references.some((id) => !Object.hasOwn(objects.points, id) || !objects.points[id]))
      throw new Error('Section recipe demand refers to an unknown point');
  }
}
