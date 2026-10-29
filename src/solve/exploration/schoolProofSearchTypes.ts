/** Plain data between the session and the search of the generic school-proof exploration. Nothing here grants authority. */
import type { CompetitionWitnessRank, TransferredCandidate } from '../claim/competition';
import type { CheckedFragmentData } from '../claim/checkedFragments';
import type { EvidenceRef } from '../claim/types';
import type { SchoolProofAction, SchoolProofGoal } from './schoolProofLanguage';

/**
 * What a search for further ways must stay compatible with, and what the session already shows. The search reports
 * only candidates that are not `known`, consume every active `performed` conclusion, perform every `required` choice,
 * and offer a new semantic method or strictly improve a compatible witness under the same ordinary objective.
 */
export interface SchoolProofSearchJob {
  readonly proofLanguage?: 'acyclic-program-v1';
  /** Plain performed ancestor closures; the recipient verifies these before seeding ordinary continuation discovery. */
  readonly continuation?: readonly CheckedFragmentData[];
  /** Discovery of an alternative proof; performed history stays checked but does not pin the replaced derivation. */
  readonly replacement?: SchoolProofGoal;
  /** Final ordinary objective ranks of the currently compatible witnesses, compared only within the same regime. */
  readonly incumbents?: readonly SchoolProofWitnessRank[];
  /** The competition whose ranked pool the session explores. */
  readonly primary: string;
  /** The goal every retained proof proves; a candidate with another root is no way to this question. */
  readonly root: string;
  /** Active root-relevant performed conclusions, with their exact checked producers; unused worksheet support stays in continuation. */
  readonly performed: readonly EvidenceRef[];
  /** The unperformed method choices of the path. */
  readonly required: readonly SchoolProofAction[];
  /** Semantic signatures of the proofs the session retains. */
  readonly known: readonly string[];
  /** Raw theorem footprints and canonical teacher-choice content keys of compatible retained witnesses. */
  readonly offered: readonly string[];
  /** What the session retains now, so that the search stops before it would overrun the session's ceilings. */
  readonly retention: SchoolProofRetention;
  /** Live source-owned dual recovery may retain the bounded aggregate of two ordinary histories. */
  readonly retentionCeilings?: SchoolProofRetention;
}
export type SchoolProofWitnessRank = CompetitionWitnessRank;

/** A complete candidate proof found by a search: data to be re-checked, not a proof. */
export interface SchoolProofTransfer extends TransferredCandidate {
  readonly competition: string;
  /** The finder's claim of the proof's semantic signature; the adopter recomputes it from its own replay. */
  readonly signature: string;
}

/** What the session retains, counted by the session's own accounting. */
export interface SchoolProofRetention {
  readonly witnesses: number;
  readonly macros: number;
  readonly bytes: number;
}
