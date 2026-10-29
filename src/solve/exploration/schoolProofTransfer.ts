/** Moving a retained complete proof between workers as plain data, and reading what a family finalized from one. */
import type { CompetitionPool } from '../claim/competition';
import { proofSemanticSignature } from '../claim/proofQuality';
import type { PresentationRecord } from '../claim/presentationFinalize';
import type { Application, RenderedProof } from '../claim/types';
import type { Solution } from '../types';
import type { SchoolProofTransfer } from './schoolProofSearchTypes';

/**
 * The retained candidate of a competition as data: its applications only, not the search archive they came from.
 * The receiver replays it against its own source, so the data grants nothing.
 */
export function transferOf(competition: string, entry: CompetitionPool['candidates'][number]): SchoolProofTransfer {
  const store: Record<string, Application> = {};
  for (const id of entry.candidate.applications) store[id] = entry.store[id];
  return {
    snapshot: entry.plan.snapshot,
    competition,
    plan: entry.plan.id,
    candidate: entry.candidate,
    store,
    limits: entry.limits,
    signature: proofSemanticSignature(entry.proof),
  };
}

/** The printed argument every family finalizes to: the solution before the solve's public presentation, its stage map and names. */
export interface FinalizedPublication {
  readonly solution: Solution;
  readonly rendered: Pick<RenderedProof, 'names' | 'diagnostics' | 'pointAliases'>;
  readonly derivation?: PresentationRecord;
}
/** Reads a family's finalized value; undefined when it is not a printed school argument. */
export function publicationOf(finalized: unknown): FinalizedPublication | undefined {
  if (!finalized || typeof finalized !== 'object') return undefined;
  const { solution, rendered, derivation } = finalized as Partial<FinalizedPublication>;
  if (!solution || !Array.isArray(solution.steps) || !rendered || typeof rendered.diagnostics !== 'object') return undefined;
  return { solution, rendered, ...(derivation ? { derivation } : {}) };
}
