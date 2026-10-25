/** One common bounded competition; presentation failure retains the independently checked certificate. */
import { competeTiered } from '../planning/techniques/tiers';
import { ordinaryRenderPlan, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { preparePosition } from './prepare';
import { positionRenderPolicy } from './renderPolicy';
import { renderPositionSolution } from './templates';
import {
  requestedPosition,
  type PositionConclusion,
  type PositionKind,
  type PositionPreparation,
  type PositionQuestion,
  type PreparedPositionTask,
} from './types';

interface PositionSolveOptions {
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export type PositionOutcome = (
  | Exclude<PositionPreparation, PreparedPositionTask>
  | Exclude<CompetitionResult<PositionConclusion>, { status: 'proved' }>
  | (CompetitionCertificate<PositionConclusion> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly rendered: RenderedProof;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<PositionConclusion> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
    })
) & { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] };

export function positionGoalPolicy(snapshot: ProofSnapshot, question: PositionQuestion): GoalProofPolicy {
  const target = immutable(question),
    snapshotId = snapshot.id;
  return Object.freeze({
    id: `position-method:${stableKey([snapshotId, target])}`,
    accept(candidateSnapshot, proof) {
      if (candidateSnapshot.id !== snapshotId || proof.snapshot !== snapshotId || proof.context.method !== 'synthetic') return false;
      const root = proof.applications.find((app) => app.id === proof.root.app),
        claim = root?.outputs[proof.root.output];
      return !!claim && factKey(claim) === proof.root.fact && requestedPosition(target, claim) !== null;
    },
  } as GoalProofPolicy);
}
export function solvePreparedPosition(task: PreparedPositionTask, options: PositionSolveOptions): PositionOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (
    task.plans.some(
      ({ recipe, snapshot }) =>
        recipe.argument !== 'geometry' ||
        recipe.auxiliaryAllowance !== undefined ||
        Object.entries(snapshot.points).some(([id, p]) => p.origin === 'auxiliary' && !recipe.auxiliaries[id]),
    )
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const searched = competeTiered<PositionConclusion>('positions', {
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      snapshot,
      rules: focusRules(snapshot, recipe.demands, options.rules, recipe.ruleIds),
      goal: (claim) => requestedPosition(task.question, claim) !== null,
      goalPolicy: positionGoalPolicy(snapshot, task.question),
    })),
    teaching: { domain: 'position' },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: options.rules,
    renderPolicy: positionRenderPolicy(task.plans[0]?.snapshot),
    limits: { ...options.limits, auxiliaries: Math.min(options.limits?.auxiliaries ?? 3, 3) },
    readValue: (_plan, claim) => requestedPosition(task.question, claim),
    equalValues: (a, b) => factKey(a) === factKey(b),
    finalize: (plan, proof, renderPlan) =>
      renderPositionSolution(plan.snapshot, proof, options.rules, task.question, ordinaryRenderPlan(renderPlan)),
  });
  const result = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered } = result.finalized as ReturnType<typeof renderPositionSolution>;
    return {
      ...result,
      finish: 'semantic-proof',
      rendered,
      solution,
      renderPlan: plan,
      proofBlocks: plan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error) };
  }
}
export function solvePosition(kind: PositionKind, input: SolveInput, options: PositionSolveOptions): PositionOutcome {
  const prepared = preparePosition(kind, input);
  return prepared.status === 'ready' ? solvePreparedPosition(prepared, options) : prepared;
}
