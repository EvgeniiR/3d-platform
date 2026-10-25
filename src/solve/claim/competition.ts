/** Bounded competition between independently prepared immutable proof plans. */
import { compare, stableKey } from './identity';
import { candidateSchedule, sectionInitialSlots } from './competitionSchedule';
import { aggregate, compatibleRules, createCompetitionObjective, finalizeCompetition } from './competitionPolicy';
import {
  collectFiniteCompetition,
  createFiniteCompetitionState,
  failedFiniteCompetition,
  memoizeFiniteObjective,
  resolveFiniteObjective,
  sealFinitePlans,
  type FiniteCompetitionCompletion,
  type FiniteCompetitionManifest,
  type FiniteCompetitionState,
} from './finiteCompetition';
import {
  activeCompetitionScope,
  competitionKey,
  scopedCandidateBudget,
  scopedLimits,
  scopedPlan,
  scopedPlanAllowed,
} from './competitionScope';
import { proofContext } from './policy';
import { replay, searchLimits } from './replay';
import { buildSchoolRenderPlan } from './render';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import { search } from './search';
import type { TeachingDomain } from './teachingEnrollment';
import type { TeachingObjectiveSetup } from './teachingObjective';
import type { TeachingWeights } from './teachingQuality';
import { createRuleCheckMemo } from './ruleCheckMemo';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type { GraphRenderPlan } from './renderGraphTypes';
import type {
  ApplicationStore,
  Candidate,
  EvidenceRef,
  Claim,
  Chapter,
  GoalProofPolicy,
  IncompleteMeasurementPolicy,
  ProofContext,
  ProofSnapshot,
  RenderPlan,
  RenderPolicy,
  ReplayedProof,
  RuleRegistry,
  SearchExecution,
  SearchLimits,
  SearchRequest,
  SearchResult,
  SearchStats,
  SourceAuthority,
} from './types';

/** Execution bounds, separate from plan admission and mathematical quality. */
const DEFAULT_CANDIDATE_BUDGET = 32;
const DEFAULT_CANDIDATE_BATCH_SIZE = 3;

export interface CandidateAccounting {
  readonly available: number;
  readonly attempted: number;
  /** Independent searches that returned a result, including bounded results. */
  readonly completed: number;
  readonly batchSize: number;
  readonly budget: number;
  readonly capHit: boolean;
  readonly unsearchedPlanIds: readonly string[];
  readonly curriculumExcludedPlanIds?: readonly string[];
  /** Only one closure is live; replay/formatting use separate existing certificate capacities. */
  readonly scheduling?: {
    readonly manifest: 'construction-first-slices-v1';
    readonly activeWorkspaceLimit: 1;
    readonly finalReplayOperations: number;
    readonly pendingFamilies: readonly { readonly snapshot: string; readonly reason: 'candidate-budget' | 'resource-budget' }[];
  };
}

