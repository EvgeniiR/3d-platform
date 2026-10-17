import { compete, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { factKey, hasSnapshotIdentity, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution } from '../types';
import { PERPENDICULAR_RULES } from './registry';
import { PERPENDICULAR_RENDER_POLICY } from './renderPolicy';
import { planPerpendicular } from './strategies';
import { renderPerpendicularSolution } from './templates';
import {
  requestedPerpendicular,
  type PerpendicularConclusion,
  type PerpendicularPreparation,
  type PerpendicularQuestion,
  type PreparedPerpendicularTask,
} from './types';

export type PerpendicularOutcome =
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
    });

/** The root and every ancestor stay inside one finite native recipe, with actual source authority. */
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
      const recipes = planPerpendicular({ base: snapshot, context: proof.context, question: target });
      return recipes.some((recipe) => {
        const bindings = new Set(recipe.demands.map((d) => stableKey(d.binding)));
        return proof.applications.every(
          (app) =>
            app.snapshot === snapshotId &&
            !app.introduces.length &&
            recipe.ruleIds.includes(app.rule) &&
            bindings.has(stableKey(app.binding)),
        );
      });
    },
  });
}

export function solvePreparedPerpendicular(
  task: PreparedPerpendicularTask,
  options: { rules: RuleRegistry; limits?: Partial<SearchLimits> },
): PerpendicularOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (
    !task.plans.length ||
    task.plans.length > 2 ||
    new Set(task.plans.map((p) => p.recipe.id)).size !== task.plans.length ||
    task.plans.some(({ recipe, snapshot }) => {
      const actual = planPerpendicular({ base: snapshot, context: task.context, question: task.question }).find((r) => r.id === recipe.id);
      return !actual || stableKey(actual) !== stableKey(recipe) || !FIGURE_AUTHORITY.validate(snapshot);
    }) ||
    PERPENDICULAR_RULES.some((rule) => options.rules.find((r) => r.id === rule.id) !== rule)
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const result = compete<PerpendicularConclusion>({
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      snapshot,
      rules: focusRules(snapshot, recipe.demands, options.rules, recipe.ruleIds),
      goal: (claim) => requestedPerpendicular(task.question, claim) !== null,
      goalPolicy: perpendicularGoalPolicy(snapshot, task.question),
    })),
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: options.rules,
    renderPolicy: PERPENDICULAR_RENDER_POLICY,
    limits: options.limits,
    readValue: (_plan, claim) => requestedPerpendicular(task.question, claim),
    equalValues: (a, b) => factKey(a) === factKey(b),
  });
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered } = renderPerpendicularSolution(
      result.snapshot,
      result.proof,
      options.rules,
      task.question,
      result.renderPlan,
    );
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
