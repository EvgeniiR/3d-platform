/** Independent selection over one declared, already checked tiny inference graph; never a discovery oracle. */
import type { CompetitionPlan } from './competition';
import { proofSemanticSignature } from './proofQuality';
import { buildSchoolRenderPlan } from './render';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { replay, searchLimits } from './replay';
import { collectInferenceOracle, type InferenceOracleLimits, type InferenceOracleResult } from './inferenceOracle.testSupport';
import type { InferenceSupportRef } from './inferenceExtraction';
import type { InferenceWorkspace } from './inferenceWorkspace';
import type {
  ApplicationStore,
  Candidate,
  CompleteProofObjective,
  ObjectiveRating,
  ReplayedProof,
  SearchLimits,
  SourceAuthority,
} from './types';

type OraclePlan = Pick<CompetitionPlan, 'id' | 'snapshot' | 'goal' | 'goalPolicy' | 'renderPolicy'>;
/** Domain/raw-support/render/publication interruption; ordinary render/publication throws mean permanent refusal. */
export class FiniteOracleInterruption extends Error {}
export interface FiniteSupportDomain {
  readonly id: string;
  /** Runs on every original support before any objective ledger or materialization. Ordinary throws are configuration errors. */
  readonly classify: (
    support: InferenceSupportRef,
  ) => { readonly status: 'complete'; readonly member: boolean } | { readonly status: 'inconclusive'; readonly limit: string };
}
export interface FinitePolicyOracleRequest<Finalized> {
  readonly workspace: InferenceWorkspace;
  readonly fact: number;
  readonly plan: OraclePlan;
  readonly authority: SourceAuthority;
  /** A fresh objective prevents a previous production search's rating ledger entering this pool. */
  readonly objective?: () => CompleteProofObjective;
  readonly inferenceLimits?: Partial<InferenceOracleLimits>;
  readonly supportDomain?: FiniteSupportDomain;
  /** Runs on all admitted supports before objective creation/materialization. Ordinary throws propagate. */
  readonly onAdmittedSupport?: (support: InferenceSupportRef) => void;
  /** Separate bound on real replay/render/formatter evaluations, at most 256. */
  readonly evaluations?: number;
  readonly replayLimits?: Partial<SearchLimits>;
  readonly schoolPresentation?: SchoolContinuationPolicy;
  readonly finalize: (plan: OraclePlan, proof: ReplayedProof, renderPlan: SchoolRenderPlan) => Finalized;
  readonly gaps: (finalized: Finalized) => readonly string[];
}
interface CheckedCandidate {
  readonly support: InferenceSupportRef;
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly proof: ReplayedProof;
  readonly renderPlan: SchoolRenderPlan;
  readonly rating?: ObjectiveRating;
}
export interface FiniteOraclePublication<Finalized> extends CheckedCandidate {
  readonly score: number;
  readonly signature: string;
  readonly finalized: Finalized;
  readonly gaps: readonly string[];
}
export interface FiniteOracleRejection {
  readonly support: InferenceSupportRef;
  readonly stage: 'materialization' | 'replay' | 'goal' | 'render' | 'objective' | 'publication';
  readonly reason: string;
}
export type FinitePolicyOracleResult<Finalized> =
  | {
      readonly status: 'inconclusive';
      readonly reason: 'enumeration' | 'evaluations' | 'replay' | 'callback' | 'domain';
      readonly detail?: string;
      readonly enumeration: InferenceOracleResult;
    }
  | {
      /** Complete only over this graph's finite co-output-acyclic support trees. */
      readonly status: 'complete';
      readonly enumeration: InferenceOracleResult & { readonly status: 'complete' };
      readonly evaluated: number;
      readonly domain?: { readonly id: string; readonly admitted: number; readonly excluded: number };
      readonly controlFallback: boolean;
      readonly rejected: readonly FiniteOracleRejection[];
      readonly publishable: readonly FiniteOraclePublication<Finalized>[];
      readonly winner?: FiniteOraclePublication<Finalized>;
    };

/**
 * The enumeration and final selection do not call production search, extraction or competition. Real materialization,
 * uncached replay, quality, rendering and the caller's actual publication contract remain the authorities at their
 * boundaries. Every eligible candidate is formatted, including dominated ones; this is a tiny oracle, not a fast path.
 * Ratings and publication verdicts must be deterministic per certificate; production may stop formatting earlier.
 * Ordinary render/publication throws declare permanent refusal; resource interruption uses FiniteOracleInterruption.
 * Completeness says nothing about missing rule templates or unopened construction contexts. Callback work is outside
 * inference allocation accounting and is bounded here by the separate number of evaluations, not a byte/CPU claim.
 * Domain classification is separately bounded by the original enumeration emission envelope. Classification and raw
 * support hooks precede the fresh objective; they never turn an outside-domain witness into a pool ledger entry.
 */