export interface CompetitionPlan {
  readonly planning?: SearchExecution['planning'];
  readonly id: string;
  /** Mandatory material for this argument family, independent of inferred topic. */
  readonly requiredChapters?: readonly Chapter[];
  /** Generic technique family for fair bounded enumeration, never a proof-quality preference. */
  readonly searchClass?: string;
  /** Finite enumeration estimate within its technique family; never mathematical quality. */
  readonly searchPriority?: number;
  /** Canonical dependency family within a technique; variants share its initial opportunity. */
  readonly searchApproach?: string;
  readonly snapshot: ProofSnapshot;
  /** Each independently printable argument may own its grouping; ranking still uses mathematical work. */
  readonly renderPolicy?: RenderPolicy;
  /** Focused proposers retain the full registry's checks, revision and cost metadata. */
  readonly rules: RuleRegistry;
  readonly goal: (claim: Claim) => boolean;
  readonly goalPolicy: GoalProofPolicy;
  /**
   * Adapter-validated opt-in for the named generic point-plane projection recipe only.
   * Four auxiliaries replace the default only when the request omits its auxiliary cap.
   * This is not evidence or an override of any other budget; adapters own recipe eligibility.
   */
  readonly auxiliaryAllowance?: 4;
  /**
   * Proposal budget sized to this plan's own recipe. It raises the equal share of the request's
   * proposal cap, never lowers it, and yields to a cap the request sets explicitly, so a larger
   * recipe does not take work from a smaller one. Never evidence; closure and archive capacities remain local to each plan.
   */
  readonly proposalAllowance?: number;
  /** Forwarded to the search: which producers of a fact it combines first. */
  readonly producers?: SearchRequest['producers'];
}
export interface ProofSelection {
  readonly manifest: 'completed-proof-selection-v2';
  readonly mode: 'base' | 'teaching';
  readonly objective?: string;
  readonly arithmeticRole: 'diagnostic' | 'objective';
  /** Present when a complete objective was declared: what it priced and how the pool was finally ranked. */
  readonly measurement?: {
    readonly objective: string;
    readonly policy: IncompleteMeasurementPolicy | 'complete-ratings';
    /** `control-fallback`: an unpriced candidate put the whole pool on the control objective. */
    readonly ranking: 'objective' | 'measured-first' | 'control-fallback';
    /** Every candidate the objective rated in this competition, including those a retention limit later omitted. */
    readonly rated: number;
    readonly measured: number;
    readonly unmeasured: number;
    readonly unknown: readonly string[];
  };
  readonly unknownRules: readonly string[];
  readonly retained: number;
  /** Retained candidates the declared objective withdrew at selection; their reasons are in `rejected`. */
  readonly ineligible: number;
  readonly finalization?: {
    readonly attempted: number;
    readonly deferred: number;
    /** Formatted candidates whose displayed argument omits part of itself; a complete rival is preferred to each. */
    readonly incomplete?: readonly { readonly plan: string; readonly gaps: readonly string[] }[];
    /** Set when no complete rival existed: the published argument still has these content gaps. */
    readonly published?: { readonly plan: string; readonly gaps: readonly string[] };
  };
  readonly omitted: number;
  readonly rejected: readonly { readonly plan: string; readonly root: EvidenceRef; readonly error: string; readonly data?: unknown }[];
  readonly scores: readonly {
    readonly plan: string;
    readonly root: EvidenceRef;
    readonly base: number;
    readonly arithmetic: number;
    readonly score: number;
  }[];
  readonly score: number;
  readonly winner: EvidenceRef;
}
/** Offline comparison only; a retained proof still needs full replay and its real final formatter. */
export interface CompetitionPool<Plan extends GraphRenderPlan<unknown> = SchoolRenderPlan> {
  readonly context: ProofContext;
  readonly registry: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly candidates: readonly {
    readonly plan: CompetitionPlan;
    readonly candidate: Candidate;
    readonly store: ApplicationStore;
    readonly proof: ReplayedProof;
    readonly renderPlan: Plan;
    readonly limits: SearchLimits;
    readonly finalize?: () => unknown;
  }[];
}
/**
 * A complete candidate proof of one plan carried as plain data. It holds no authority: a competition that is asked to
 * publish it replays it freshly against its own source, rules and goal policy first.
 */
export interface TransferredCandidate {
  readonly plan: string;
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly limits: SearchLimits;
}
export type CompetitionEngine = 'compact' | 'inference';
export interface CompetitionRequest<
  Value,
  Presentation extends SchoolContinuationPolicy | undefined = undefined,
  Plan extends GraphRenderPlan<unknown> = SchoolRenderPlan,
