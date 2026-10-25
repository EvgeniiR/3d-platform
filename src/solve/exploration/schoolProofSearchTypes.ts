/** Plain data between the session and the search of the generic school-proof exploration. Nothing here grants authority. */
import type { TransferredCandidate } from '../claim/competition';
import type { EvidenceRef } from '../claim/types';
import type { SchoolProofAction } from './schoolProofLanguage';

/**
 * What a search for further ways must stay compatible with, and what the session already shows. The search reports
 * only candidates that are not `known`, consume every `performed` conclusion, perform every `required` choice and
 * make a method choice outside `offered`.
 */
export interface SchoolProofSearchJob {
  /** The competition whose ranked pool the session explores. */
  readonly primary: string;
  /** The goal every retained proof proves; a candidate with another root is no way to this question. */
  readonly root: string;
  /** Every conclusion already performed on the path, with the checked producer it came from. */
  readonly performed: readonly EvidenceRef[];
  /** The unperformed method choices of the path. */
  readonly required: readonly SchoolProofAction[];
  /** Semantic signatures of the proofs the session retains. */
  readonly known: readonly string[];
  /** Keys of the method choices the retained proofs compatible with the path already make. */
  readonly offered: readonly string[];
  /** What the session retains now, so that the search stops before it would overrun the session's ceilings. */
  readonly retention: SchoolProofRetention;
}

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
