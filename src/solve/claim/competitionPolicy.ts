/** Shared objective enrollment, global value agreement, ranking and publication for every collector. */
import { activeRankedPoolObserver, observePhase, observeProofEvent } from '../observation';
import { compare, immutable, stableKey } from './identity';
import { compareProofRank, objectiveRejection } from './ranking';
import { replayOrdinaryAcyclicProgram } from './replay';
import { enrolledObjective } from './teachingEnrollment';
import { proofSemanticSignature } from './proofQuality';
import type {
  CandidateAccounting,
  CompetitionAttempt,
  CompetitionPlan,
  CompetitionPool,
  CompetitionRequest,
  CompetitionResult,
} from './competition';
import type {
  Claim,
  CompleteProofObjective,
  EvidenceRef,
  ProofContext,
  ReplayedProof,
  RuleRegistry,
  RenderPlan,
  SearchResult,
  SearchStats,
} from './types';

type ProvedAttempt<Plan extends RenderPlan> = CompetitionAttempt<Plan> & {
  readonly found: Extract<SearchResult<Plan>, { status: 'proved' }>;
};

/** Enrollment sees the complete declared inventory, never a page or a set of local winners. */
export function createCompetitionObjective<Value, Plan extends RenderPlan = RenderPlan>(
  request: CompetitionRequest<Value, Plan>,
  plans: readonly CompetitionPlan[],
  context: ProofContext,
) {
  return (
    request.completeObjective ??
    (request.teaching
      ? enrolledObjective(
          request.teaching.domain,
          { context, registry: request.registry, plans, incomplete: request.teaching.incomplete, admits: request.teaching.admits },
          request.teaching.weights,
        )
      : undefined)
  );
}

export function aggregate<Plan extends RenderPlan>(attempts: readonly CompetitionAttempt<Plan>[]): SearchStats {
  const sum = (key: keyof Omit<SearchStats, 'caps' | 'pruned'>) => attempts.reduce((total, attempt) => total + attempt.found.stats[key], 0);
  return {
    proposals: sum('proposals'),
    combinations: sum('combinations'),
    expansions: sum('expansions'),
    goals: sum('goals'),
    applications: sum('applications'),
    facts: sum('facts'),
    discarded: sum('discarded'),
    caps: [...new Set(attempts.flatMap(({ found }) => found.stats.caps))].sort(compare),
    pruned: [...new Set(attempts.flatMap(({ found }) => found.stats.pruned))].sort(compare),
  };
}
function rootClaim(proof: ReplayedProof): Claim | undefined {
  return proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
}
/** Only proposal enumeration may differ from the independent replay registry. */
export function compatibleRules(plans: readonly CompetitionPlan[], registry: RuleRegistry): boolean {
  const full = new Map(registry.map((rule) => [rule.id, rule]));
  return (
    full.size === registry.length &&
    plans.every(
      ({ rules }) =>
        new Set(rules.map((rule) => rule.id)).size === rules.length &&
        rules.every((rule) => {
          const original = full.get(rule.id);
          return (
            original &&
            rule.check === original.check &&
            rule.revision === original.revision &&
            rule.cost === original.cost &&
            rule.family === original.family &&
            rule.chapter === original.chapter &&
            rule.print === original.print
          );
        }),
    )
  );
}

