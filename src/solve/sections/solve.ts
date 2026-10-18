/** Typed area and classification proof assembly; the shared public solver applies question decoration, views and scale once. */
import { radEq, type Rad } from '../../math/rad';
import { compete, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, Cycle, RenderedProof, RuleRegistry, SearchLimits, SectionKindValue } from '../claim/types';
import { focusRules } from '../planning/focus';
import { searchLimits } from '../claim/replay';
import { sectionSearchPriority, sectionSearchApproach } from './searchPriority';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import type { Solution, SolveInput } from '../types';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection, type PreparedSectionTask, type SectionPreparation } from './prepare';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { renderSectionSolution } from './templates';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanner, type SectionPlanRecipe } from './types';

export interface SectionSolveOptions {
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export interface SectionInputOptions extends SectionSolveOptions {
  readonly planners: SectionPlanner | readonly SectionPlanner[];
}
type SectionFailure = Exclude<SectionPreparation, PreparedSectionTask> | Exclude<CompetitionResult<never>, { readonly status: 'proved' }>;
type PresentedCertificate<V> = CompetitionCertificate<V> &
  (
    | {
        readonly status: 'proved';
        readonly finish: 'semantic-proof';
        readonly rendered: RenderedProof;
        readonly solution: Solution;
        readonly proofBlocks: number;
        readonly visibleSteps: number;
      }
    | { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string }
  );
export type SectionAreaOutcome =
  | SectionFailure
  | (PresentedCertificate<Rad> & {
      readonly kind: 'section';
      readonly squaredArea: Rad;
    });
export type SectionKindOutcome =
  | SectionFailure
  | (PresentedCertificate<SectionKindValue> & {
      readonly kind: 'section-kind';
      readonly sectionKind: SectionKindValue;
    });
export type SectionOutcome = SectionAreaOutcome | SectionKindOutcome;

const cycleKey = (recipe: Pick<SectionPlanRecipe, 'question' | 'cycle'>) =>
  factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle });

function inferencePolygons(recipe: SectionPlanRecipe): readonly Cycle[] {
  const cycles: Cycle[] = [recipe.cycle];
  for (const { binding } of recipe.demands) {
    switch (binding.kind) {
      case 'section.polygon-partition':
      case 'section.area-partition':
        cycles.push(binding.cycle, ...binding.parts);
        break;
      case 'section.area-trapezoid-strip':
        cycles.push(binding.cycle, ...binding.parts);
        break;
      case 'section.area-projection':
        cycles.push(binding.cycle, binding.projected);
        break;
      case 'section.area-homothety':
        cycles.push(binding.first, binding.second);
        break;
      case 'section.area-fan':
      case 'section.area-rectangle':
      case 'section.area-parallel-bases':
      case 'section.area-parallelogram':
      case 'section.area-perpendicular-diagonals':
        cycles.push(binding.cycle);
        break;
    }
  }
  return [...new Map(cycles.map((cycle) => [factKey({ kind: 'convex-polygon', cycle }), cycle])).values()];
}

