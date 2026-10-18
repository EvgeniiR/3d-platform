/** One lexicographic objective for theorem closure and independent plan competition (D-100). */
import { compare } from './identity';

export interface ProofRank {
  /** Checked mathematical work and unique construction burden under the curriculum context. */
  readonly cost: number;
  /** Presentation diagnostic retained for callers; never an optimization objective. */
  readonly blocks: number;
  /** Stable semantic wiring, independent of discovery order and localized wording. */
  readonly signature: string;
}

/** A bounded search minimizes this objective among its retained, printable proofs. */
export function compareProofRank(a: ProofRank, b: ProofRank): number {
  return a.cost - b.cost || compare(a.signature, b.signature);
}
