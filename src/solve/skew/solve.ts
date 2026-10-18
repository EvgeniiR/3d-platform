import { constructionSchedule } from '../planning/constructionSchedule';
/** Registry-injected distance assembly; the production boundary owns final views and scale. */
import { radEq, type Rad } from '../../math/rad';
import { compete, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { factKey } from '../claim/identity';
import type { Claim, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { prepareSkew, validSkewRecipe, type SkewPreparation, type PreparedSkewTask } from './prepare';
import type { SkewQuestion } from './types';
import { skewMethodPolicy } from './methodPolicy';
import { SKEW_RENDER_POLICY } from './renderPolicy';
import { renderSkewSolution } from './templates';

export interface SkewSolveOptions {
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export type SkewOutcome = { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] } & (
  | Exclude<SkewPreparation, PreparedSkewTask>
  | Exclude<CompetitionResult<Rad>, { readonly status: 'proved' }>
  | (CompetitionCertificate<Rad> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly squared: Rad;
      readonly rendered: RenderedProof;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<Rad> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
      readonly squared: Rad;
    })
);

function requestedValue(question: SkewQuestion, claim: Claim): Rad | null {
  return claim.kind === 'distance-between-lines-sq' &&
    factKey(claim) === factKey({ ...claim, first: question.first, second: question.second })
    ? claim.value
    : null;
}

/** No fallback follows an admitted search, including a budget or pruning refusal. */
export function solvePreparedSkew(task: PreparedSkewTask, options: SkewSolveOptions): SkewOutcome {
  if (task.context.method !== 'synthetic' && task.context.method !== 'volume') return { status: 'outside-framework', reason: 'method' };
  if (
    task.plans.some(
      ({ recipe, snapshot }) =>
        !validSkewRecipe(recipe, task.context) ||
        recipe.auxiliaryAllowance !== undefined ||
        Object.values(snapshot.points).filter((point) => point.origin === 'auxiliary').length > 3,
    )
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const searched = compete<Rad>({
    plans: task.plans.map((prepared) => ({
      id: prepared.recipe.id,
      ...constructionSchedule(prepared.recipe),
      snapshot: prepared.snapshot,
      rules: focusRules(prepared.snapshot, prepared.recipe.demands, options.rules, prepared.recipe.ruleIds),
      goal: (claim) => requestedValue(task.originalSkewQuestion, claim) !== null,
      goalPolicy: skewMethodPolicy(prepared.snapshot, task.originalSkewQuestion, prepared.recipe.argument),
    })),
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: options.rules,
    renderPolicy: SKEW_RENDER_POLICY,
    limits: options.limits,
    readValue: (_plan, claim) => requestedValue(task.originalSkewQuestion, claim),
    equalValues: radEq,
  });
  const result = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered } = renderSkewSolution(
      result.snapshot,
      result.proof,
      options.rules,
      task.originalSkewQuestion,
      result.renderPlan,
    );
    return {
      ...result,
      status: 'proved',
      finish: 'semantic-proof',
      squared: result.value,
      renderPlan: plan,
      rendered,
      solution,
      proofBlocks: plan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error), squared: result.value };
  }
}

export function solveSkew(input: SolveInput, options: SkewSolveOptions): SkewOutcome {
  const prepared = prepareSkew(input);
  return prepared.status === 'ready' ? solvePreparedSkew(prepared, options) : prepared;
}