export function finitePolicyOracle<Finalized>(request: FinitePolicyOracleRequest<Finalized>): FinitePolicyOracleResult<Finalized> {
  const { workspace, plan, authority } = request;
  const evaluations = request.evaluations ?? 64;
  if (!Number.isSafeInteger(evaluations) || evaluations < 0 || evaluations > 256) throw Error('Invalid oracle evaluation limit');
  if (!workspace.matches(plan.snapshot, workspace.context, workspace.registry, authority)) throw Error('Oracle source mismatch');
  const replayLimits = searchLimits(request.replayLimits, plan.snapshot);
  const enumeration = collectInferenceOracle(workspace, request.fact, request.inferenceLimits);
  if (enumeration.status === 'inconclusive') return { status: 'inconclusive', reason: 'enumeration', enumeration };
  const supports: InferenceSupportRef[] = [];
  try {
    for (const support of enumeration.proofs) {
      const membership = request.supportDomain?.classify(support);
      if (membership?.status === 'inconclusive') return { status: 'inconclusive', reason: 'domain', detail: membership.limit, enumeration };
      if (!membership || membership.member) supports.push(support);
    }
    // A complete graph enumeration is insufficient when the admitted real-policy pool cannot be fully evaluated.
    if (supports.length > evaluations) return { status: 'inconclusive', reason: 'evaluations', enumeration };
    for (const support of supports) request.onAdmittedSupport?.(support);
  } catch (error) {
    if (error instanceof FiniteOracleInterruption)
      return { status: 'inconclusive', reason: 'callback', detail: error.message, enumeration };
    throw error;
  }
  const objective = request.objective?.();
  const rejected: FiniteOracleRejection[] = [];
  const eligible: CheckedCandidate[] = [];
  const reject = (support: InferenceSupportRef, stage: FiniteOracleRejection['stage'], reason: string) =>
    rejected.push({ support, stage, reason });
  for (const support of supports) {
    let concrete: ReturnType<InferenceWorkspace['materialize']>;
    try {
      concrete = workspace.materialize(support);
    } catch (error) {
      if (error instanceof FiniteOracleInterruption)
        return { status: 'inconclusive', reason: 'callback', detail: error.message, enumeration };
      reject(support, 'materialization', String(error));
      continue;
    }
    // Deliberately omit every search-session replay/check cache.
    const checked = replay(plan.snapshot, concrete.candidate, concrete.store, workspace.registry, replayLimits, authority, {
      context: workspace.context,
      goalPolicy: plan.goalPolicy,
    });
    if (!checked.ok) {
      // Replay currently reports string errors. Budget reports and the shared given-cycle/depth error are unknown, never disproof.
      if (/budget/i.test(checked.error) || checked.error === 'Circular point definition')
        return { status: 'inconclusive', reason: 'replay', detail: checked.error, enumeration };
      reject(support, 'replay', checked.error);
      continue;
    }
    const proof = checked.proof;
    const claim = concrete.store[proof.root.app]?.outputs[proof.root.output];
    if (!claim || !plan.goal(claim)) {
      reject(support, 'goal', 'Requested goal rejected the checked root');
      continue;
    }
    const rating = objective?.rank({ id: plan.id, snapshot: plan.snapshot }, proof, workspace.registry);
    if (rating && 'rejected' in rating) {
      reject(support, 'objective', rating.rejected);
      continue;
    }
    // Production rates every verified goal before presentation/retention; a failed render keeps its pool effect.
    let renderPlan: SchoolRenderPlan;
    try {
      renderPlan = buildSchoolRenderPlan(plan.snapshot, proof, workspace.registry, {
        policy: plan.renderPolicy,
        schoolPresentation: request.schoolPresentation,
      });
    } catch (error) {
      if (error instanceof FiniteOracleInterruption)
        return { status: 'inconclusive', reason: 'callback', detail: error.message, enumeration };
      reject(support, 'render', String(error));
      continue;
    }
    eligible.push({ support, ...concrete, proof, renderPlan, ...(rating ? { rating } : {}) });
  }
  // Eligibility precedes publication: an unpriced proof can switch the whole pool's ranking even when its formatter fails.
  const controlFallback =
    objective?.incomplete === 'control-pool' &&
    (eligible.some(({ rating }) => rating?.measured === false) || (objective.measurement?.().unmeasured ?? 0) > 0);
  const publishable: FiniteOraclePublication<Finalized>[] = [];
  for (const candidate of eligible) {
    try {
      const finalized = request.finalize(plan, candidate.proof, candidate.renderPlan);
      const gaps = request.gaps(finalized);
      publishable.push({
        ...candidate,
        score: (!controlFallback ? candidate.rating?.cost : undefined) ?? candidate.proof.quality?.cost ?? candidate.proof.cost,
        signature: (!controlFallback ? candidate.rating?.signature : undefined) ?? proofSemanticSignature(candidate.proof),
        finalized,
        gaps,
      });
    } catch (error) {
      if (error instanceof FiniteOracleInterruption)
        return { status: 'inconclusive', reason: 'callback', detail: error.message, enumeration };
      reject(candidate.support, 'publication', String(error));
    }
  }
  // Implement the finite policy directly: complete presentation first, then declared score, then semantic wiring.
  publishable.sort(
    (a, b) =>
      Number(a.gaps.length > 0) - Number(b.gaps.length > 0) ||
      a.score - b.score ||
      (a.signature < b.signature ? -1 : a.signature > b.signature ? 1 : 0),
  );
  return {
    status: 'complete',
    enumeration,
    evaluated: supports.length,
    ...(request.supportDomain
      ? { domain: { id: request.supportDomain.id, admitted: supports.length, excluded: enumeration.proofs.length - supports.length } }
      : {}),
    controlFallback,
    rejected,
    publishable,
    ...(publishable[0] ? { winner: publishable[0] } : {}),
  };
}
