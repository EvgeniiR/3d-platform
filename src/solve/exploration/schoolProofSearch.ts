/**
 * Resumable ordinary competition work for further ways through a school proof, restricted to the active path,
 * reporting new semantic methods, improved witnesses and distinct equal-quality assemblies. Nothing here is authority: a reported proof is data the
 * session replays and finalizes itself before it joins a session.
 */
import type { CompetitionPool } from '../claim/competition';
import { createCompetitionSearchSession, type CompetitionSearchSession } from '../claim/competitionSession';
import { withCompetitionScope } from '../claim/competitionScope';
import { proofSemanticSignature } from '../claim/proofQuality';
import { compareProofRank } from '../claim/ranking';
import type { EvidenceRef, ReplayedProof, SearchResult } from '../claim/types';
import type { SchoolRenderPlan } from '../claim/schoolRenderPlanTypes';
import type { FragmentRebinding } from '../claim/checkedFragments';
import { solve } from '../solvers';
import { admittedSchoolProofLimits } from './limits';
import { ownExplorationRequest } from './admission';
import { approximateBytes } from './schoolProofAccounting';
import { actionRegions, choiceFootprint, performsAction, projectSchoolProof, rootGoalOf, schoolGoalKey } from './schoolProofProjection';
import { choiceContentKey } from './schoolProofDistinguish';
import type { SchoolProofSearchJob, SchoolProofTransfer, SchoolProofWitnessRank } from './schoolProofSearchTypes';
import { publicationOf, transferOf } from './schoolProofTransfer';
import type { ExplorationRequest } from './types';

/** Source-owned discovery, extraction and reporting state retained between work slices. */
export interface SchoolProofSearchState {
  readonly session: CompetitionSearchSession;
  owned?: ReturnType<typeof ownExplorationRequest>;
  source?: ExplorationRequest;
  elapsedMs: number;
  examined: number;
  firstDiscoveryDispatches?: number;
  firstDiscoveryGenerationWork?: number;
  firstDiscoveryMs?: number;
  /** Latest ranked pools include deferred publication work; a slice never drops the unprinted tail. */
  readonly pools: Map<string, CompetitionPool>;
  /** Signatures of the proofs the session retains or the search already reported. */
  readonly seen: Set<string>;
  /** Rejected/current retained objects do not keep an unbounded history of examined signatures alive. */
  readonly examinedProofs: WeakSet<ReplayedProof>;
  /** Keys of the method choices the session offers or the search already reported. */
  readonly offered: Set<string>;
  /** The task's heavy preparations, built once across work slices. */
  readonly preparations: Map<string, unknown>;
  /** Complete ordinary ranks of compatible witnesses, kept separately for each actual pool regime. */
  readonly incumbents: Map<string, SchoolProofWitnessRank>;
}
export function searchStateOf(job: SchoolProofSearchJob): SchoolProofSearchState {
  const incumbents = new Map<string, SchoolProofWitnessRank>();
  for (const rank of job.incumbents ?? []) rememberWitnessRank(incumbents, rank);
  return {
    session: createCompetitionSearchSession(),
    elapsedMs: 0,
    examined: 0,
    pools: new Map(),
    seen: new Set(job.known),
    examinedProofs: new WeakSet(),
    offered: new Set(job.offered),
    preparations: new Map(),
    incumbents,
  };
}
const validRank = (rank: SchoolProofWitnessRank) => Number.isFinite(rank.cost) && rank.cost >= 0;
/** An unchanged complete objective, within one compatible path, decides improvement; printed steps never enter. */
export function improvesWitnessRank(
  rank: SchoolProofWitnessRank | undefined,
  incumbents: ReadonlyMap<string, SchoolProofWitnessRank>,
): boolean {
  if (!rank || !validRank(rank)) return false;
  const previous = incumbents.get(rank.objective);
  return Boolean(previous && rank.cost < previous.cost);
}
function rememberWitnessRank(incumbents: Map<string, SchoolProofWitnessRank>, rank: SchoolProofWitnessRank): void {
  const previous = incumbents.get(rank.objective);
  if (validRank(rank) && (!previous || compareProofRank({ ...rank, blocks: 0 }, { ...previous, blocks: 0 }) < 0))
    incumbents.set(rank.objective, rank);
}
export interface SchoolProofWaveResult {
  readonly end?: 'exhausted' | 'ceiling' | 'generator-limit';
  readonly alternativeWitnesses?: number;
  readonly diagnostics?: {
    readonly dispatches: number;
    readonly generationWork: number;
    readonly jobs: number;
    readonly elapsedMs: number;
    readonly examined: number;
    readonly firstDiscoveryDispatches?: number;
    readonly firstDiscoveryGenerationWork?: number;
    readonly firstDiscoveryMs?: number;
  };
  readonly found: readonly SchoolProofTransfer[];
  /** Method choices the reported proofs add to what the session offers. */
  readonly newChoices: number;
  /** Better compatible complete witnesses using methods already offered. */
  readonly improvedWitnesses: number;
  /** Macros the reported proofs add to the session's retention, and their approximate size in bytes. */
  readonly macros: number;
  readonly bytes: number;
}

