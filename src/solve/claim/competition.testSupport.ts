/** Exercise an adapter's finalization contract with a fixed already checked candidate. */
import type { CompetitionRequest, CompetitionResult } from './competition';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';

export function finalizeCachedCompetition<V>(
  request: CompetitionRequest<V, SchoolContinuationPolicy | undefined>,
  outcome: CompetitionResult<V, SchoolRenderPlan>,
): CompetitionResult<V, SchoolRenderPlan> {
  if (outcome.status !== 'proved' || !request.finalize) return outcome;
  const plan = request.plans.find((item) => item.id === outcome.planId)!;
  try {
    return { ...outcome, finalized: request.finalize(plan, outcome.proof, outcome.renderPlan) };
  } catch (error) {
    return {
      status: 'not-found',
      reason: 'presentation',
      attempts: outcome.attempts,
      stats: outcome.stats,
      finalizationRejected: [
        { plan: plan.id, error: String(error), root: outcome.proof.root, data: error instanceof Error ? { ...error } : undefined },
      ],
    };
  }
}
