/** Standalone area assembly. The future public seam applies question decoration, views and scale once. */
import { radEq, type Rad } from '../../math/rad';
import { compete, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import type { Solution, SolveInput } from '../types';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection, type PreparedSectionTask, type SectionPreparation } from './prepare';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { renderSectionSolution } from './templates';
import type { SectionPlanner, SectionPlanRecipe } from './types';

export interface SectionSolveOptions {
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
}
export interface SectionInputOptions extends SectionSolveOptions {
  readonly planners: SectionPlanner | readonly SectionPlanner[];
}
export type SectionOutcome =
  | Exclude<SectionPreparation, PreparedSectionTask>
  | { readonly status: 'outside-framework'; readonly reason: 'kind' }
  | Exclude<CompetitionResult<Rad>, { readonly status: 'proved' }>
  | (CompetitionCertificate<Rad> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly squaredArea: Rad;
      readonly rendered: RenderedProof;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<Rad> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
      readonly squaredArea: Rad;
    });

/** A recipe's proposal budget grows with its finite demand list: bookkeeping per demand, not per task. */
export const PROPOSALS_PER_DEMAND = 70;
const cycleKey = (recipe: Pick<SectionPlanRecipe, 'question' | 'cycle'>) =>
  factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle });
export function sectionAreaValue(recipe: Pick<SectionPlanRecipe, 'question' | 'cycle'>, claim: Claim): Rad | null {
  return recipe.question.kind === 'section' &&
    claim.kind === 'section-area-sq' &&
    claim.plane === recipe.question.plane &&
    factKey({ kind: 'section-boundary', plane: claim.plane, cycle: claim.cycle }) === cycleKey(recipe)
    ? claim.value
    : null;
}
export function solvePreparedSection(task: PreparedSectionTask, options: SectionSolveOptions = {}): SectionOutcome {
  if (task.question.kind !== 'section') return { status: 'outside-framework', reason: 'kind' };
  if (!['synthetic', 'traces'].includes(task.context.method)) return { status: 'outside-framework', reason: 'method' };
  if (!task.plans.length || task.plans.length > 2 || new Set(task.plans.map((p) => p.recipe.id)).size !== task.plans.length)
    return { status: 'invalid-input', reason: 'definitions' };
  if (
    task.plans.some(
      ({ recipe, snapshot }) =>
        !SECTION_AUTHORITY.validate(snapshot) ||
        stableKey(recipe.question) !== stableKey(task.question) ||
        snapshot.section?.kind !== task.question.kind ||
        snapshot.section.plane !== task.question.plane ||
        stableKey(snapshot.section.goalCorners) !== stableKey(recipe.goalCorners) ||
        cycleKey(recipe) !== cycleKey(task.plans[0].recipe),
    )
  )
    return { status: 'invalid-input', reason: 'definitions' };
  if (
    task.plans.some(
      ({ recipe }) =>
        !recipe.ruleIds.includes('section.area-goal') ||
        !recipe.demands.some(
          (d) =>
            d.binding.kind === 'section.area-goal' &&
            factKey({ kind: 'section-boundary', plane: d.binding.plane, cycle: d.binding.cycle }) === cycleKey(recipe),
        ),
    )
  )
    return { status: 'outside-framework', reason: 'configuration' };
  const registry = options.rules ?? SECTION_RULES;
  const policy = createSectionRenderPolicy(task.plans.map((plan) => plan.snapshot));
  const inventory = Math.max(...task.plans.map((p) => p.snapshot.section!.goalCorners.length));
  const result = compete<Rad>({
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      snapshot,
      rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds, { gated: true }),
      proposalAllowance: PROPOSALS_PER_DEMAND * recipe.demands.length,
      // The planner's demand list already names the proof; widening producers only costs time.
      producers: 'first',
      goal: (claim) => sectionAreaValue(recipe, claim) !== null,
      goalPolicy: sectionGoalPolicy(snapshot, task.context),
    })),
    context: task.context,
    authority: SECTION_AUTHORITY,
    registry,
    renderPolicy: policy,
    limits: {
      ...options.limits,
      auxiliaries: Math.min(options.limits?.auxiliaries ?? 3, 3),
      goalCorners: Math.min(options.limits?.goalCorners ?? inventory, inventory),
    },
    readValue: (plan, claim) => sectionAreaValue(task.plans.find((p) => p.recipe.id === plan.id)!.recipe, claim),
    equalValues: radEq,
  });
  if (result.status !== 'proved') return result;
  try {
    const recipe = task.plans.find((p) => p.recipe.id === result.planId)!.recipe;
    const { solution, rendered } = renderSectionSolution(result.snapshot, result.proof, registry, recipe, policy, result.renderPlan);
    return {
      ...result,
      status: 'proved',
      finish: 'semantic-proof',
      squaredArea: result.value,
      rendered,
      solution,
      proofBlocks: result.renderPlan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error), squaredArea: result.value };
  }
}
export function solveSection(input: SolveInput, kind: SectionPlanRecipe['question']['kind'], options: SectionInputOptions): SectionOutcome {
  if (kind !== 'section') return { status: 'outside-framework', reason: 'kind' };
  const task = prepareSection(input, kind, options.planners);
  return task.status === 'ready' ? solvePreparedSection(task, options) : task;
}