/** Proofs one wave prints at most; the rest wait for the next wave, which examines them first. */
const WAVE_PRINTS = 24;
const outputKey = (ref: EvidenceRef) => `${ref.app}:${ref.output}:${ref.fact}`;

/** Advances the same ordinary competition jobs by one work slice. */
export function searchWave(
  original: ExplorationRequest,
  job: SchoolProofSearchJob,
  state: SchoolProofSearchState,
  _wave: number,
): SchoolProofWaveResult {
  const started = performance.now();
  if (state.source && state.source !== original) throw Error('Search session source changed');
  state.source = original;
  const owned = state.owned ?? (state.owned = ownExplorationRequest(original));
  owned.assertCurrent();
  const request = owned.request,
    limits = admittedSchoolProofLimits(request);
  const performed = new Set(job.performed.map(outputKey));
  const replacement = job.replacement && schoolGoalKey(job.replacement);
  const verdicts = new WeakMap<ReplayedProof, boolean>();
  const compatible = (proof: ReplayedProof, rebindings: readonly FragmentRebinding[] = []) => {
    let verdict = verdicts.get(proof);
    if (verdict === undefined) {
      const consumed = new Set([proof.root, ...proof.applications.flatMap((app) => app.premises)].map(outputKey));
      const recipient = new Map(rebindings.map(({ from, to }) => [outputKey(from), outputKey(to)]));
      const regions = actionRegions(proof);
      verdict =
        [...performed].every((ref) => consumed.has(recipient.get(ref) ?? ref)) &&
        (!replacement || [...regions.values()].some((region) => region.targets.has(replacement))) &&
        job.required.every((action) => performsAction(regions, action));
      verdicts.set(proof, verdict);
    }
    return verdict;
  };
  state.session.beginSlice();
  const outcome = withCompetitionScope(
    {
      id: 'explore:session',
      proofLanguage: job.proofLanguage ?? 'acyclic-program-v1',
      // Source owners retain their agendas and cumulative debits between publication slices.
      scale: 1,
      session: state.session,
      preparations: state.preparations,
      continuation: (competition) => (competition === job.primary ? (job.continuation ?? []) : []),
      accept: (competition, _snapshot, proof, rebindings) => competition !== job.primary || compatible(proof, rebindings),
      collect: (pool, competition) => void state.pools.set(competition, pool),
    },
    () => solve(request.kind, request.input),
  );
  owned.assertCurrent();
  const found: SchoolProofTransfer[] = [];
  let newChoices = 0,
    improvedWitnesses = 0,
    alternativeWitnesses = 0,
    macros = 0,
    bytes = 0,
    printed = 0;
  for (const [competition, pool] of state.pools) {
    if (competition !== job.primary) continue;
    for (const entry of pool.candidates) {
      const signature = proofSemanticSignature(entry.proof);
      if (
        state.seen.has(signature) ||
        state.examinedProofs.has(entry.proof) ||
        rootGoalOf(entry.proof) !== job.root ||
        !compatible(entry.proof)
      )
        continue;
      // Familiar methods can still provide a better complete witness, including less duplicated construction work.
      state.examined++;
      const footprint = choiceFootprint(entry.proof);
      let projection: ReturnType<typeof projectSchoolProof>;
      try {
        projection = projectSchoolProof({
          proof: entry.proof,
          snapshot: entry.plan.snapshot,
          rules: pool.registry,
          maxMacros: limits.macros,
        });
      } catch {
        state.examinedProofs.add(entry.proof);
        continue;
      }
      if (projection.status !== 'projected' || projection.rootGoal !== job.root) continue;
      const methods = replacement ? projection.macros.filter((macro) => macro.target === replacement) : projection.macros;
      if (!methods.length) {
        state.examinedProofs.add(entry.proof);
        continue;
      }
      const keys = methods.map(choiceContentKey);
      const fresh = new Set(keys.filter((key) => !state.offered.has(key)));
      const incumbent = entry.rank && state.incumbents.get(entry.rank.objective);
      const equalQuality = entry.rank && incumbent && entry.rank.cost === incumbent.cost;
      if (!fresh.size && !equalQuality && !improvesWitnessRank(entry.rank, state.incumbents)) {
        state.examinedProofs.add(entry.proof);
        continue;
      }
      if (printed >= WAVE_PRINTS) continue;
      printed++;
      state.examinedProofs.add(entry.proof);
      try {
        const publication = publicationOf(entry.finalize?.());
        if (!publication || publication.derivation?.gaps.length) continue;
      } catch {
        continue;
      }
      const transfer = transferOf(competition, entry);
      newChoices += fresh.size;
      if (!fresh.size) {
        if (equalQuality) alternativeWitnesses++;
        else improvedWitnesses++;
      }
      macros += projection.macros.length;
      bytes += approximateBytes(transfer);
      for (const key of [...footprint, ...keys]) state.offered.add(key);
      if (entry.rank) rememberWitnessRank(state.incumbents, entry.rank);
      state.seen.add(signature);
      found.push(transfer);
    }
  }
  const outcomes = state.session.outcomes as readonly SearchResult<SchoolRenderPlan>[];
  const bounded =
    (outcome.search && 'generation' in outcome.search && outcome.search.generation?.some((stage) => stage.capHit)) ||
    outcomes.some((result) =>
      result.status === 'proved' ? result.search !== 'exhausted' : result.status !== 'not-found' || result.reason !== 'closure-exhausted',
    );
  // A full publication slice may still have a retained tail, even after inference finishes.
  const pendingPublication = printed >= WAVE_PRINTS;
  const runnable = state.session.runnable;
  const paused = state.session.paused || state.session.capacityReached;
  const end =
    !runnable && !pendingPublication
      ? paused
        ? ('ceiling' as const)
        : !state.session.pending
          ? bounded
            ? ('generator-limit' as const)
            : ('exhausted' as const)
          : undefined
      : undefined;
  state.elapsedMs += performance.now() - started;
  if (found.length && state.firstDiscoveryDispatches === undefined) {
    state.firstDiscoveryDispatches = state.session.dispatches;
    state.firstDiscoveryGenerationWork = 0;
    state.firstDiscoveryMs = state.elapsedMs;
  }
  const diagnostics = {
    dispatches: state.session.dispatches,
    generationWork: 0,
    jobs: state.session.jobs,
    elapsedMs: state.elapsedMs,
    examined: state.examined,
    ...(state.firstDiscoveryDispatches !== undefined
      ? {
          firstDiscoveryDispatches: state.firstDiscoveryDispatches,
          firstDiscoveryGenerationWork: state.firstDiscoveryGenerationWork,
          firstDiscoveryMs: state.firstDiscoveryMs,
        }
      : {}),
  };
  return { found, newChoices, improvedWitnesses, alternativeWitnesses, diagnostics, macros, bytes, ...(end ? { end } : {}) };
}