export interface CompetitionFinalState<Plan extends RenderPlan = RenderPlan> {
  readonly plans: readonly CompetitionPlan[];
  readonly context: ProofContext;
  readonly attempts: readonly CompetitionAttempt<Plan>[];
  readonly candidates: CandidateAccounting;
  readonly completeObjective?: CompleteProofObjective;
}
/** Every completed candidate is ranked here and the selected proof receives fresh original replay. */
export function finalizeCompetition<Value, Plan extends RenderPlan = RenderPlan>(
  request: CompetitionRequest<Value, Plan>,
  state: CompetitionFinalState<Plan>,
): CompetitionResult<Value, Plan> {
  return reduceCompetition(request, state);
}
/** All collectors feed this one tail; no collector is allowed to choose a local winner. */
function reduceCompetition<Value, Plan extends RenderPlan>(
  request: CompetitionRequest<Value, Plan>,
  state: CompetitionFinalState<Plan>,
): CompetitionResult<Value, Plan> {
  const { plans, context, attempts, candidates, completeObjective } = state;
  const { authority, registry, readValue, equalValues } = request;
  const stats = aggregate(attempts);
  const observedAttempts = () =>
    !request.finalize
      ? attempts
      : attempts.map((attempt) => {
          if (attempt.found.status !== 'proved') return attempt;
          const { completedGoals: _completedGoals, ...found } = attempt.found;
          return { ...attempt, found };
        });
  let proved = attempts.filter((attempt): attempt is ProvedAttempt<Plan> => attempt.found.status === 'proved');
  const finalized = new Map<ProvedAttempt<Plan>, unknown>();
  const rejected: { plan: string; root: EvidenceRef; error: string; data?: unknown }[] = [];
  if (request.finalize)
    proved = proved.flatMap((attempt) =>
      (attempt.found.completedGoals ?? [attempt.found]).map((goal) => ({ ...attempt, found: { ...attempt.found, ...goal } })),
    );
  if (!proved.length)
    return {
      status: 'not-found',
      reason:
        candidates.capHit || stats.caps.length || attempts.some(({ execution }) => execution?.planning?.capHit)
          ? 'budget'
          : rejected.length
            ? 'presentation'
            : attempts.some((attempt) => attempt.found.status === 'not-found' && attempt.found.reason === 'presentation')
              ? 'presentation'
              : stats.pruned.length
                ? 'pruned'
                : 'closure-exhausted',
      attempts: observedAttempts(),
      stats,
      candidates,
    };
  const values = proved.map(({ id, found }) => {
    const plan = plans.find((item) => item.id === id)!;
    const root = rootClaim(found.proof);
    return root && plan.goal(root) ? readValue(plan, root) : null;
  });
  const agreedValue = values[0];
  if (agreedValue === null || values.some((value) => value === null || !equalValues(value, agreedValue)))
    return { status: 'invalid-input', reason: 'inconsistent-plans', attempts: observedAttempts(), stats, candidates };
  const poolOf = (
    attempts: readonly ProvedAttempt<Plan>[],
    rankOf?: (attempt: ProvedAttempt<Plan>) => NonNullable<CompetitionPool<Plan>['candidates'][number]['rank']>,
  ): CompetitionPool<Plan> =>
    Object.freeze({
      context,
      registry,
      authority,
      candidates: Object.freeze(
        attempts.map((attempt) => {
          const plan = plans.find((item) => item.id === attempt.id)!;
          return Object.freeze({
            plan,
            candidate: attempt.found.candidate,
            store: attempt.found.store,
            proof: attempt.found.proof,
            renderPlan: attempt.found.renderPlan,
            limits: attempt.allocatedLimits,
            ...(rankOf ? { rank: Object.freeze(rankOf(attempt)) } : {}),
            ...(request.finalize ? { finalize: () => request.finalize!(plan, attempt.found.proof, attempt.found.renderPlan) } : {}),
          });
        }),
      ),
    });
  const observeCandidates = request.observeCandidates;
  if (observeCandidates) observeCandidates(poolOf(proved));
  const retainedCount = proved.length;
  const unknownRules = [
    ...new Set(proved.flatMap((attempt) => attempt.found.proof.quality?.arithmetic.unknown ?? ['missing-arithmetic-ledger'])),
  ].sort();
  const signatures = new WeakMap<ReplayedProof, string>();
  const semantic = (attempt: ProvedAttempt<Plan>): string => {
    const proof = attempt.found.proof;
    let found = signatures.get(proof);
    if (found === undefined) {
      found = proofSemanticSignature(proof);
      signatures.set(proof, found);
    }
    return found;
  };
  // The operand ledger remains diagnostic until independent classroom-work bounds
  // validate its tradeoff against the established construction objective.
  const completeRanks = new Map(
    proved.map((attempt) => {
      const plan = plans.find((item) => item.id === attempt.id)!;
      return [attempt, completeObjective?.rank(plan, attempt.found.proof, registry)];
    }),
  );
  // A candidate the declared objective cannot rate is ineligible, with or without a formatter.
  const rated = proved.filter((attempt) => !objectiveRejection(completeRanks.get(attempt)));
  for (const attempt of proved) {
    const reason = objectiveRejection(completeRanks.get(attempt));
    if (reason) rejected.push({ plan: attempt.id, root: attempt.found.proof.root, error: reason });
  }
  const ineligibleCount = proved.length - rated.length;
  proved = rated;
  const eligibleCount = proved.length;
  if (!proved.length)
    return {
      status: 'not-found',
      reason: 'presentation',
      attempts: observedAttempts(),
      stats,
      candidates,
      finalizationRejected: rejected,
    };
  // Incomplete measurement is an explicit pool policy. Under `control-pool` one unpriced candidate (retained or omitted
  // by a retention limit) puts the whole pool on the control objective, so no objective scalar is compared with a
  // control one; under `measured-first` the objective's own tier orders the unpriced candidates last.
  const objective = completeObjective;
  const ledger = objective?.measurement?.();
  const unpricedRetained = proved.filter((attempt) => {
    const rank = completeRanks.get(attempt);
    return rank && 'cost' in rank && rank.measured === false;
  }).length;
  const controlFallback =
    objective?.incomplete === 'control-pool' &&
    (unpricedRetained > 0 || (ledger?.unmeasured ?? 0) > 0 || ledger?.historicalUnmeasured === true);
  const signatureOf = (attempt: ProvedAttempt<Plan>) => {
    const rank = completeRanks.get(attempt);
    return (!controlFallback && rank && 'signature' in rank ? rank.signature : undefined) ?? semantic(attempt);
  };
  const score = (attempt: ProvedAttempt<Plan>) => {
    const rank = completeRanks.get(attempt);
    return (
      (!controlFallback && rank && 'cost' in rank ? rank.cost : undefined) ?? attempt.found.proof.quality?.cost ?? attempt.found.proof.cost
    );
  };
  proved.sort(
    (a, b) =>
      compareProofRank(
        {
          cost: score(a),
          blocks: a.found.renderPlan.blocks.length,
          get signature() {
            return signatureOf(a);
          },
        },
        {
          cost: score(b),
          blocks: b.found.renderPlan.blocks.length,
          get signature() {
            return signatureOf(b);
          },
        },
      ) || compare(a.id, b.id),
  );
  activeRankedPoolObserver()?.(poolOf(proved, (attempt) => ({
    objective: completeObjective && !controlFallback ? completeObjective.id : 'checked-dag-quality-v1',
    cost: score(attempt), signature: signatureOf(attempt),
  })));
  let finalizationAttempts = 0;
  const incomplete: { plan: string; gaps: readonly string[] }[] = [];
  let publishedGaps: { plan: string; gaps: readonly string[] } | undefined;
  if (request.finalize) {
    let accepted: ProvedAttempt<Plan> | undefined,
      fallback: { readonly attempt: ProvedAttempt<Plan>; readonly value: unknown; readonly gaps: readonly string[] } | undefined;
    // These are complete checked scores, not extraction estimates. Once the first fully
    // formatted, complete proof succeeds, every later rank is dominated under the actual objective.
    // A proof whose printed argument is formatted but declared incomplete waits as the fallback.
    for (const attempt of proved) {
      finalizationAttempts++;
      const plan = plans.find((item) => item.id === attempt.id)!;
      try {
        const value = observePhase('final-formatting', () => request.finalize!(plan, attempt.found.proof, attempt.found.renderPlan));
        const gaps = request.gaps?.(value) ?? [];
        if (gaps.length) {
          fallback ??= { attempt, value, gaps };
          incomplete.push({ plan: attempt.id, gaps });
          continue;
        }
        finalized.set(attempt, value);
        observeProofEvent('first-finalized-proof');
        accepted = attempt;
        break;
      } catch (error) {
        rejected.push({
          plan: attempt.id,
          root: attempt.found.proof.root,
          error: String(error),
          data: error instanceof Error ? { ...error } : undefined,
        });
      }
    }
    if (!accepted && fallback) {
      publishedGaps = { plan: fallback.attempt.id, gaps: fallback.gaps };
      finalized.set(fallback.attempt, fallback.value);
      observeProofEvent('first-finalized-proof');
      accepted = fallback.attempt;
    }
    if (!accepted)
      return {
        status: 'not-found',
        reason: 'presentation',
        attempts: observedAttempts(),
        stats,
        candidates,
        finalizationRejected: rejected,
      };
    proved = [accepted];
  }
  const winner = proved[0];
  const { id, found, allocatedLimits } = winner;
  const plan = plans.find((item) => item.id === id)!;
  // Never reuse a search session's replay cache at this public certificate boundary.
  const checked = replayOrdinaryAcyclicProgram(plan.snapshot, found.candidate, found.store, registry, allocatedLimits, authority, {
    context,
    goalPolicy: plan.goalPolicy,
  });
  if (!checked.ok) {
    if (checked.kind === 'inconclusive')
      return {
        status: 'not-found',
        reason: 'budget',
        attempts: observedAttempts(),
        stats,
        candidates,
      };
    return { status: 'invalid-input', reason: 'replay', attempts: observedAttempts(), stats, candidates };
  }
  const root = rootClaim(checked.proof);
  const value = root && plan.goal(root) ? readValue(plan, root) : null;
  if (
    value === null ||
    !equalValues(value, agreedValue) ||
    checked.proof.cost !== found.proof.cost ||
    stableKey(checked.proof.quality) !== stableKey(found.proof.quality) ||
    found.renderPlan.cost !== checked.proof.cost
  )
    return { status: 'invalid-input', reason: 'replay', attempts: observedAttempts(), stats, candidates };
  let certificateProof = checked.proof;
  {
    // Presentation already consumed this complete topological program. Align its
    // retained certificate using freshly replayed records, never caller outputs.
    const current = new Map(checked.proof.applications.map((application) => [application.id, application]));
    const preceding = new Set<string>();
    const ordered = found.proof.applications.map((application) => {
      const original = current.get(application.id);
      if (
        !original ||
        stableKey(original) !== stableKey(application) ||
        preceding.has(original.id) ||
        original.premises.some((port) => !preceding.has(port.app))
      )
        return undefined;
      preceding.add(original.id);
      return original;
    });
    if (ordered.length !== current.size || ordered.some((application) => !application))
      return { status: 'invalid-input', reason: 'replay', attempts: observedAttempts(), stats, candidates };
    certificateProof = immutable({ ...checked.proof, applications: ordered as typeof checked.proof.applications });
  }
  if (request.finalize) observeProofEvent('final-selected-proof');
  return {
    status: 'proved',
    ...(request.finalize || completeObjective
      ? {
          ...(request.finalize ? { finalized: finalized.get(winner) } : {}),
          selection: {
            manifest: 'completed-proof-selection-v2' as const,
            mode: completeObjective && !controlFallback ? ('teaching' as const) : ('base' as const),
            objective: completeObjective && !controlFallback ? completeObjective.id : 'checked-dag-quality-v1',
            arithmeticRole: completeObjective && !controlFallback ? ('objective' as const) : ('diagnostic' as const),
            ...(objective
              ? {
                  measurement: {
                    objective: objective.id,
                    policy: objective.incomplete ?? 'complete-ratings',
                    ranking: controlFallback
                      ? ('control-fallback' as const)
                      : unpricedRetained
                        ? ('measured-first' as const)
                        : ('objective' as const),
                    rated: ledger?.rated ?? proved.length,
                    measured: ledger?.measured ?? proved.length - unpricedRetained,
                    unmeasured: ledger?.unmeasured ?? unpricedRetained,
                    unknown: ledger?.unknown ?? [],
                    ...(ledger?.historicalUnmeasured
                      ? { historicalUnmeasured: true, historicalUnknown: ledger.historicalUnknown ?? [] }
                      : {}),
                  },
                }
              : {}),
            unknownRules,
            retained: retainedCount,
            ineligible: ineligibleCount,
            ...(request.finalize
              ? {
                  finalization: {
                    attempted: finalizationAttempts,
                    deferred: eligibleCount - finalizationAttempts,
                    ...(incomplete.length ? { incomplete } : {}),
                    ...(publishedGaps ? { published: publishedGaps } : {}),
                  },
                }
              : {}),
            omitted: attempts.reduce(
              (sum, attempt) => sum + (attempt.found.status === 'proved' ? (attempt.found.goalCollection?.omitted ?? 0) : 0),
              0,
            ),
            rejected,
            scores: proved.map((attempt) => ({
              plan: attempt.id,
              root: attempt.found.proof.root,
              base: attempt.found.proof.quality?.cost ?? attempt.found.proof.cost,
              arithmetic: attempt.found.proof.quality?.arithmetic.work ?? 0,
              score: score(attempt),
            })),
            score: score(winner),
            winner: checked.proof.root,
          },
        }
      : {}),
    planId: id,
    snapshot: plan.snapshot,
    candidate: found.candidate,
    store: found.store,
    proof: certificateProof,
    renderPlan: found.renderPlan,
    value,
    attempts: observedAttempts(),
    stats,
    candidates,
    search:
      candidates.capHit || stats.caps.length || stats.pruned.length || attempts.some(({ execution }) => execution?.planning?.capHit)
        ? 'bounded'
        : 'exhausted',
  };
}
