import { competeTiered } from '../planning/techniques/tiers';
import { constructionSchedule } from '../planning/constructionSchedule';
/** Registry-injected distance assembly; the production boundary owns final views and scale. */
import { radEq, type Rad } from '../../math/rad';
import { ordinaryRenderPlan, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import { canonicalLine, factKey, immutable, stableKey } from '../claim/identity';
import type { Claim, GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { preparePointLine, type PointLinePreparation, type PointLineQuestion, type PreparedPointLineTask } from './prepare';
import { POINT_LINE_RENDER_POLICY } from './renderPolicy';
import { renderPointLineSolution } from './templates';

export interface PointLineSolveOptions {
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export type PointLineOutcome = { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] } & (
  | Exclude<PointLinePreparation, PreparedPointLineTask>
  | Exclude<CompetitionResult<Rad>, { readonly status: 'proved' }>
  | (CompetitionCertificate<Rad> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly squared: Rad;
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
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

function requestedValue(question: PointLineQuestion, claim: Claim): Rad | null {
  return claim.kind === 'distance-to-line-sq' &&
    claim.point === question.point &&
    stableKey(canonicalLine(claim.line)) === stableKey(canonicalLine(question.line))
    ? claim.value
    : null;
}

/** The same target-specific audit is used in search and the independent public replay. */
export function pointLineGoalPolicy(snapshot: ProofSnapshot, question: PointLineQuestion): GoalProofPolicy {
  const target = immutable(question),
    snapshotId = snapshot.id;
  return Object.freeze<GoalProofPolicy>({
    id: `point-line-method:${stableKey({ snapshot: snapshotId, target })}`,
    accept(candidateSnapshot, proof) {
      if (candidateSnapshot.id !== snapshotId || proof.snapshot !== snapshotId || proof.context.method !== 'synthetic') return false;
      const root = proof.applications.find((app) => app.id === proof.root.app),
        claim = root?.outputs[proof.root.output];
      return (
        !!claim &&
        factKey(claim) === proof.root.fact &&
        requestedValue(target, claim) !== null &&
        !proof.applications.some((app) => app.rule.startsWith('volume.') || app.rule === 'distance.from-volume')
      );
    },
  });
}

/** No fallback follows an admitted search, including a budget or pruning refusal. */
export function solvePreparedPointLine(task: PreparedPointLineTask, options: PointLineSolveOptions): PointLineOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (
    task.plans.some(
      ({ recipe, snapshot }) =>
        recipe.argument !== 'geometry' ||
        recipe.auxiliaryAllowance !== undefined ||
        Object.values(snapshot.points).filter((point) => point.origin === 'auxiliary').length > 3,
    )
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const searched = competeTiered<Rad>('pointLine', {
    plans: task.plans.map((prepared) => ({
      id: prepared.recipe.id,
      ...constructionSchedule(prepared.recipe),
      snapshot: prepared.snapshot,
      rules: focusRules(prepared.snapshot, prepared.recipe.demands, options.rules, prepared.recipe.ruleIds),
      goal: (claim) => requestedValue(task.question, claim) !== null,
      goalPolicy: pointLineGoalPolicy(prepared.snapshot, task.question),
    })),
    teaching: { domain: 'distance-point-line' },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: options.rules,
    renderPolicy: POINT_LINE_RENDER_POLICY,
    limits: options.limits,
    readValue: (_plan, claim) => requestedValue(task.question, claim),
    equalValues: radEq,
    finalize: (plan, proof, renderPlan) =>
      finalizePresentation(
        renderPointLineSolution(plan.snapshot, proof, options.rules, task.question, ordinaryRenderPlan(renderPlan)),
        proof,
        plan.snapshot,
      ),
    gaps: presentationGaps,
  });
  const result = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered, derivation } = result.finalized as Finalized<ReturnType<typeof renderPointLineSolution>>;
    return {
      ...result,
      status: 'proved',
      finish: 'semantic-proof',
      squared: result.value,
      renderPlan: plan,
      rendered,
      derivation,
      solution,
      proofBlocks: plan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error), squared: result.value };
  }
}

export function solvePointLine(input: SolveInput, options: PointLineSolveOptions): PointLineOutcome {
  const prepared = preparePointLine(input);
  return prepared.status === 'ready' ? solvePreparedPointLine(prepared, options) : prepared;
}