> {
  /** Engineering comparison only. Absent preserves each domain's existing engine and archive policy. */
  readonly engine?: CompetitionEngine;
  /** Opt-in exhaustive admission over a frozen declared plan/graph language; ordinary dispatch is unchanged. */
  readonly finite?: FiniteCompetitionManifest;
  /** Explicit engineering harness observer; absent in the production SolveInput path. */
  readonly observeCandidates?: (pool: CompetitionPool<Plan>) => void;
  /** A ready-made objective (engineering harnesses and tests); production adapters declare `teaching` instead. */
  readonly completeObjective?: SearchRequest['completeObjective'];
  /**
   * Enrollment in the shared teaching objective. The competition builds it from its own plans, context and registry; the
   * enrollment table (or an explicit `weights` override, null for control) decides whether the domain uses it.
   */
  readonly teaching?: {
    readonly domain: TeachingDomain;
    readonly weights?: TeachingWeights | null;
    readonly incomplete?: IncompleteMeasurementPolicy;
    readonly admits?: TeachingObjectiveSetup['admits'];
  };
  readonly schoolPresentation?: Presentation;
  /** Finite distinct semantic plans; their archives never mix and searched plans share one budget. */
  readonly plans: readonly CompetitionPlan[];
  /** Maximum independent searches, allocated in round-robin technique batches. */
  readonly candidateBudget?: number;
  /** Runtime scheduling only: recycle unspent work before admitting the next batch. */
  readonly candidateBatchSize?: number;
  readonly context: ProofContext;
  readonly authority: SourceAuthority;
  readonly registry: RuleRegistry;
  readonly renderPolicy: RenderPolicy;
  readonly limits?: Partial<SearchLimits>;
  /** Verify the requested target identity as well as reading its exact value. Null rejects it. */
  readonly readValue: (plan: CompetitionPlan, claim: Claim) => Value | null;
  readonly equalValues: (a: Value, b: Value) => boolean;
  /** The adapter owns final templates and validates the complete localized solution. */
  readonly finalize?: (plan: CompetitionPlan, proof: ReplayedProof, renderPlan: Plan) => unknown;
  /**
   * The content gaps of a formatted candidate (see `DerivationGap`): any rival without gaps is preferred, otherwise the
   * first formatted candidate is published and its gaps are recorded in the selection diagnostics.
   */
  readonly gaps?: (finalized: unknown) => readonly string[];
}
export interface CompetitionAttempt<Plan extends GraphRenderPlan<unknown> = RenderPlan> {
  readonly id: string;
  readonly allocatedLimits: SearchLimits;
  readonly searchClass?: string;
  readonly searchApproach?: string;
  readonly searchPriority?: number;
  readonly execution?: SearchExecution;
  readonly found: SearchResult<Plan>;
}
export interface CompetitionCertificate<Value, Plan extends GraphRenderPlan<unknown> = RenderPlan> {
  readonly candidates?: CandidateAccounting;
  readonly selection?: ProofSelection;
  readonly finalized?: unknown;
  readonly planId: string;
  readonly snapshot: ProofSnapshot;
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  /** Full public replay of the selected winner, independent of search-session caches. */
  readonly proof: ReplayedProof;
  readonly renderPlan: Plan;
  readonly value: Value;
  readonly attempts: readonly CompetitionAttempt<Plan>[];
  readonly stats: SearchStats;
  readonly search: 'exhausted' | 'bounded';
}
export type CompetitionResult<Value, Plan extends GraphRenderPlan<unknown> = RenderPlan> = {
  readonly completion?: FiniteCompetitionCompletion;
  readonly candidates?: CandidateAccounting;
  readonly finalizationRejected?: readonly {
    readonly plan: string;
    readonly root: EvidenceRef;
    readonly error: string;
    readonly data?: unknown;
  }[];
} & (
  | (CompetitionCertificate<Value, Plan> & { readonly status: 'proved' })
  | {
      readonly status: 'not-found';
      readonly reason: 'closure-exhausted' | 'budget' | 'pruned' | 'presentation';
      readonly attempts: readonly CompetitionAttempt<Plan>[];
      readonly stats: SearchStats;
    }
  | {
      readonly status: 'invalid-input';
      readonly reason: 'plans' | 'inconsistent-plans' | 'replay';
      readonly attempts: readonly CompetitionAttempt<Plan>[];
      readonly stats: SearchStats;
    }
);

/** Ordinary typed adapters do not request a continuation presentation. */
export function ordinaryRenderPlan(plan: SchoolRenderPlan): RenderPlan {
  if ('kind' in plan) throw Error('Unexpected continuation presentation');
  return plan;
}

/** The shared budget validator rejects any single limit above this value. */
const MAX_PROPOSAL_ALLOWANCE = 1_000_000;
// Facts and applications bound each isolated closure/archive, not computational work across rivals.
const ADDITIVE_LIMITS = ['proposals', 'combinations', 'expansions', 'goals'] as const;
/** Engineering seam for offline measurement: observes the candidate pool of every competition run inside `run`. */
let harnessObserver: ((pool: CompetitionPool) => void) | undefined;
export function observeCompetitions<T>(observer: (pool: CompetitionPool) => void, run: () => T): T {
  const outer = harnessObserver;
  harnessObserver = observer;
  try {
    return run();
  } finally {
    harnessObserver = outer;
  }
}

