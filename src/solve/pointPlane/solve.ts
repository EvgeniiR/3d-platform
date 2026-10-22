import { constructionSchedule } from '../planning/constructionSchedule';
/** Registry-injected point-plane adapter. Semantic output is finished once by the production boundary. */
import { radEq, type Rad } from '../../math/rad';
import { compete, type CandidateAccounting, type ProofSelection } from '../claim/competition';
import { finalizePresentation, presentationGaps, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import { planeTriple } from '../claim/planes';
import { stableKey } from '../claim/identity';
import { searchLimits } from '../claim/replay';
import type {
  AgendaDiagnostics,
  ApplicationStore,
  Candidate,
  ProofSnapshot,
  RenderedProof,
  RenderPlan,
  ReplayedProof,
  RuleRegistry,
  SearchExecution,
  SearchLimits,
  SearchStats,
  SearchResult,
} from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { preparePointPlane, type PointPlanePreparation, type PreparedPointPlaneTask } from './prepare';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { POINT_PLANE_RENDER_POLICY, renderPointPlaneSolution } from './templates';
import { DISTANCE_RENDER_POLICY, renderDistanceSolution } from '../templates/distanceMath';
import { recipeFamily } from '../planning/recipeAlternatives';
import { focusRules } from '../planning/focus';
import { focusPointPlaneRules } from './ruleDemands';
import { rulesForPointPlaneStrategy, type PointPlaneArgumentPlan } from './strategies';

export interface PointPlaneSolveOptions {
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
interface PlanDiagnostic {
  readonly recipe?: string;
  readonly auxiliaryAllowance?: 4;
  readonly argumentPlan: PointPlaneArgumentPlan;
  readonly allocatedLimits: SearchLimits;
  readonly execution?: SearchExecution;
  readonly search?: 'bounded' | 'exhausted';
  readonly stats: SearchStats;
  readonly outcome: SearchResult['status'];
  readonly reason?: 'closure-exhausted' | 'budget' | 'pruned' | 'presentation';
  readonly cost?: number;
  readonly blocks?: number;
  readonly proof?: Candidate;
  readonly selected?: boolean;
  readonly discoveryBestRoot?: import('../claim/types').EvidenceRef;
  readonly checkedProof?: ReplayedProof;
  /** Goals this plan found but the presenter could not print (`claim/search.ts`). */
  readonly renderRejected?: NonNullable<AgendaDiagnostics['renderRejected']>;
  /** Each bounded archive belongs to its own immutable snapshot; archives are never merged. */
  readonly applications: ApplicationStore;
}
interface PointPlaneCertificate {
  readonly candidates?: CandidateAccounting;
  readonly selection?: ProofSelection;
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly argumentPlan: PointPlaneArgumentPlan;
  readonly planDiagnostics: readonly PlanDiagnostic[];
  readonly proof: Candidate;
  readonly checkedProof: ReplayedProof;
  readonly snapshot: ProofSnapshot;
  readonly plan: RenderPlan;
  readonly applications: ApplicationStore;
  readonly squared: Rad;
  readonly stats: SearchStats;
  readonly search: 'exhausted' | 'bounded';
}
export type PointPlaneOutcome = {
  readonly candidates?: CandidateAccounting;
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
} & (
  | Exclude<PointPlanePreparation, PreparedPointPlaneTask>
  | (PointPlaneCertificate & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (PointPlaneCertificate & { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string })
  | {
      readonly status: 'invalid-input';
      readonly reason: 'inconsistent-plans' | 'definitions' | 'replay';
      readonly planDiagnostics: readonly PlanDiagnostic[];
      readonly stats: SearchStats;
    }
  | { readonly status: 'unsupported-method'; readonly reason: 'tetrahedron-height-volume' | 'pyramid-height-volume' }
  | {
      readonly status: 'not-found';
      readonly reason: 'closure-exhausted' | 'budget' | 'pruned' | 'presentation';
      readonly planDiagnostics: readonly PlanDiagnostic[];
      readonly stats: SearchStats;
      readonly applications: ApplicationStore;
    }
);

/**
 * The volume method of the distance from an apex to its base takes that distance as the height carrying the
 * volume, so the answer would stand before the method derives it: the task has no volume argument to offer.
 */
function volumeHeightIsDistance(task: PreparedPointPlaneTask): 'tetrahedron-height-volume' | 'pyramid-height-volume' | null {
  if (task.context.method !== 'volume') return null;
  if (task.strategy.id === 'tetrahedron-height') return 'tetrahedron-height-volume';
  const [plan] = task.plans;
  const figure = plan?.snapshot.figure;
  if (figure?.kind !== 'regular-pyramid' || plan.roles.target !== figure.apex) return null;
  const face = planeTriple(plan.snapshot, plan.roles.targetPlane);
  return face?.every((point) => figure.base.includes(point)) ? 'pyramid-height-volume' : null;
}

/** Compete only the declared recipes within one fixed additive budget; bounded failure never retries legacy. */
export function solvePreparedPointPlane(task: PreparedPointPlaneTask, options: PointPlaneSolveOptions): PointPlaneOutcome {
  const circular = volumeHeightIsDistance(task);
  if (circular) return { status: 'unsupported-method', reason: circular };
  const plans = task.plans;
  if (
    !plans.length ||
    new Set(plans.map((plan) => plan.recipe?.id ?? plan.argumentPlan)).size !== plans.length ||
    plans.some((plan) => stableKey(plan.context) !== stableKey(task.context) || stableKey(plan.strategy) !== stableKey(task.strategy))
  )
    return { status: 'invalid-input', reason: 'definitions' };
  // Preserve this adapter's existing invalid-budget argument behavior.
  searchLimits(options.limits);
  const searched = compete<Rad>({
    plans: plans.map((prepared) => {
      const { snapshot, roles, strategy, argumentPlan } = prepared;
      return {
        id: prepared.recipe?.id ?? argumentPlan,
        ...(argumentPlan === 'volume' ? { requiredChapters: ['volumes' as const] } : {}),
        ...(prepared.recipe
          ? constructionSchedule(prepared.recipe)
          : { searchClass: `distance.point-plane.${argumentPlan}`, searchPriority: 0 }),
        snapshot,
        renderPolicy: prepared.recipe ? DISTANCE_RENDER_POLICY : POINT_PLANE_RENDER_POLICY,
        rules: prepared.recipe
          ? focusRules(snapshot, prepared.recipe.demands, options.rules, prepared.recipe.ruleIds)
          : focusPointPlaneRules(
              prepared,
              rulesForPointPlaneStrategy(strategy, argumentPlan, options.rules, snapshot.figure),
              options.rules,
            ),
        ...(prepared.recipe &&
        recipeFamily(prepared.recipe.id) === 'point-plane.generic-projection' &&
        prepared.recipe.auxiliaryAllowance === 4
          ? { auxiliaryAllowance: 4 as const }
          : {}),
        goalPolicy: pointPlaneMethodPolicy(snapshot, { point: roles.target, plane: roles.targetPlane }, argumentPlan),
        goal: (claim) => claim.kind === 'distance-sq' && claim.point === roles.target && claim.plane === roles.targetPlane,
      };
    }),
    teaching: { domain: 'distance-point-plane' },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: options.rules,
    renderPolicy: POINT_PLANE_RENDER_POLICY,
    limits: options.limits,
    readValue: (plan, claim) => {
      const roles = plans.find((prepared) => (prepared.recipe?.id ?? prepared.argumentPlan) === plan.id)?.roles;
      return roles && claim.kind === 'distance-sq' && claim.point === roles.target && claim.plane === roles.targetPlane
        ? claim.value
        : null;
    },
    equalValues: radEq,
    finalize: (plan, proof, renderPlan) => {
      const prepared = plans.find((item) => (item.recipe?.id ?? item.argumentPlan) === plan.id)!;
      if ('kind' in renderPlan) throw Error('Unexpected school continuation plan');
      const rendered = prepared.recipe
        ? renderDistanceSolution(
            prepared.snapshot,
            proof,
            options.rules,
            { kind: 'distance-point-plane', point: prepared.roles.target, plane: prepared.roles.targetPlane },
            renderPlan,
          )
        : renderPointPlaneSolution(prepared.snapshot, proof, options.rules, prepared.roles, renderPlan);
      return finalizePresentation(rendered, proof, prepared.snapshot);
    },
    gaps: presentationGaps,
  });
  const result = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  const planDiagnostics: PlanDiagnostic[] = result.attempts.map(({ id, allocatedLimits, execution, found }) => {
    const prepared = plans.find((plan) => (plan.recipe?.id ?? plan.argumentPlan) === id)!;
    const selected = result.status === 'proved' && result.planId === id;
    const checkedProof = selected && result.status === 'proved' ? result.proof : found.status === 'proved' ? found.proof : undefined;
    const candidate = selected && result.status === 'proved' ? result.candidate : found.status === 'proved' ? found.candidate : undefined;
    return {
      selected,
      ...(found.status === 'proved' ? { discoveryBestRoot: found.proof.root } : {}),
      argumentPlan: prepared.argumentPlan,
      allocatedLimits,
      ...(execution ? { execution } : {}),
      ...(found.status === 'proved' ? { search: found.search } : {}),
      stats: found.stats,
      outcome: found.status,
      applications: found.store,
      ...(found.agenda?.renderRejected?.length ? { renderRejected: found.agenda.renderRejected } : {}),
      ...(found.status === 'proved'
        ? {
            cost: checkedProof!.cost,
            blocks: selected && result.status === 'proved' ? result.renderPlan.blocks.length : found.renderPlan.blocks.length,
            proof: candidate,
            checkedProof,
          }
        : { reason: found.reason }),
      ...(prepared.recipe
        ? { recipe: prepared.recipe.id, ...(prepared.recipe.auxiliaryAllowance === 4 ? { auxiliaryAllowance: 4 as const } : {}) }
        : {}),
    };
  });
  if (result.status === 'not-found')
    return {
      status: 'not-found',
      candidates: result.candidates,
      generation: task.generation,
      reason: result.reason,
      stats: result.stats,
      planDiagnostics,
      applications: result.attempts.length === 1 ? result.attempts[0].found.store : {},
    };
  if (result.status === 'invalid-input') {
    if (result.reason === 'inconsistent-plans')
      return { status: 'invalid-input', reason: 'inconsistent-plans', candidates: result.candidates, stats: result.stats, planDiagnostics };
    return {
      status: 'invalid-input',
      reason: result.reason === 'plans' ? 'definitions' : 'replay',
      candidates: result.candidates,
      stats: result.stats,
      planDiagnostics,
    };
  }
  const prepared = plans.find((plan) => (plan.recipe?.id ?? plan.argumentPlan) === result.planId)!;
  const { snapshot, argumentPlan } = prepared;
  const certificate: PointPlaneCertificate = {
    generation: task.generation,
    selection: result.selection,
    candidates: result.candidates,
    argumentPlan,
    planDiagnostics,
    proof: result.candidate,
    checkedProof: result.proof,
    snapshot,
    applications: result.store,
    plan: result.renderPlan,
    squared: result.value,
    stats: result.stats,
    search: result.search,
  };
  try {
    const { solution, plan, rendered, derivation } = result.finalized as Finalized<ReturnType<typeof renderPointPlaneSolution>>;
    return {
      ...certificate,
      status: 'proved',
      finish: 'semantic-proof',
      plan,
      rendered,
      derivation,
      solution,
      proofBlocks: plan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...certificate, status: 'render-error', reason: 'presentation', error: String(error) };
  }
}

export function solvePointPlane(input: SolveInput, options: PointPlaneSolveOptions): PointPlaneOutcome {
  const prepared = preparePointPlane(input);
  return prepared.status === 'ready' ? solvePreparedPointPlane(prepared, options) : prepared;
}
