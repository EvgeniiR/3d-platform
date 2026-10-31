/** Shared objective enrollment, global value agreement, ranking and publication for every collector. */
import { observePhase, observeProofEvent } from '../observation';
import { activeCompetitionScope, activePoolObserver, competitionIdentity } from './competitionScope';
import { compare, immutable, stableKey } from './identity';
import { finiteInterruption, finiteReplayInterruption } from './finiteCompetition';
import { compareProofRank, objectiveRejection } from './ranking';
import { replay, replayOrdinaryAcyclicProgram } from './replay';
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
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type { GraphRenderPlan } from './renderGraphTypes';
import type {
  Claim,
  CompleteProofObjective,
  EvidenceRef,
  ProofContext,
  ProofSnapshot,
  ReplayedProof,
  ReplayResult,
  SearchLimits,
  RuleRegistry,
  SearchResult,
  SearchStats,
} from './types';

interface CompetitionPolicyGuard {
  readonly stops: Set<string>;
  assertUnchanged(): void;
}
type ProvedAttempt<Plan extends GraphRenderPlan<unknown>> = CompetitionAttempt<Plan> & {
  readonly found: Extract<SearchResult<Plan>, { status: 'proved' }>;
};

/** Enrollment sees the complete declared inventory, never a page or a set of local winners. */
export function createCompetitionObjective<Value, Plan extends GraphRenderPlan<unknown> = SchoolRenderPlan>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined, Plan>,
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

