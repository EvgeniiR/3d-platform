/** Shared retention step for already checked events; this module issues no proof or source authority. */
import type { CompetitionPlan, CompetitionRequest } from './competition';
import { stableKey } from './identity';
import { objectiveRejection } from './ranking';
import { buildSchoolRenderPlan } from './render';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type { ApplicationStore, Candidate, CompleteProofObjective, ReplayedProof } from './types';

export interface FiniteCandidateEvent {
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly proof: ReplayedProof;
}
/** The caller supplies the existing global retention ledger, never a per-event allowance. */
export interface FiniteCandidateRetentionState {
  readonly limits: { readonly retained: number; readonly encodedBytes: number };
  retained: number;
  encodedBytes: number;
  assertUnchanged(): void;
}
interface RetainedFiniteGoal<Plan = SchoolRenderPlan> extends FiniteCandidateEvent {
  readonly renderPlan: Plan;
}
export type FiniteCandidateRetention<Plan = SchoolRenderPlan> =
  | { readonly status: 'retained'; readonly completedGoal: RetainedFiniteGoal<Plan> }
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'stopped'; readonly reason: string }
  | { readonly status: 'render-error'; readonly error: unknown };
interface FiniteCandidateRetentionInput {
  readonly request: Pick<
    CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
    'registry' | 'renderPolicy' | 'schoolPresentation'
  >;
  readonly plan: CompetitionPlan;
  readonly event: FiniteCandidateEvent;
  readonly objective: CompleteProofObjective | undefined;
  readonly state: FiniteCandidateRetentionState;
}
export interface RetainFiniteCandidateRequest<Plan> extends FiniteCandidateRetentionInput {
  /** The real native publisher's plan is retained without conversion to the legacy school-plan language. */
  readonly render: (plan: CompetitionPlan, event: FiniteCandidateEvent) => Plan;
}
export interface RetainLegacyFiniteCandidateRequest extends FiniteCandidateRetentionInput {
  readonly render?: (plan: CompetitionPlan, event: FiniteCandidateEvent) => SchoolRenderPlan;
}

/** Preserve the legacy objective → guard → render → guard → retention order for every producer. */
export function retainFiniteCandidate<Plan>(input: RetainFiniteCandidateRequest<Plan>): FiniteCandidateRetention<Plan>;
export function retainFiniteCandidate(input: RetainLegacyFiniteCandidateRequest): FiniteCandidateRetention;
export function retainFiniteCandidate({
  request,
  plan,
  event,
  objective,
  state,
  render,
}: FiniteCandidateRetentionInput & {
  readonly render?: (plan: CompetitionPlan, event: FiniteCandidateEvent) => unknown;
}): FiniteCandidateRetention<unknown> {
  let rating;
  try {
    rating = objective?.rank(plan, event.proof, request.registry);
    state.assertUnchanged();
  } catch (error) {
    return { status: 'stopped', reason: `objective: ${String(error)}` };
  }
  const rejection = objectiveRejection(rating);
  if (rejection) return { status: 'rejected', reason: rejection };
  try {
    const renderPlan = render
      ? render(plan, event)
      : buildSchoolRenderPlan(plan.snapshot, event.proof, request.registry, {
          policy: plan.renderPolicy ?? request.renderPolicy,
          schoolPresentation: request.schoolPresentation,
        });
    state.assertUnchanged();
    const bytes = 2 * stableKey([event.candidate, event.store]).length;
    if (state.retained >= state.limits.retained || state.encodedBytes + bytes > state.limits.encodedBytes)
      return { status: 'stopped', reason: state.retained >= state.limits.retained ? 'retained' : 'encodedBytes' };
    state.retained++;
    state.encodedBytes += bytes;
    return {
      status: 'retained',
      completedGoal: Object.freeze({ candidate: event.candidate, store: event.store, proof: event.proof, renderPlan }),
    };
  } catch (error) {
    // The owning collector retains its original interruption-versus-refusal classification.
    return { status: 'render-error', error };
  }
}
