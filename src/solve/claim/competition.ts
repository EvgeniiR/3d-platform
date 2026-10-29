/** Bounded competition between independently prepared immutable proof plans. */
import { compare, stableKey } from './identity';
import { candidateSchedule, sectionCandidateSchedule, sectionConstructionSlots } from './competitionSchedule';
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
  competitionIdentity,
  scopedCandidateBudget,
  scopedLimits,
  scopedPlan,
  scopedPlanAllowed,
} from './competitionScope';
import { proofContext } from './policy';
import { replay, searchLimits } from './replay';
import { buildSchoolRenderPlan } from './render';
import { createInferenceWorkspace, INFERENCE_MATERIALIZATION_LIMITS, type InferenceWorkspace } from './inferenceWorkspace';
import { createSearchJob, search } from './search';
import type { TeachingDomain } from './teachingEnrollment';
import type { TeachingObjectiveSetup } from './teachingObjective';
import type { TeachingWeights } from './teachingQuality';
import type { CheckedFragmentData } from './checkedFragments';
import { prepareCheckedContinuation, type PreparedCheckedContinuation } from './checkedFragmentWorkspace';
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
  readonly continuationRefusals?: readonly { readonly plan: string; readonly kind: 'invalid' | 'inconclusive'; readonly reason: string }[];
  readonly continuationPreparation?: {
    readonly limits: { readonly operations: number; readonly bytes: number };
    readonly used: { readonly operations: number; readonly bytes: number };
  };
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
    readonly deferredInitialPlanIds?: readonly string[];
    readonly pendingFamilies: readonly { readonly snapshot: string; readonly reason: 'candidate-budget' | 'resource-budget' }[];
  };
}

export interface CompetitionPlan {
  /** Ordinary incremental route only; finite ancestor manifests retain their original language. */
  readonly proofLanguage?: 'acyclic-program-v1';
  /** Scheduling only: undeclared checker cooutputs may still complete this world. */
  readonly deferInitialSearch?: true;
  /** An open alternative program uses existing compact inference and defers concrete producer extraction to complete goals. */
  readonly language?: 'goal-graph';
  /** Untrusted checked-fragment transfers, freshly verified and imported before continuation discovery. */
  readonly continuation?: readonly CheckedFragmentData[];
  readonly continuationRules?: SearchRequest['continuationRules'];
  /** Rebuilds the owning family's goal and publication context after an authenticated construction union. */
  readonly adoptSnapshot?: (snapshot: ProofSnapshot) => Pick<CompetitionPlan, 'goalPolicy' | 'renderPolicy'>;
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
  /** Proposal provenance reserves a declared section program's first slice before its generated continuations; never proof authority. */
  readonly searchOrigin?: 'declared' | 'generated';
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
    readonly historicalUnmeasured?: boolean;
    readonly historicalUnknown?: readonly string[];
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
/** Retained candidates for exploration and comparisons; adopting a transfer still needs fresh replay and its real formatter. */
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
    /** The actual final pool regime and unchanged complete-proof ordering, never a presentation estimate. */
    readonly rank?: CompetitionWitnessRank;
    readonly finalize?: () => unknown;
  }[];
}
export interface CompetitionWitnessRank {
  readonly objective: string;
  readonly cost: number;
  readonly signature: string;
}
/**
 * A complete candidate proof of one plan carried as plain data. It holds no authority: a competition that is asked to
 * publish it replays it freshly against its own source, rules and goal policy first.
 */
