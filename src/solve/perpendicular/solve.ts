import { competeTiered } from '../planning/techniques/tiers';
import { constructionSchedule } from '../planning/constructionSchedule';
import { ordinaryRenderPlan, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { factKey, hasSnapshotIdentity, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution } from '../types';
import { PERPENDICULAR_RULES } from './registry';
import { PERPENDICULAR_RENDER_POLICY } from './renderPolicy';
import { renderPerpendicularSolution } from './templates';
import {
  requestedPerpendicular,
  type PerpendicularConclusion,
  type PerpendicularPreparation,
  type PerpendicularQuestion,
  type PreparedPerpendicularTask,
} from './types';

export type PerpendicularOutcome = { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] } & (
  | Exclude<PerpendicularPreparation, PreparedPerpendicularTask>
  | Exclude<CompetitionResult<PerpendicularConclusion>, { status: 'proved' }>
  | (CompetitionCertificate<PerpendicularConclusion> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly rendered: RenderedProof;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<PerpendicularConclusion> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
    })
);

/** A checked school proof establishes the requested relation under the retained source authority. */
export function perpendicularGoalPolicy(snapshot: ProofSnapshot, question: PerpendicularQuestion): GoalProofPolicy {
  const target = immutable(question),
    snapshotId = snapshot.id;
  return Object.freeze<GoalProofPolicy>({
    id: `perpendicular-method:${stableKey([snapshotId, target])}`,
    accept(candidateSnapshot, proof) {
      if (
        candidateSnapshot.id !== snapshotId ||
        !hasSnapshotIdentity(candidateSnapshot) ||
        proof.snapshot !== snapshotId ||
        proof.context.method !== 'synthetic' ||
        proof.context.allowBeyondSyllabus !== false ||
        !FIGURE_AUTHORITY.validate(candidateSnapshot)
      )
        return false;
      const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
      if (!root || factKey(root) !== proof.root.fact || !requestedPerpendicular(target, root)) return false;
      return proof.applications.every(
        (app) =>
          app.snapshot === snapshotId &&
          !app.rule.startsWith('volume.') &&
          app.rule !== 'distance.from-volume' &&
          app.introduces.every((id) => candidateSnapshot.points[id]?.origin === 'auxiliary'),
      );
    },
  });
}

export function solvePreparedPerpendicular(
  task: PreparedPerpendicularTask,
  options: { rules: RuleRegistry; limits?: Partial<SearchLimits>; candidateBudget?: number },
): PerpendicularOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (
    !task.plans.length ||
    new Set(task.plans.map((p) => p.recipe.id)).size !== task.plans.length ||
    task.plans.some(
      ({ recipe, snapshot }) =>
        recipe.argument !== 'geometry' ||
        recipe.auxiliaryAllowance !== undefined ||
        recipe.demands.some((demand) => !recipe.ruleIds.includes(demand.binding.kind)) ||
        !FIGURE_AUTHORITY.validate(snapshot),
    ) ||
    PERPENDICULAR_RULES.some((rule) => options.rules.find((r) => r.id === rule.id) !== rule)
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const searched = competeTiered<PerpendicularConclusion>('perpendicular', {
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      ...constructionSchedule(recipe),
      snapshot,
      rules: focusRules(snapshot, recipe.demands, options.rules, recipe.ruleIds),
      goal: (claim) => requestedPerpendicular(task.question, claim) !== null,
      goalPolicy: perpendicularGoalPolicy(snapshot, task.question),
    })),
    teaching: { domain: 'perpendicular' },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: options.rules,
    renderPolicy: PERPENDICULAR_RENDER_POLICY,
    limits: options.limits,
    readValue: (_plan, claim) => requestedPerpendicular(task.question, claim),
    equalValues: (a, b) => factKey(a) === factKey(b),
    finalize: (plan, proof, renderPlan) =>
      renderPerpendicularSolution(plan.snapshot, proof, options.rules, task.question, ordinaryRenderPlan(renderPlan)),
  });
  const result = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered } = result.finalized as ReturnType<typeof renderPerpendicularSolution>;
    return {
      ...result,
      finish: 'semantic-proof',
      solution,
      rendered,
      renderPlan: plan,
      proofBlocks: plan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error) };
  }
}