export function aggregate<Plan extends GraphRenderPlan<unknown>>(attempts: readonly CompetitionAttempt<Plan>[]): SearchStats {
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

export interface CompetitionFinalState<Plan extends GraphRenderPlan<unknown> = SchoolRenderPlan> {
  readonly plans: readonly CompetitionPlan[];
  readonly context: ProofContext;
  readonly attempts: readonly CompetitionAttempt<Plan>[];
  readonly candidates: CandidateAccounting;
  readonly completeObjective?: CompleteProofObjective;
  readonly finite?: CompetitionPolicyGuard;
  readonly observer?: (pool: CompetitionPool<Plan>) => void;
}
/**
 * The owning native adapter authenticates its private source, query, candidate and publication before this callback.
 * The owning policy validates a current authenticated checked receipt or performs fresh original replay.
 * The callback's structural result alone issues no native/source authority.
 */
type CompetitionFinalCheck<Plan extends GraphRenderPlan<unknown>> = (input: {
  readonly plan: CompetitionPlan;
  readonly found: Extract<SearchResult<Plan>, { status: 'proved' }>;
  readonly limits: SearchLimits;
  readonly context: ProofContext;
}) => ReplayResult;
export interface CheckedCompetitionFinalState<Plan extends GraphRenderPlan<unknown>> extends CompetitionFinalState<Plan> {
  readonly completeObjective: CompleteProofObjective;
  readonly finite: CompetitionPolicyGuard;
  readonly finalCheck: CompetitionFinalCheck<Plan>;
}

/** Selection data only. The owning native adapter must reauthenticate its opaque source/query/publication before use. */
export type CheckedCompetitionSelection<Value, Plan extends GraphRenderPlan<unknown>> =
  | Exclude<CompetitionResult<Value, Plan>, { readonly status: 'proved' }>
  | (Omit<Extract<CompetitionResult<Value, Plan>, { readonly status: 'proved' }>, 'status'> & {
      readonly status: 'selected';
      readonly authority: 'owning-adapter-revalidation-required';
    });

/** Ordinary collectors retain their original school-language replay boundary. */
export function finalizeCompetition<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
  state: CompetitionFinalState,
): CompetitionResult<Value, SchoolRenderPlan> {
  const { plans, context, attempts, candidates, completeObjective, finite, observer } = state;
  // Explicit fields prevent an extra structural finalCheck property from replacing the legacy replay contract.
  return reduceCompetition(request, { plans, context, attempts, candidates, completeObjective, finite, observer });
}
/** Same selection policy for externally checked events; this function issues no native mathematical/publication authority. */
export function selectCheckedCompetition<Value, Plan extends GraphRenderPlan<unknown>>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined, Plan>,
  state: CheckedCompetitionFinalState<Plan>,
): CheckedCompetitionSelection<Value, Plan> {
  const data = (object: unknown, key: string): unknown => {
    if (!object || typeof object !== 'object') return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    return descriptor && 'value' in descriptor ? descriptor.value : undefined;
  };
  const finalCheck = data(state, 'finalCheck'),
    finite = data(state, 'finite'),
    objective = data(state, 'completeObjective');
  const assertCurrent = data(finite, 'assertUnchanged');
  if (
    typeof finalCheck !== 'function' ||
    typeof assertCurrent !== 'function' ||
    !(data(finite, 'stops') instanceof Set) ||
    typeof data(objective, 'rank') !== 'function' ||
    typeof data(objective, 'id') !== 'string'
  )
    throw Error('Checked selection requires explicit data ports for its guard, objective and final checker');
  const result = reduceCompetition(request, state);
  // Native selection remains current after value/equality callbacks and final proof observations as well.
  assertCurrent.call(finite);
  if (result.status !== 'proved') return result;
  const { status: _status, ...selected } = result;
  return { ...selected, status: 'selected', authority: 'owning-adapter-revalidation-required' };
}
/** All collectors feed this one tail; no collector is allowed to choose a local winner. */
function reduceCompetition<Value, Plan extends GraphRenderPlan<unknown>>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined, Plan>,
  state: CompetitionFinalState<Plan> & { readonly finalCheck?: CompetitionFinalCheck<Plan> },
): CompetitionResult<Value, Plan> {
  const { plans, context, attempts, candidates, completeObjective, finite, observer, finalCheck } = state;
  const { authority, registry, readValue, equalValues } = request;
  if (finalCheck && (!finite || !completeObjective)) throw Error('An explicit final checker requires a guard and complete objective');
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
  if (request.finalize || finite)
    proved = proved.flatMap((attempt) =>
      (attempt.found.completedGoals ?? [attempt.found]).map((goal) => ({ ...attempt, found: { ...attempt.found, ...goal } })),
    );
  if (!proved.length)
    return {
      status: 'not-found',
      reason:
        candidates.capHit || stats.caps.length || finite?.stops.size || attempts.some(({ execution }) => execution?.planning?.capHit)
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
  finite?.assertUnchanged();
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
  const observeCandidates = request.observeCandidates ?? observer;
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
  finite?.assertUnchanged();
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
  // The active scope sees the eligible candidates in final rank order, before any of them is finalized.
  const scope = activeCompetitionScope();
  const poolWatcher = activePoolObserver();
  if (scope?.collect || poolWatcher) {
    const pool = poolOf(proved, (attempt) => ({
      objective: !controlFallback && objective ? objective.id : 'base',
      cost: score(attempt),
      signature: signatureOf(attempt),
    })) as unknown as CompetitionPool;
    scope?.collect?.(pool, competitionIdentity(request));
    poolWatcher?.(pool, competitionIdentity(request));
  }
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
        finite?.assertUnchanged();
        const gaps = request.gaps?.(value) ?? [];
        finite?.assertUnchanged();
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
        if (finite) {
          if (finiteInterruption(error)) finite.stops.add(String(error));
          try {
            finite.assertUnchanged();
          } catch (changed) {
            finite.stops.add(String(changed));
          }
        }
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
  const finalGoalPolicy = finite
    ? {
        id: plan.goalPolicy.id,
        accept: (snapshot: ProofSnapshot, proof: ReplayedProof) => {
          try {
            return plan.goalPolicy.accept(snapshot, proof);
          } catch (error) {
            finite.stops.add(`final goal policy: ${String(error)}`);
            throw error;
          }
        },
      }
    : plan.goalPolicy;
  if (finalCheck) finite!.assertUnchanged();
  const checked = finalCheck
    ? finalCheck({ plan, found, limits: allocatedLimits, context })
    : (plan.proofLanguage === 'acyclic-program-v1' && !finite ? replayOrdinaryAcyclicProgram : replay)(
        plan.snapshot,
        found.candidate,
        found.store,
        registry,
        allocatedLimits,
        authority,
        {
          context,
          goalPolicy: finalGoalPolicy,
        },
      );
  if (!checked.ok) {
    if (finite && finiteReplayInterruption(checked.error)) finite.stops.add(`final replay: ${checked.error}`);
    return { status: 'invalid-input', reason: 'replay', attempts: observedAttempts(), stats, candidates };
  }
  finite?.assertUnchanged();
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
  if (plan.proofLanguage === 'acyclic-program-v1' && !finite) {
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
