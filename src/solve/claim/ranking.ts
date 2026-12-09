/** The common base objective for bounded discovery and incomplete arithmetic coverage (D-100). */
import { compare } from './identity';
import type { ObjectiveRejection } from './types';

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

export const objectiveRejection = (rank: { readonly cost: number } | ObjectiveRejection | undefined): string | undefined =>
  rank && 'rejected' in rank ? `Complete objective eligibility rejected${rank.rejected ? ': ' + rank.rejected : ''}` : undefined;