/** A complete regular-contour script already requests its structural and metric prerequisites. */
function regularContourPlan(recipe: SectionPlanRecipe): boolean {
  const target = factKey({ kind: 'convex-polygon', cycle: recipe.cycle });
  return recipe.demands.some(
    ({ binding }) => binding.kind === 'area.regular-fan' && factKey({ kind: 'convex-polygon', cycle: binding.cycle }) === target,
  );
}
function searchClass(recipe: SectionPlanRecipe): string {
  const rules = new Set(recipe.ruleIds);
  if (rules.has('section.area-projection')) return 'projection';
  if (rules.has('section.area-trapezoid-strip')) return 'strip';
  if (rules.has('section.area-partition')) return 'partition';
  if (rules.has('section.area-homothety')) return 'homothety';
  if (rules.has('section.area-parallel-bases')) return 'parallel-bases';
  if (rules.has('section.area-fan') || rules.has('area.regular-fan')) return 'fan';
  return 'direct';
}
export function sectionAreaValue(recipe: Pick<SectionPlanRecipe, 'question' | 'cycle'>, claim: Claim): Rad | null {
  return recipe.question.kind === 'section' &&
    claim.kind === 'section-area-sq' &&
    claim.plane === recipe.question.plane &&
    factKey({ kind: 'section-boundary', plane: claim.plane, cycle: claim.cycle }) === cycleKey(recipe)
    ? claim.value
    : null;
}
export function sectionKindValue(recipe: Pick<SectionPlanRecipe, 'question' | 'cycle'>, claim: Claim): SectionKindValue | null {
  return recipe.question.kind === 'section-kind' &&
    claim.kind === 'section-kind' &&
    claim.plane === recipe.question.plane &&
    factKey({ kind: 'section-boundary', plane: claim.plane, cycle: claim.cycle }) === cycleKey(recipe)
    ? claim.value
    : null;
}
function competeSection<V>(
  task: PreparedSectionTask,
  options: SectionSolveOptions,
  readValue: (recipe: SectionPlanRecipe, claim: Claim) => V | null,
  equalValues: (a: V, b: V) => boolean,
): SectionFailure | PresentedCertificate<V> {
  if (!['synthetic', 'traces'].includes(task.context.method)) return { status: 'outside-framework', reason: 'method' };
  if (!task.plans.length || new Set(task.plans.map((p) => p.recipe.id)).size !== task.plans.length)
    return { status: 'invalid-input', reason: 'definitions' };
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
    return { status: 'invalid-input', reason: 'definitions' };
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
    return { status: 'outside-framework', reason: 'configuration' };
  const registry = options.rules ?? SECTION_RULES;
  const policy = createSectionRenderPolicy(task.plans.map((plan) => plan.snapshot));
  const inventory = Math.max(...task.plans.map((p) => p.snapshot.section!.goalCorners.length));
  const defaults = searchLimits();
  // Reserve a complete ordinary search allowance for the first candidate of each
  // mathematical technique. Formula packaging and recipe length buy no extra work.
  const techniques = new Set(task.plans.map(({ recipe }) => searchClass(recipe))).size;
  const sharedWork = {
    proposals: defaults.proposals * techniques * 2,
    combinations: defaults.combinations * techniques,
    expansions: defaults.expansions * techniques,
    goals: defaults.goals * techniques,
  };
  const searched = compete<V>({
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      searchClass: searchClass(recipe),
      searchApproach: sectionSearchApproach(recipe, snapshot),
      searchPriority: sectionSearchPriority(recipe, registry),
      snapshot,
      rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds, {
        gated: true,
        inferPolygons: task.question.kind === 'section' ? inferencePolygons(recipe) : undefined,
        infer:
          task.question.kind === 'section-kind' || regularContourPlan(recipe)
            ? []
            : [
                ...registry.filter((rule) => rule.id === 'source.admit' || rule.id.startsWith('definition.')).map((rule) => rule.id),
                'metric.pythagoras',

                'area.right-triangle',
                'area.base-altitude',
                'area.equilateral',
                'area.heron',
                'section.area-fan',
                'section.area-rectangle',
                'section.area-parallel-bases',
                'section.area-projection',
                'section.polygon-partition',
                'section.area-partition',
                'section.area-trapezoid-strip',
                'section.area-parallelogram',
                'section.area-perpendicular-diagonals',
              ],
      }),
      // Equal facts can have different shared ancestors; compare deferred producers as well.
      producers: 'first-then-all',
      goal: (claim) => readValue(recipe, claim) !== null,
      goalPolicy: sectionGoalPolicy(snapshot, task.context),
    })),
    context: task.context,
    authority: SECTION_AUTHORITY,
    registry,
    renderPolicy: policy,
    candidateBudget: options.candidateBudget,
    limits: {
      ...sharedWork,
      ...options.limits,
      auxiliaries: options.limits?.auxiliaries ?? DEFAULT_SECTION_AUXILIARIES,
      goalCorners: Math.min(options.limits?.goalCorners ?? inventory, inventory),
    },
    readValue: (plan, claim) => readValue(task.plans.find((p) => p.recipe.id === plan.id)!.recipe, claim),
    equalValues,
  });
  const result =
    searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { ...searched, search: 'bounded' as const } : searched;
  if (result.status !== 'proved') return result;
  try {
    const recipe = task.plans.find((p) => p.recipe.id === result.planId)!.recipe;
    const { solution, rendered } = renderSectionSolution(result.snapshot, result.proof, registry, recipe, policy, result.renderPlan);
    return {
      ...result,
      status: 'proved',
      finish: 'semantic-proof',
      rendered,
      solution,
      proofBlocks: result.renderPlan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error) };
  }
}
export function solvePreparedSection(task: PreparedSectionTask, options: SectionSolveOptions = {}): SectionOutcome {
  if (task.question.kind === 'section') {
    const result = competeSection(task, options, sectionAreaValue, radEq);
    return result.status === 'proved' || result.status === 'render-error'
      ? { ...result, kind: 'section', squaredArea: result.value }
      : result;
  }
  const result = competeSection(task, options, sectionKindValue, (a, b) => a === b);
  return result.status === 'proved' || result.status === 'render-error'
    ? { ...result, kind: 'section-kind', sectionKind: result.value }
    : result;
}
export function solveSection(input: SolveInput, kind: 'section', options: SectionInputOptions): SectionAreaOutcome;
export function solveSection(input: SolveInput, kind: 'section-kind', options: SectionInputOptions): SectionKindOutcome;
export function solveSection(input: SolveInput, kind: SectionPlanRecipe['question']['kind'], options: SectionInputOptions): SectionOutcome;
export function solveSection(input: SolveInput, kind: SectionPlanRecipe['question']['kind'], options: SectionInputOptions): SectionOutcome {
  const task = prepareSection(input, kind, options.planners);
  return task.status === 'ready' ? solvePreparedSection(task, options) : task;
}
