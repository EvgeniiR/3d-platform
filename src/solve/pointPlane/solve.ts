import { solveOrdinaryFamily, ordinarySourceChecks } from '../claim/ordinaryFamily';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { publishPointPlaneSemanticArgument, pointPlaneSemanticRenderPolicy } from './publish';
/** Registry-injected point-plane adapter. Semantic output is finished once by the production boundary. */
import { radEq, type Rad } from '../../math/rad';
import type { CandidateAccounting, ProofSelection } from '../claim/competition';
import { type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import { stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type {
  AgendaDiagnostics,
  ApplicationStore,
  Candidate,
  ProofSnapshot,
  RenderedProof,
  RenderPlan,
  ReplayedProof,
  RuleRegistry,
  RuleId,
  SearchExecution,
  SearchLimits,
  SearchStats,
  SearchResult,
} from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { preparePointPlane, type PointPlanePreparation, type PreparedPointPlaneTask } from './prepare';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { renderPointPlaneSolution } from './templates';
import type { PointPlaneArgumentPlan } from './prepare';

export interface PointPlaneSolveOptions {
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
}
interface PlanDiagnostic {
  readonly planId: string;
  /** Declared producers absent from the caller's registry; an open graph may retain other routes. */
  readonly unavailableRules?: readonly RuleId[];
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
  /** The snapshot this plan's proof was checked in; absent for a plan that does not record one. */
  readonly snapshot?: ProofSnapshot;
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
  const figure = task.source.figure,
    face = planeTriple(task.source, task.question.plane);
  if (
    figure?.kind === 'regular-tetrahedron' &&
    figure.vertices.includes(task.question.point) &&
    face?.every((point) => point !== task.question.point && figure.vertices.includes(point))
  )
    return 'tetrahedron-height-volume';
  if (figure?.kind === 'regular-pyramid' && task.question.point === figure.apex && face?.every((point) => figure.base.includes(point)))
    return 'pyramid-height-volume';
  return null;
}

/** Source/method policy and publication are independent of theorem enumeration and selected optimizer plans. */
export function solvePreparedPointPlane(task: PreparedPointPlaneTask, options: PointPlaneSolveOptions): PointPlaneOutcome {
  if (task.source.id !== task.ordinary.source.id || stableKey(task.context) !== stableKey(task.ordinary.context))
    return { status: 'invalid-input', reason: 'definitions', planDiagnostics: [] };
  const circular = volumeHeightIsDistance(task);
  if (circular) return { status: 'unsupported-method', reason: circular };
  const result = solveOrdinaryFamily<Rad>({
    task: task.ordinary,
    rules: options.rules,
    authority: FIGURE_AUTHORITY,
    discovery: ordinaryDiscovery,
    stableChecks: ordinarySourceChecks(options.rules),
    goalPolicy: (snapshot) => pointPlaneMethodPolicy(snapshot, task.question),
    renderPolicy: () => pointPlaneSemanticRenderPolicy,
    teaching: { domain: 'distance-point-plane' },
    limits: options.limits,
    readValue: (claim) =>
      claim.kind === 'distance-sq' && claim.point === task.question.point && claim.plane === task.question.plane ? claim.value : null,
    equalValues: radEq,
    finalize: (snapshot, proof, plan) => publishPointPlaneSemanticArgument(snapshot, proof, options.rules, task.question, plan),
  });
  const argumentPlan = (proof?: ReplayedProof): PointPlaneArgumentPlan =>
    proof?.applications.some((app) => app.rule === 'distance.from-volume') ? 'volume' : 'geometry';
  const planDiagnostics: PlanDiagnostic[] = result.attempts.map(({ id, allocatedLimits, execution, found, snapshot }) => ({
    planId: id,
    ...(snapshot ? { snapshot } : {}),
    allocatedLimits,
    ...(execution ? { execution } : {}),
    stats: found.stats,
    outcome: found.status,
    applications: found.store,
    selected: result.status === 'proved' && result.planId === id,
    argumentPlan: found.status === 'proved' ? argumentPlan(found.proof) : task.context.method === 'volume' ? 'volume' : 'geometry',
    ...(found.status === 'proved'
      ? {
          search: found.search,
          checkedProof: found.proof,
          proof: found.candidate,
          discoveryBestRoot: found.proof.root,
          cost: found.proof.cost,
          blocks: found.renderPlan.blocks.length,
        }
      : { reason: found.reason }),
  }));
  if (result.status === 'not-found') return { ...result, planDiagnostics, applications: result.attempts[0]?.found.store ?? {} };
  if (result.status === 'invalid-input')
    return { ...result, reason: result.reason === 'inconsistent-plans' ? result.reason : 'replay', planDiagnostics };
  const certificate: PointPlaneCertificate = {
    candidates: result.candidates,
    selection: result.selection,
    argumentPlan: argumentPlan(result.proof),
    planDiagnostics,
    proof: result.candidate,
    checkedProof: result.proof,
    snapshot: result.snapshot,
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
