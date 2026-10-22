/** The common base objective for bounded discovery and incomplete arithmetic coverage (D-100). */
import { compare } from './identity';
import type { ObjectiveRejection, ProofSnapshot, ReplayedProof, RuleRegistry, SearchRequest } from './types';

export interface ProofRank {
  /** Checked mathematical work and unique construction burden under the curriculum context. */
  readonly cost: number;
  /** Presentation diagnostic retained for callers; never an optimization objective. */
  readonly blocks: number;
  /** Stable semantic wiring, independent of discovery order and localized wording. */
  readonly signature: string;
}

/** Bounded discovery and completed competition use this ordering; arithmetic is a separate diagnostic. */
export function compareProofRank(a: ProofRank, b: ProofRank): number {
  return a.cost - b.cost || compare(a.signature, b.signature);
}

/**
 * The declared complete-candidate objective, if any, applied to one verified goal proof of the requested plan.
 * Undefined means the base objective applies; a rejection removes the candidate outright.
 */
export function rankCompleteProof(
  request: Pick<SearchRequest, 'completeObjective' | 'planId'>,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  registry: RuleRegistry,
): { readonly cost: number; readonly signature: string } | ObjectiveRejection | undefined {
  if (!request.completeObjective) return undefined;
  if (!request.planId) throw Error('A complete objective needs the identity of its plan');
  return request.completeObjective.rank({ id: request.planId, snapshot }, proof, registry);
}

export const objectiveRejection = (rank: { readonly cost: number } | ObjectiveRejection | undefined): string | undefined =>
  rank && 'rejected' in rank ? `Complete objective eligibility rejected${rank.rejected ? ': ' + rank.rejected : ''}` : undefined;