export interface TransferredCandidate {
  /** Untrusted effective construction context; the receiving family freshly validates and adopts its union. */
  readonly snapshot?: ProofSnapshot;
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
  /** Stable family/question namespace when the admitted plan inventory grows; never proof authority. */
  readonly identity?: string;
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
  const scoped = activeCompetitionScope() ? competitionIdentity(request) : '';
  let available = request.plans
    .filter((plan) => !scoped || scopedPlanAllowed(plan, scoped))
    .map((plan) => (scoped ? scopedPlan(plan, scoped) : plan))
    .sort((a, b) => compare(a.id, b.id));
  const candidateBudget = activeCompetitionScope()?.session
    ? available.length
    : scopedCandidateBudget(request.candidateBudget ?? DEFAULT_CANDIDATE_BUDGET);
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
        (plan.searchOrigin !== undefined && plan.searchOrigin !== 'declared' && plan.searchOrigin !== 'generated') ||
        (plan.searchPriority !== undefined && !Number.isFinite(plan.searchPriority)) ||
        (plan.deferInitialSearch !== undefined && plan.deferInitialSearch !== true) ||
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
  let eligible = available.filter(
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
  let injection: TransferredCandidate | null | undefined = !finite && scoped && scope?.inject ? (scope.inject(scoped) ?? null) : undefined;
  scope?.declaredPlans?.(
    scoped,
    eligible.map((plan) => plan.id),
  );
  const injectedPlan = injection?.plan;
  if (injection === null || (injection && !eligible.some((plan) => plan.id === injectedPlan))) return invalidPlans();
  const continuations = new Map<string, PreparedCheckedContinuation>();
  const continuationExecution = new Map<string, NonNullable<SearchExecution['continuation']>>();
  const continuationRefusals: { plan: string; kind: 'invalid' | 'inconclusive'; reason: string }[] = [];
  let preparationOperations = limits.replayOperations,
    preparationBytes = INFERENCE_MATERIALIZATION_LIMITS.encodedBytes;
  const preparedBySnapshot = new WeakMap<
    ProofSnapshot,
    WeakMap<readonly CheckedFragmentData[], Extract<ReturnType<typeof prepareCheckedContinuation>, { ok: true }>>
  >();
  const constructionScheduling =
    !finite &&
    request.engine === undefined &&
    request.candidateBatchSize === undefined &&
    (request.teaching?.domain === 'section' || request.teaching?.domain === 'section-kind') &&
    eligible.every((plan) => !!plan.snapshot.section);
  const deferInitial = !finite && !constructionScheduling && request.engine === undefined && request.candidateBatchSize === undefined;
  const schedule = (entries: readonly CompetitionPlan[]) => {
    if (activeCompetitionScope()?.guidance === false) return [...entries].sort((a, b) => compare(a.id, b.id));
    const ordered = constructionScheduling ? sectionCandidateSchedule(entries) : candidateSchedule(entries);
    return deferInitial
      ? [...ordered.filter((plan) => !plan.deferInitialSearch), ...ordered.filter((plan) => plan.deferInitialSearch)]
      : ordered;
  };
  // Authenticate only the same finite set of plans the competition can search; an invalid rival does not abort its peers.
  const toPrepare = injection ? eligible.filter((plan) => plan.id === injectedPlan) : schedule(eligible).slice(0, candidateBudget);
  const replacements = new Map<string, CompetitionPlan>();
  for (const plan of toPrepare) {
    const transferred: readonly CheckedFragmentData[] | undefined =
      injection?.snapshot && injection.snapshot.id !== plan.snapshot.id
        ? [{ snapshot: injection.snapshot, context, outputs: [injection.candidate.root], applications: Object.values(injection.store) }]
        : undefined;
    const continuation: readonly CheckedFragmentData[] | undefined = transferred ?? plan.continuation;
    if (!continuation?.length) continue;
    if (!injection && (finite || request.engine === 'compact')) {
      const reason = 'Checked fragment discovery requires the ordinary inference continuation path';
      continuationRefusals.push({ plan: plan.id, kind: 'invalid', reason });
      finite?.stops.add(reason);
      continue;
    }
    let cached = preparedBySnapshot.get(plan.snapshot);
    let checked: Extract<ReturnType<typeof prepareCheckedContinuation>, { ok: true }> | undefined = cached?.get(continuation);
    const reused = Boolean(checked);
    if (!checked) {
      // One shared preparation wallet includes rejected work; it is not a fresh replay allowance per rival.
      let bytes: number;
      try {
        bytes = 2 * stableKey(continuation).length;
      } catch {
        continuationRefusals.push({ plan: plan.id, kind: 'invalid', reason: 'Invalid fragment preparation data' });
        continue;
      }
      if (preparationOperations <= 0 || bytes > preparationBytes) {
        if (bytes > preparationBytes) preparationBytes = 0;
        continuationRefusals.push({ plan: plan.id, kind: 'inconclusive', reason: 'Shared fragment preparation budget' });
        continue;
      }
      preparationBytes -= bytes;
      const preparationLimits = { ...limits, replayOperations: preparationOperations };
      if (plan.auxiliaryAllowance === 4 && request.limits?.auxiliaries === undefined) preparationLimits.auxiliaries = 4;
      const prepared = prepareCheckedContinuation(
        { snapshot: plan.snapshot, context, rules: registry, authority, limits: preparationLimits },
        continuation,
      );
      preparationOperations = Math.max(0, preparationOperations - prepared.stats.operations);
      if (!prepared.ok) {
        continuationRefusals.push({ plan: plan.id, kind: prepared.kind, reason: prepared.error });
        continue;
      }
      const retainedBytes = 2 * stableKey(prepared.data).length;
      const additional = Math.max(0, retainedBytes - bytes);
      if (additional > preparationBytes) {
        preparationBytes = 0;
        continuationRefusals.push({ plan: plan.id, kind: 'inconclusive', reason: 'Shared fragment preparation byte budget' });
        continue;
      }
      preparationBytes -= additional;
      checked = prepared;
      if (!cached) preparedBySnapshot.set(plan.snapshot, (cached = new WeakMap()));
      cached.set(continuation, checked);
    }
    try {
      const union = checked.snapshot.id !== plan.snapshot.id;
      if (union && !plan.adoptSnapshot) throw Error('Fragment construction union requires family enrollment');
      const adopted = union
        ? plan.adoptSnapshot!(checked.snapshot)
        : { goalPolicy: request.plans.find((original) => original.id === plan.id)!.goalPolicy };
      const rules = plan.continuationRules?.(checked.snapshot, checked.demands) ?? plan.rules;
      const effective = { ...plan, ...adopted, snapshot: checked.snapshot, rules };
      replacements.set(plan.id, scoped ? scopedPlan(effective, scoped, checked.rebindings) : effective);
      continuations.set(plan.id, checked.continuation);
      continuationExecution.set(plan.id, {
        manifest: 'checked-fragment-continuation-v1',
        outputs: checked.data.outputs.length,
        preparation: reused ? { operations: 0, applications: 0, orderedRoles: 0, fullOutputs: 0 } : checked.stats,
      });
      if (transferred && injection) {
        injection = {
          ...injection,
          snapshot: checked.snapshot,
          candidate: { root: checked.data.outputs[0], applications: checked.data.applications.map((app) => app.id) },
          store: Object.fromEntries(checked.data.applications.map((app) => [app.id, app])),
        };
      }
    } catch (error) {
      continuationRefusals.push({
        plan: plan.id,
        kind: 'invalid',
        reason: error instanceof Error ? error.message : 'Invalid continuation context',
      });
    }
  }
  const refused = new Set(continuationRefusals.map((item) => item.plan));
  available = available.filter((plan) => !refused.has(plan.id)).map((plan) => replacements.get(plan.id) ?? plan);
  eligible = eligible.filter((plan) => !refused.has(plan.id)).map((plan) => replacements.get(plan.id) ?? plan);
  const declaredObjective = createCompetitionObjective(request, available, context);
  if (finite)
    resolveFiniteObjective(finite, request as CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>, declaredObjective);
  const completeObjective = finite ? memoizeFiniteObjective(declaredObjective) : declaredObjective;
  const scheduled = schedule(eligible);
  // A refused lane must not promote an unprepared continuation from beyond the original bounded schedule.
  const plans = toPrepare.filter((plan) => !refused.has(plan.id)).map((plan) => replacements.get(plan.id) ?? plan);
  const attempts: CompetitionAttempt<SchoolRenderPlan>[] = [];
  const completedSessionPlans = new Set<string>();
  const remaining = { ...limits };
  const ruleCheckMemo = createRuleCheckMemo(registry, context);
  let retainedWorkspace: InferenceWorkspace | undefined;
  const initiallySupported = deferInitial ? plans.filter((plan) => !plan.deferInitialSearch) : plans;
  const initialPlans = initiallySupported.length ? initiallySupported : plans;
  const classes = new Set(initialPlans.map((plan) => plan.searchClass ?? 'unclassified')).size;
  // Boundary construction families share the initial tranche; terminal techniques rotate inside each family.
  // This spends the same wallet and retains the existing technique breadth ceiling. Explicit experiments keep their batches.
  const initialSlots = constructionScheduling ? sectionConstructionSlots(plans) : classes;
  // Open programs spend the initial wallet on distinct mathematical techniques. A formula
  // sibling must not reduce each technique's first allowance merely to fill a legacy batch;
  // a pair of rival construction worlds still receives its initial opportunity.
  const openPrograms = !finite && request.candidateBatchSize === undefined && initialPlans.every((plan) => plan.language === 'goal-graph');
  const firstRound = Math.min(initialPlans.length, openPrograms ? Math.max(2, initialSlots) : Math.max(batchSize, initialSlots));
  if (injection) {
    const plan = plans[0];
    if (!plan) return invalidPlans();
    try {
      const transferredLimits = searchLimits(injection.limits, plan.snapshot);
      const allocatedLimits = Object.freeze({
        ...transferredLimits,
        auxiliaries: Math.min(
          transferredLimits.auxiliaries,
          plan.auxiliaryAllowance === 4 && request.limits?.auxiliaries === undefined ? 4 : limits.auxiliaries,
        ),
        goalCorners: Math.min(transferredLimits.goalCorners, limits.goalCorners),
        depth: Math.min(transferredLimits.depth, limits.depth),
      });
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
          renderPlan: buildSchoolRenderPlan(plan.snapshot, checked.proof, registry, {
            policy: plan.renderPolicy ?? renderPolicy,
            schoolPresentation: request.schoolPresentation,
          }),
          candidate: injection.candidate,
          proof: checked.proof,
          store: injection.store,
          stats: { proposals: 0, combinations: 0, expansions: 0, goals: 0, applications: 0, facts: 0, discarded: 0, caps: [], pruned: [] },
          search: 'bounded',
        },
        execution: Object.freeze({
          ruleIds: Object.freeze(plan.rules.map((rule) => rule.id)),
          producers: plan.producers ?? 'all',
          ...(continuationExecution.has(plan.id) ? { continuation: continuationExecution.get(plan.id) } : {}),
        }),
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
      if (!activeCompetitionScope()?.session && attempts.length && ADDITIVE_LIMITS.some((key) => remaining[key] <= 0)) break;
      const end = Math.min(start + batchSize, start < firstRound ? firstRound : plans.length);
      const batch = plans.slice(start, end),
        pool = { ...remaining };
      const divisor = start < firstRound ? firstRound - start : batch.length;
      for (const [index, plan] of batch.entries()) {
        const allocatedLimits = { ...searchLimits(limits, plan.snapshot) };
        if (plan.snapshot.section) allocatedLimits.goalCorners = Math.min(limits.goalCorners, plan.snapshot.section.goalCorners.length);
        if (plan.auxiliaryAllowance === 4 && request.limits?.auxiliaries === undefined) allocatedLimits.auxiliaries = 4;
        for (const key of ADDITIVE_LIMITS)
          if (!activeCompetitionScope()?.session)
            allocatedLimits[key] = Math.min(
              MAX_PROPOSAL_ALLOWANCE,
              Math.floor(pool[key] / divisor) + (index < pool[key] % divisor ? 1 : 0),
            );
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
        const reuseInference = request.engine === undefined && !!plan.snapshot.section;
        const defaultInference = request.engine === undefined && (reuseInference || plan.language === 'goal-graph');
        if (continuations.has(plan.id) || !reuseInference || !retainedWorkspace?.matches(plan.snapshot, context, registry, authority))
          retainedWorkspace = undefined;
        const makeWorkspace = () =>
          defaultInference
            ? (retainedWorkspace ?? createInferenceWorkspace(plan.snapshot, context, registry, authority))
            : request.engine === 'inference' || continuations.has(plan.id)
              ? createInferenceWorkspace(plan.snapshot, context, registry, authority)
              : undefined;
        const workspace = activeCompetitionScope()?.session ? undefined : makeWorkspace();
        let found: SearchResult<SchoolRenderPlan>;
        try {
          const searchRequest = {
            ...(activeCompetitionScope()?.session
              ? { prolongedWork: true as const, onResidentCapacity: () => activeCompetitionScope()?.session?.pauseForCapacity() }
              : {}),
            workspace,
            ...(continuations.has(plan.id) ? { preparedContinuation: continuations.get(plan.id) } : {}),
            ...(reuseInference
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
          };
          const session = activeCompetitionScope()?.session;
          if (session) {
            const key = stableKey([
              competitionIdentity(request),
              request.context,
              plan.id,
              plan.snapshot,
              allocatedLimits,
              plan.goalPolicy.id,
              plan.renderPolicy?.id,
              plan.rules.map((rule) => [
                rule.id,
                rule.revision,
                rule.discovery?.kind === 'finite-demands' ? rule.discovery.demands : undefined,
              ]),
            ]);
            const resumed = session.advance(key, function* () {
              const job = createSearchJob({
                ...searchRequest,
                workspace: makeWorkspace(),
                publicationClass: (goal) => {
                  try {
                    const printed = request.finalize?.(plan, goal.proof, goal.renderPlan);
                    return (request.gaps?.(printed)?.length ?? 0) ? 'incomplete' : 'complete';
                  } catch {
                    return 'rejected';
                  }
                },
              });
              for (;;) {
                const final = job.resume(1);
                if (final) return final;
                yield job.current?.();
              }
            });
            if (session.isComplete(key)) completedSessionPlans.add(plan.id);
            if (!resumed) continue;
            found = resumed;
          } else found = search(searchRequest);
        } catch (error) {
          if (!continuations.has(plan.id) || !(error instanceof Error) || !error.message.startsWith('Invalid fragment continuation:'))
            throw error;
          const bounded = /capacity|budget/.test(error.message);
          continuationRefusals.push({ plan: plan.id, kind: bounded ? 'inconclusive' : 'invalid', reason: error.message });
          found = {
            status: 'not-found',
            reason: bounded ? 'budget' : 'pruned',
            store: {},
            stats: {
              proposals: 0,
              combinations: 0,
              expansions: 0,
              goals: 0,
              applications: 0,
              facts: 0,
              discarded: 0,
              caps: [],
              pruned: bounded ? [] : ['incompatible-producers'],
            },
          };
        }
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
            ...(continuationExecution.has(plan.id) ? { continuation: continuationExecution.get(plan.id) } : {}),
          }),
        });
        for (const key of ADDITIVE_LIMITS) remaining[key] = Math.max(0, remaining[key] - found.stats[key]);
      }
      start = end;
    }
  const candidates: CandidateAccounting = Object.freeze({
    ...(continuationRefusals.length ? { continuationRefusals: Object.freeze(continuationRefusals) } : {}),
    ...(continuations.size || continuationRefusals.length
      ? {
          continuationPreparation: {
            limits: { operations: limits.replayOperations, bytes: INFERENCE_MATERIALIZATION_LIMITS.encodedBytes },
            used: {
              operations: limits.replayOperations - preparationOperations,
              bytes: INFERENCE_MATERIALIZATION_LIMITS.encodedBytes - preparationBytes,
            },
          },
        }
      : {}),
    scheduling: {
      ...(deferInitial && eligible.some((plan) => plan.deferInitialSearch)
        ? { deferredInitialPlanIds: eligible.filter((plan) => plan.deferInitialSearch).map((plan) => plan.id) }
        : {}),
      manifest: 'construction-first-slices-v1' as const,
      activeWorkspaceLimit: 1 as const,
      finalReplayOperations: limits.replayOperations,
      pendingFamilies: [
        ...new Map(
          scheduled
            .filter((plan) => !attempts.some((attempt) => attempt.id === plan.id))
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
    completed: activeCompetitionScope()?.session ? completedSessionPlans.size : attempts.length,
    budget: candidateBudget,
    batchSize,
    capHit: attempts.length < eligible.length,
    unsearchedPlanIds: Object.freeze(
      scheduled.filter((plan) => !attempts.some((attempt) => attempt.id === plan.id)).map((plan) => plan.id),
    ),
  });
  const history = attempts.flatMap((attempt) => (attempt.found.objectiveObservation ? [attempt.found.objectiveObservation] : []));
  const historicalUnmeasured = history.some((entry) => entry.unmeasured);
  const historicalUnknown = [...new Set(history.flatMap((entry) => entry.unknown))].sort(compare);
  const finalObjective =
    completeObjective && historicalUnmeasured
      ? {
          ...completeObjective,
          measurement: () => ({
            ...(completeObjective.measurement?.() ?? { rated: 0, measured: 0, unmeasured: 0, rejected: 0, unknown: [] }),
            historicalUnmeasured,
            historicalUnknown,
          }),
        }
      : completeObjective;
  return finalizeCompetition(request, {
    plans,
    context,
    attempts,
    candidates,
    completeObjective: finalObjective,
    finite,
    observer: harnessObserver,
  });
}