/** Fair bounded batches recycle actual unspent work; the winner receives an independent replay. */
export function compete<Value>(request: CompetitionRequest<Value>): CompetitionResult<Value>;
export function compete<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
): CompetitionResult<Value, SchoolRenderPlan>;
export function compete<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
): CompetitionResult<Value, SchoolRenderPlan> {
  let finite: FiniteCompetitionState | undefined;
  try {
    if (request.finite) finite = createFiniteCompetitionState(request as CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>);
  } catch (error) {
    return {
      status: 'invalid-input',
      reason: 'plans',
      attempts: [],
      stats: aggregate([]),
      completion: failedFiniteCompetition(request.finite!, String(error)),
    };
  }
  let result: CompetitionResult<Value, SchoolRenderPlan>;
  try {
    result = runCompetition(request, finite);
  } catch (error) {
    if (!finite) throw error;
    finite.stops.add(String(error));
    result = { status: 'invalid-input', reason: 'plans', attempts: [], stats: aggregate([]) };
  }
  if (!finite) return result;
  const completion = finite.finish(result);
  return {
    ...result,
    ...(result.status === 'proved' && completion.verdict !== 'exact-optimum-in-domain' ? { search: 'bounded' as const } : {}),
    completion,
  };
}

function runCompetition<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
  finite?: FiniteCompetitionState,
): CompetitionResult<Value, SchoolRenderPlan> {
  const { authority, registry, renderPolicy } = request;
  const scoped = activeCompetitionScope() ? competitionKey(request.plans) : '';
  const available = request.plans
    .filter((plan) => !scoped || scopedPlanAllowed(plan, scoped))
    .map((plan) => (scoped ? scopedPlan(plan, scoped) : plan))
    .sort((a, b) => compare(a.id, b.id));
  const candidateBudget = scopedCandidateBudget(request.candidateBudget ?? DEFAULT_CANDIDATE_BUDGET);
  const batchSize = request.candidateBatchSize ?? DEFAULT_CANDIDATE_BATCH_SIZE;
  const invalidPlans = (): CompetitionResult<Value, SchoolRenderPlan> => ({
    status: 'invalid-input',
    reason: 'plans',
    attempts: [],
    stats: aggregate([]),
  });
  if (
    (request.engine !== undefined && request.engine !== 'compact' && request.engine !== 'inference') ||
    !available.length ||
    !Number.isSafeInteger(candidateBudget) ||
    candidateBudget < 0 ||
    candidateBudget > MAX_PROPOSAL_ALLOWANCE ||
    !Number.isSafeInteger(batchSize) ||
    batchSize <= 0 ||
    batchSize > MAX_PROPOSAL_ALLOWANCE ||
    available.some(
      (plan) =>
        !plan.id.trim() ||
        (plan.searchClass !== undefined && !plan.searchClass.trim()) ||
        (plan.searchApproach !== undefined && !plan.searchApproach.trim()) ||
        (plan.searchPriority !== undefined && !Number.isFinite(plan.searchPriority)) ||
        (plan.auxiliaryAllowance !== undefined && plan.auxiliaryAllowance !== 4),
    ) ||
    available.some((plan) => plan.snapshot.section && plan.auxiliaryAllowance !== undefined) ||
    available.some(
      (plan) =>
        plan.proposalAllowance !== undefined &&
        (!Number.isSafeInteger(plan.proposalAllowance) || plan.proposalAllowance < 0 || plan.proposalAllowance > MAX_PROPOSAL_ALLOWANCE),
    ) ||
    new Set(available.map((plan) => plan.id)).size !== available.length ||
    !compatibleRules(available, registry)
  )
    return invalidPlans();
  let limits: SearchLimits;
  let context: ProofContext;
  try {
    const { auxiliaries, ...otherLimits } = request.limits ?? {};
    limits = scopedLimits(searchLimits(auxiliaries === undefined ? otherLimits : { ...otherLimits, auxiliaries }));
    context = proofContext(request.context);
  } catch {
    return invalidPlans();
  }
  const eligible = available.filter(
    (plan) => !context.curriculum || (plan.requiredChapters ?? []).every((chapter) => context.curriculum!.chapters.includes(chapter)),
  );
  const curriculumExcludedPlanIds = available.filter((plan) => !eligible.includes(plan)).map((plan) => plan.id);
  if (finite)
    for (const id of curriculumExcludedPlanIds) finite.plans.set(id, { structural: 'curriculum-excluded', checked: 'curriculum-excluded' });
  if (finite) {
    try {
      finite.assertUnchanged = sealFinitePlans(
        request as CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
        available,
        context,
        finite.manifest,
      );
      finite.assertUnchanged();
    } catch (error) {
      finite.stops.add(String(error));
      return invalidPlans();
    }
  }
  // A scope that publishes a transferred candidate searches no competition: the one it names replays that candidate.
  const scope = activeCompetitionScope();
  const injection = !finite && scoped && scope?.inject ? (scope.inject(scoped) ?? null) : undefined;
  if (injection === null || (injection && !eligible.some((plan) => plan.id === injection.plan))) return invalidPlans();
  const declaredObjective = createCompetitionObjective(request, available, context);
  if (finite)
    resolveFiniteObjective(finite, request as CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>, declaredObjective);
  const completeObjective = finite ? memoizeFiniteObjective(declaredObjective) : declaredObjective;
  const scheduled = candidateSchedule(eligible);
  const plans = injection ? eligible.filter((plan) => plan.id === injection.plan) : scheduled.slice(0, candidateBudget);
  const attempts: CompetitionAttempt<SchoolRenderPlan>[] = [];
  const remaining = { ...limits };
  const ruleCheckMemo = createRuleCheckMemo(registry, context);
  let retainedWorkspace: InferenceWorkspace | undefined;
  const classes = new Set(plans.map((plan) => plan.searchClass ?? 'unclassified')).size;
  // The schedule samples distinct approaches first. Reserve work by technique, rather
  // than dividing it by every approach signature: otherwise a broad inventory can
  // starve every closure. Later batches recycle unused work within the same envelope.
  // Size the initial section allocation from up to two available plans per active technique, inside the same wallet.
  // Only admitted plans within the caller's candidate budget contribute; canonical order and explicit batches stay authoritative.
  const initialSlots =
    request.engine === undefined &&
    request.candidateBatchSize === undefined &&
    (request.teaching?.domain === 'section' || request.teaching?.domain === 'section-kind') &&
    plans.every((plan) => !!plan.snapshot.section)
      ? sectionInitialSlots(plans)
      : classes;
  const firstRound = Math.min(plans.length, Math.max(batchSize, initialSlots));
  if (injection) {
    const plan = plans[0];
    try {
      const allocatedLimits = Object.freeze(searchLimits(injection.limits, plan.snapshot));
      const checked = replay(plan.snapshot, injection.candidate, injection.store, registry, allocatedLimits, authority, {
        context,
        goalPolicy: plan.goalPolicy,
      });
      if (!checked.ok) return { status: 'invalid-input', reason: 'replay', attempts: [], stats: aggregate([]) };
      attempts.push({
        id: plan.id,
        searchClass: plan.searchClass,
        searchApproach: plan.searchApproach,
        searchPriority: plan.searchPriority,
        allocatedLimits,
        found: {
          status: 'proved',
          renderPlan: buildSchoolRenderPlan(plan.snapshot, checked.proof, plan.rules, {
            policy: plan.renderPolicy ?? renderPolicy,
            schoolPresentation: request.schoolPresentation,
          }),
          candidate: injection.candidate,
          proof: checked.proof,
          store: injection.store,
          stats: { proposals: 0, combinations: 0, expansions: 0, goals: 0, applications: 0, facts: 0, discarded: 0, caps: [], pruned: [] },
          search: 'bounded',
        },
        execution: Object.freeze({ ruleIds: Object.freeze(plan.rules.map((rule) => rule.id)), producers: plan.producers ?? 'all' }),
      });
    } catch {
      return { status: 'invalid-input', reason: 'replay', attempts: [], stats: aggregate([]) };
    }
  } else if (finite) {
    attempts.push(
      ...collectFiniteCompetition(
        request as CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
        plans,
        limits,
        completeObjective,
        finite,
      ),
    );
  } else
    for (let start = 0; start < plans.length;) {
      if (attempts.length && ADDITIVE_LIMITS.some((key) => remaining[key] <= 0)) break;
      const end = Math.min(start + batchSize, start < firstRound ? firstRound : plans.length);
      const batch = plans.slice(start, end),
        pool = { ...remaining };
      const divisor = start < firstRound ? firstRound - start : batch.length;
      for (const [index, plan] of batch.entries()) {
        const allocatedLimits = { ...searchLimits(limits, plan.snapshot) };
        if (plan.snapshot.section) allocatedLimits.goalCorners = Math.min(limits.goalCorners, plan.snapshot.section.goalCorners.length);
        if (plan.auxiliaryAllowance === 4 && request.limits?.auxiliaries === undefined) allocatedLimits.auxiliaries = 4;
        for (const key of ADDITIVE_LIMITS)
          allocatedLimits[key] = Math.min(MAX_PROPOSAL_ALLOWANCE, Math.floor(pool[key] / divisor) + (index < pool[key] % divisor ? 1 : 0));
        if (plan.proposalAllowance !== undefined && request.limits?.proposals === undefined) {
          // Legacy recipe-sized default allowances remain explicit per-plan budget extensions;
          // an explicitly requested proposal quota never grows.
          const extension = Math.max(0, plan.proposalAllowance - allocatedLimits.proposals);
          remaining.proposals += extension;
          allocatedLimits.proposals += extension;
        }
        Object.freeze(allocatedLimits);
        // Default section searches retain their existing archive policy. Explicit engine comparisons
        // start each inference plan from its original source, without donating another plan's archive.
        const defaultInference = request.engine === undefined && !!plan.snapshot.section;
        if (!defaultInference || !retainedWorkspace?.matches(plan.snapshot, context, registry, authority)) retainedWorkspace = undefined;
        const workspace = defaultInference
          ? (retainedWorkspace ?? createInferenceWorkspace(plan.snapshot, context, registry, authority))
          : request.engine === 'inference'
            ? createInferenceWorkspace(plan.snapshot, context, registry, authority)
            : undefined;
        const found = search({
          workspace,
          ...(request.engine === undefined
            ? {
                retainWorkspace: (finished: InferenceWorkspace) => {
                  retainedWorkspace = finished;
                },
              }
            : {}),
          snapshot: plan.snapshot,
          rules: plan.rules,
          ruleCheckMemo,
          goal: plan.goal,
          completeObjective,
          planId: plan.id,
          goalPolicy: plan.goalPolicy,
          authority,
          context,
          ...(request.finalize ? { retainGoals: true } : {}),
          renderPolicy: plan.renderPolicy ?? renderPolicy,
          schoolPresentation: request.schoolPresentation,
          limits: allocatedLimits,
          producers: plan.producers,
        });
        attempts.push({
          id: plan.id,
          searchClass: plan.searchClass,
          searchApproach: plan.searchApproach,
          searchPriority: plan.searchPriority,
          allocatedLimits,
          found,
          execution: Object.freeze({
            ruleIds: Object.freeze(plan.rules.map((rule) => rule.id)),
            producers: plan.producers ?? 'all',
            ...(plan.planning ? { planning: plan.planning } : {}),
          }),
        });
        for (const key of ADDITIVE_LIMITS) remaining[key] = Math.max(0, remaining[key] - found.stats[key]);
      }
      start = end;
    }
  const candidates: CandidateAccounting = Object.freeze({
    scheduling: {
      manifest: 'construction-first-slices-v1' as const,
      activeWorkspaceLimit: 1 as const,
      finalReplayOperations: limits.replayOperations,
      pendingFamilies: [
        ...new Map(
          scheduled
            .slice(attempts.length)
            .filter(
              (plan) =>
                plan.snapshot.section &&
                !attempts.some((a) => stableKey(eligible.find((p) => p.id === a.id)!.snapshot) === stableKey(plan.snapshot)),
            )
            .map((plan) => [
              stableKey(plan.snapshot),
              {
                snapshot: plan.snapshot.id,
                reason: attempts.length < plans.length ? ('resource-budget' as const) : ('candidate-budget' as const),
              },
            ]),
        ).values(),
      ],
    },
    available: eligible.length,
    ...(curriculumExcludedPlanIds.length ? { curriculumExcludedPlanIds } : {}),
    attempted: attempts.length,
    completed: attempts.length,
    budget: candidateBudget,
    batchSize,
    capHit: attempts.length < eligible.length,
    unsearchedPlanIds: Object.freeze(scheduled.slice(attempts.length).map((plan) => plan.id)),
  });
  return finalizeCompetition(request, { plans, context, attempts, candidates, completeObjective, finite, observer: harnessObserver });
}
