/** Opt-in finite-graph checking backend. Global ranking and publication belong to competition. */
import {
  createExactExtractionCursor,
  type ExactExtractionCompletion,
  type ExactExtractionLimits,
  type ExactExtractionRoot,
  type InferenceSupportRef,
} from './inferenceExtraction';
import type { InferenceWorkspace } from './inferenceWorkspace';
import { replay, searchLimits } from './replay';
import type {
  ApplicationStore,
  Candidate,
  Claim,
  GoalProofPolicy,
  ProofSnapshot,
  ReplayedProof,
  SearchLimits,
  SourceAuthority,
} from './types';

export interface ExactInferenceRequest {
  readonly workspace: InferenceWorkspace;
  readonly authority: SourceAuthority;
  readonly roots: readonly ExactExtractionRoot[];
  readonly depth: number;
  readonly limits?: Partial<ExactExtractionLimits>;
  readonly replayLimits?: Partial<SearchLimits>;
  /** Every encountered support pays, including permanent materialization/replay/goal rejection. */
  readonly evaluations?: number;
  readonly goal: (claim: Claim) => boolean;
  readonly goalPolicy?: GoalProofPolicy;
}
export type ExactInferenceEvent =
  | {
      readonly kind: 'checked';
      readonly support: InferenceSupportRef;
      readonly candidate: Candidate;
      readonly store: ApplicationStore;
      readonly proof: ReplayedProof;
    }
  | {
      readonly kind: 'rejected';
      readonly support: InferenceSupportRef;
      readonly stage: 'materialization' | 'replay' | 'goal';
      readonly reason: string;
    };
export interface ExactInferenceCompletion {
  /** Checked completion is separate from structural completion and says nothing about an objective/publisher. */
  readonly status: 'running' | 'complete' | 'exhausted' | 'unsupported' | 'inconclusive';
  readonly reason?: string;
  readonly extraction: ExactExtractionCompletion;
  readonly evaluated: number;
  readonly accepted: number;
  readonly rejected: number;
}
export interface ExactInferenceJob {
  advance(supply?: number): { readonly event?: ExactInferenceEvent; readonly completion: ExactInferenceCompletion };
  completion(): ExactInferenceCompletion;
  cancel(): ExactInferenceCompletion;
}

/**
 * Capture a private fork of the original checked graph/context. This does not discover templates,
 * replace source authority, or inherit a previous search's mutable replay/objective ledger.
 * Goal/policy/checker/authority callbacks must remain deterministic and stable for the job lifetime.
 * Callers drain events and then inspect completion; stopping consumption never certifies a pool.
 */
export function createExactInferenceJob(request: ExactInferenceRequest): ExactInferenceJob {
  const original = request.workspace;
  const authority = request.authority;
  const validate = authority.validate,
    goalCorner = authority.goalCorner;
  const workspace = original.fork();
  const goal = request.goal;
  const policy = request.goalPolicy;
  const accept = policy?.accept;
  let policyFailure: string | undefined;
  const goalPolicy: GoalProofPolicy | undefined = policy
    ? Object.freeze({
        id: policy.id,
        accept(snapshot: ProofSnapshot, proof: ReplayedProof) {
          try {
            return accept!.call(policy, snapshot, proof);
          } catch (error) {
            policyFailure = `Goal policy failed: ${error instanceof Error ? error.message : String(error)}`;
            throw error;
          }
        },
      })
    : undefined;
  const replayLimits = Object.freeze(searchLimits(request.replayLimits));
  const evaluations = request.evaluations ?? 64;
  if (!Number.isSafeInteger(evaluations) || evaluations < 0 || evaluations > 256) throw Error('Invalid exact inference evaluation limit');
  const cursor = createExactExtractionCursor({ graph: workspace, roots: request.roots, depth: request.depth }, request.limits);
  let stopped: { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string } | undefined;
  let evaluated = 0,
    accepted = 0,
    rejected = 0;
  if (!workspace.authorized || !workspace.matches(workspace.snapshot, workspace.context, workspace.registry, authority))
    stopped = { status: 'unsupported', reason: 'Original source/checker/context authority rejected' };
  else if ((workspace.snapshot.section || workspace.context.method === 'volume') && !goalPolicy)
    stopped = { status: 'unsupported', reason: 'Original section/volume goal policy required' };
  const completion = (): ExactInferenceCompletion => {
    if (authority.validate !== validate || authority.goalCorner !== goalCorner)
      stopped = { status: 'unsupported', reason: 'Original source authority callbacks changed' };
    const extraction = cursor.completion();
    return {
      status:
        stopped?.status ??
        (extraction.status === 'complete' || extraction.status === 'exhausted' ? (accepted ? 'complete' : 'exhausted') : extraction.status),
      ...(stopped ? { reason: stopped.reason } : 'reason' in extraction ? { reason: extraction.reason } : {}),
      extraction,
      evaluated,
      accepted,
      rejected,
    };
  };
  const interrupt = (reason: string) => {
    stopped = { status: 'inconclusive', reason };
    cursor.cancel();
  };
  return {
    advance(supply = 64) {
      if (completion().status !== 'running') return { completion: completion() };
      const next = cursor.advance(supply);
      const support = next.support;
      if (!support) return { completion: completion() };
      // A zero allowance may still complete an empty graph; only a real pending support hits the cap.
      if (evaluated >= evaluations) {
        interrupt('evaluations');
        return { completion: completion() };
      }
      evaluated++;
      let concrete: ReturnType<InferenceWorkspace['materialize']>;
      try {
        concrete = workspace.materialize(support);
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'Incompatible concrete inference') {
          stopped = { status: 'unsupported', reason: `Materialization failed: ${error instanceof Error ? error.message : String(error)}` };
          cursor.cancel();
          return { completion: completion() };
        }
        rejected++;
        return {
          event: { kind: 'rejected' as const, support, stage: 'materialization' as const, reason: error.message },
          completion: completion(),
        };
      }
      // Intentionally use the public uncached replay, original registry, authority and goal policy.
      const checked = replay(workspace.snapshot, concrete.candidate, concrete.store, workspace.registry, replayLimits, authority, {
        context: workspace.context,
        goalPolicy,
      });
      if (policyFailure) {
        stopped = { status: 'unsupported', reason: policyFailure };
        cursor.cancel();
        return { completion: completion() };
      }
      if (completion().status !== 'running') return { completion: completion() };
      if (!checked.ok) {
        if (/budget/i.test(checked.error) || checked.error === 'Circular point definition') {
          interrupt(`replay: ${checked.error}`);
          return { completion: completion() };
        }
        rejected++;
        return { event: { kind: 'rejected' as const, support, stage: 'replay' as const, reason: checked.error }, completion: completion() };
      }
      const claim = concrete.store[checked.proof.root.app]?.outputs[checked.proof.root.output];
      let admits = false;
      try {
        admits = !!claim && goal(claim);
      } catch (error) {
        stopped = { status: 'unsupported', reason: `Goal callback failed: ${error instanceof Error ? error.message : String(error)}` };
        cursor.cancel();
        return { completion: completion() };
      }
      if (!admits) {
        rejected++;
        return {
          event: { kind: 'rejected' as const, support, stage: 'goal' as const, reason: 'Requested goal rejected checked root' },
          completion: completion(),
        };
      }
      if (completion().status !== 'running') return { completion: completion() };
      accepted++;
      return { event: { kind: 'checked' as const, support, ...concrete, proof: checked.proof }, completion: completion() };
    },
    completion,
    cancel() {
      if (completion().status === 'running') interrupt('cancelled');
      return completion();
    },
  };
}
