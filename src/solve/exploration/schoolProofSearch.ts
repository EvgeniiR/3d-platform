/**
 * One wave of the search for further ways through a school proof: the ordinary solve of the question under a larger
 * search budget, restricted to proofs compatible with the path, reporting the complete proofs its competitions retain
 * that show a method choice the session does not offer yet. Nothing here is authority: a reported proof is data the
 * session replays and finalizes itself before it joins a session.
 */
import type { CompetitionPool } from '../claim/competition';
import { withCompetitionScope } from '../claim/competitionScope';
import { proofSemanticSignature } from '../claim/proofQuality';
import type { EvidenceRef, ReplayedProof } from '../claim/types';
import { solve } from '../solvers';
import { admittedLimits } from './limits';
import { ownExplorationRequest } from './admission';
import { approximateBytes } from './schoolProofAccounting';
import { actionRegions, choiceFootprint, performsAction, projectSchoolProof, rootGoalOf, schoolChoiceKey } from './schoolProofProjection';
import type { SchoolProofSearchJob, SchoolProofTransfer } from './schoolProofSearchTypes';
import { publicationOf, transferOf } from './schoolProofTransfer';
import type { ExplorationRequest } from './types';

/** What the search remembers between the waves of one job. */
export interface SchoolProofSearchState {
  /** Signatures of the proofs the session retains or the search already examined. */
  readonly seen: Set<string>;
  /** Keys of the method choices the session offers or the search already reported. */
  readonly offered: Set<string>;
  /** The task's heavy preparations, built once for all waves. */
  readonly preparations: Map<string, unknown>;
}
export function searchStateOf(job: SchoolProofSearchJob): SchoolProofSearchState {
  return { seen: new Set(job.known), offered: new Set(job.offered), preparations: new Map() };
}
export interface SchoolProofWaveResult {
  readonly found: readonly SchoolProofTransfer[];
  /** Method choices the reported proofs add to what the session offers. */
  readonly newChoices: number;
  /** Macros the reported proofs add to the session's retention, and their approximate size in bytes. */
  readonly macros: number;
  readonly bytes: number;
}

/** Proofs one wave prints at most; the rest wait for the next wave, which examines them first. */
const WAVE_PRINTS = 24;
const outputKey = (ref: EvidenceRef) => `${ref.app}:${ref.output}:${ref.fact}`;

/** The wave `wave` (1, 2, ...) multiplies the search budget by `2 ** wave`. */
export function searchWave(
  original: ExplorationRequest,
  job: SchoolProofSearchJob,
  state: SchoolProofSearchState,
  wave: number,
): SchoolProofWaveResult {
  const owned = ownExplorationRequest(original),
    request = owned.request,
    limits = admittedLimits(request);
  const performed = new Set(job.performed.map(outputKey));
  const verdicts = new WeakMap<ReplayedProof, boolean>();
  const compatible = (proof: ReplayedProof) => {
    let verdict = verdicts.get(proof);
    if (verdict === undefined) {
      const consumed = new Set([proof.root, ...proof.applications.flatMap((app) => app.premises)].map(outputKey));
      const regions = actionRegions(proof);
      verdict =
        !state.seen.has(proofSemanticSignature(proof)) &&
        [...performed].every((ref) => consumed.has(ref)) &&
        job.required.every((action) => performsAction(regions, action));
      verdicts.set(proof, verdict);
    }
    return verdict;
  };
  const pools: { readonly pool: CompetitionPool; readonly competition: string }[] = [];
  withCompetitionScope(
    {
      id: `explore:wave:${wave}`,
      scale: 2 ** wave,
      preparations: state.preparations,
      accept: (competition, _snapshot, proof) => competition !== job.primary || compatible(proof),
      collect: (pool, competition) => void pools.push({ pool, competition }),
    },
    () => solve(request.kind, request.input),
  );
  owned.assertCurrent();
  const found: SchoolProofTransfer[] = [];
  let newChoices = 0,
    macros = 0,
    bytes = 0,
    printed = 0;
  for (const { pool, competition } of pools) {
    if (competition !== job.primary) continue;
    for (const entry of pool.candidates) {
      const signature = proofSemanticSignature(entry.proof);
      if (state.seen.has(signature) || rootGoalOf(entry.proof) !== job.root || !compatible(entry.proof)) continue;
      // A proof whose every method choice is already offered adds nothing to look at; it is not printed.
      const footprint = choiceFootprint(entry.proof);
      if (footprint.every((key) => state.offered.has(key))) {
        state.seen.add(signature);
        continue;
      }
      if (printed >= WAVE_PRINTS) continue;
      printed++;
      state.seen.add(signature);
      let projection: ReturnType<typeof projectSchoolProof>;
      try {
        const publication = publicationOf(entry.finalize?.());
        if (!publication || publication.derivation?.gaps.length) continue;
        projection = projectSchoolProof({
          proof: entry.proof,
          snapshot: entry.plan.snapshot,
          blocks: publication.rendered.diagnostics,
          stepIds: publication.solution.steps.map((step) => step.id),
          maxMacros: limits.macros,
        });
      } catch {
        continue;
      }
      if (projection.status !== 'projected' || projection.rootGoal !== job.root) continue;
      const keys = projection.macros.map((macro) => schoolChoiceKey(macro.action));
      const fresh = new Set(keys.filter((key) => !state.offered.has(key)));
      if (!fresh.size) continue;
      const transfer = transferOf(competition, entry);
      newChoices += fresh.size;
      macros += projection.macros.length;
      bytes += approximateBytes(transfer);
      for (const key of [...footprint, ...keys]) state.offered.add(key);
      found.push(transfer);
    }
  }
  return { found, newChoices, macros, bytes };
}
