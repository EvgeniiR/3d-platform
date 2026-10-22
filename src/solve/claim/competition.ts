import { observePhase, observeProofEvent } from '../observation';
/** Bounded competition between independently prepared immutable proof plans. */
import { compare, stableKey } from './identity';
import {
  collectFiniteCompetition,
  createFiniteCompetitionState,
  failedFiniteCompetition,
  finiteInterruption,
  finiteReplayInterruption,
  memoizeFiniteObjective,
  resolveFiniteObjective,
  sealFinitePlans,
  type FiniteCompetitionCompletion,
  type FiniteCompetitionManifest,
  type FiniteCompetitionState,
} from './finiteCompetition';
import { proofContext } from './policy';
import { compareProofRank, objectiveRejection } from './ranking';
import { replay, searchLimits } from './replay';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import { search } from './search';
import { enrolledObjective, type TeachingDomain } from './teachingEnrollment';
import type { TeachingObjectiveSetup } from './teachingObjective';
import type { TeachingWeights } from './teachingQuality';
import { createRuleCheckMemo } from './ruleCheckMemo';
import { proofSemanticSignature } from './proofQuality';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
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
export interface CompetitionPool {
  readonly context: ProofContext;
  readonly registry: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly candidates: readonly {
    readonly plan: CompetitionPlan;
    readonly candidate: Candidate;
    readonly store: ApplicationStore;
    readonly proof: ReplayedProof;
    readonly renderPlan: SchoolRenderPlan;
    readonly limits: SearchLimits;
    readonly finalize?: () => unknown;
  }[];
}
export type CompetitionEngine = 'compact' | 'inference';
export interface CompetitionRequest<Value, Presentation extends SchoolContinuationPolicy | undefined = undefined> {
  /** Engineering comparison only. Absent preserves each domain's existing engine and archive policy. */
  readonly engine?: CompetitionEngine;
  /** Opt-in exhaustive admission over a frozen declared plan/graph language; ordinary dispatch is unchanged. */
  readonly finite?: FiniteCompetitionManifest;
  /** Explicit engineering harness observer; absent in the production SolveInput path. */
  readonly observeCandidates?: (pool: CompetitionPool) => void;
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
  readonly finalize?: (plan: CompetitionPlan, proof: ReplayedProof, renderPlan: SchoolRenderPlan) => unknown;
  /**
   * The content gaps of a formatted candidate (see `DerivationGap`): any rival without gaps is preferred, otherwise the
   * first formatted candidate is published and its gaps are recorded in the selection diagnostics.
   */
  readonly gaps?: (finalized: unknown) => readonly string[];
}
interface CompetitionAttempt<Plan extends SchoolRenderPlan = RenderPlan> {
  readonly id: string;
  readonly allocatedLimits: SearchLimits;
  readonly searchClass?: string;
  readonly searchApproach?: string;
  readonly searchPriority?: number;
  readonly execution?: SearchExecution;
  readonly found: SearchResult<Plan>;
}
export interface CompetitionCertificate<Value, Plan extends SchoolRenderPlan = RenderPlan> {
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
export type CompetitionResult<Value, Plan extends SchoolRenderPlan = RenderPlan> = {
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
type ProvedAttempt = CompetitionAttempt<SchoolRenderPlan> & {
  readonly found: Extract<SearchResult<SchoolRenderPlan>, { status: 'proved' }>;
};

/** Fair technique batches ensure many equivalent fans cannot hide a projection or a height proof. */
function techniqueSchedule(plans: readonly CompetitionPlan[]): CompetitionPlan[] {
  const classes = new Map<string, CompetitionPlan[]>();
  for (const plan of plans) {
    const key = plan.searchClass ?? 'unclassified';
    const batch = classes.get(key) ?? [];
    batch.push(plan);
    classes.set(key, batch);
  }
  const families = [...classes]
    .sort(([a], [b]) => compare(a, b))
    .map(([, batch]) => {
      const approaches = new Map<string, CompetitionPlan[]>();
      for (const plan of batch) {
        const key = plan.searchApproach ?? 'unclassified';
        const group = approaches.get(key) ?? [];
        group.push(plan);
        approaches.set(key, group);
      }
      return [...approaches.values()]
        .map((group) => group.sort((a, b) => (a.searchPriority ?? 0) - (b.searchPriority ?? 0) || compare(a.id, b.id)))
        .sort(
          (a, b) =>
            (a[0].searchPriority ?? 0) - (b[0].searchPriority ?? 0) || compare(a[0].searchApproach ?? '', b[0].searchApproach ?? ''),
        );
    });
  const result: CompetitionPlan[] = [];
  for (let depth = 0; result.length < plans.length; depth++) {
    const batches = families.map((groups) => groups.flatMap((group) => (group[depth] ? [group[depth]] : [])));
    const count = batches.reduce((sum, batch) => sum + batch.length, 0);
    for (let index = 0, added = 0; added < count; index++)
      for (const batch of batches)
        if (index < batch.length) {
          result.push(batch[index]);
          added++;
        }
  }
  return result;
}
function candidateSchedule(plans: readonly CompetitionPlan[]): CompetitionPlan[] {
  const scheduled = techniqueSchedule(plans);
  const lanes = new Map<string, { plan: CompetitionPlan; construction?: string }[]>();
  for (const plan of scheduled) {
    const technique = plan.searchClass ?? 'unclassified';
    const lane = lanes.get(technique) ?? [];
    lane.push({ plan, construction: plan.snapshot.section ? stableKey(plan.snapshot) : undefined });
    lanes.set(technique, lane);
  }
  const visited = new Map<string, Set<string>>();
  return scheduled.map((slot) => {
    const technique = slot.searchClass ?? 'unclassified',
      lane = lanes.get(technique)!;
    const seen = visited.get(technique) ?? new Set<string>();
    // Preserve the first opportunity of each technique. In its later slots, new admitted
    // constructions precede formula siblings, without displacing another technique's first proof.
    const fresh = lane.findIndex(({ construction }) => construction === undefined || !seen.has(construction));
    const [{ plan, construction }] = lane.splice(fresh < 0 ? 0 : fresh, 1);
    if (construction !== undefined) seen.add(construction);
    visited.set(technique, seen);
    return plan;
  });
}
function aggregate(attempts: readonly CompetitionAttempt<SchoolRenderPlan>[]): SearchStats {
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
function compatibleRules(plans: readonly CompetitionPlan[], registry: RuleRegistry): boolean {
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
  const { authority, registry, renderPolicy, readValue, equalValues } = request;
  const available = [...request.plans].sort((a, b) => compare(a.id, b.id));
  const candidateBudget = request.candidateBudget ?? DEFAULT_CANDIDATE_BUDGET;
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
    limits = searchLimits(auxiliaries === undefined ? otherLimits : { ...otherLimits, auxiliaries });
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
  // The one place an enrolled domain obtains its objective: from the plans, context and registry of this very competition.
  const declaredObjective =
    request.completeObjective ??
    (request.teaching
      ? enrolledObjective(
          request.teaching.domain,
          { context, registry, plans: available, incomplete: request.teaching.incomplete, admits: request.teaching.admits },
          request.teaching.weights,
        )
      : undefined);
  if (finite)
    resolveFiniteObjective(finite, request as CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>, declaredObjective);
  const completeObjective = finite ? memoizeFiniteObjective(declaredObjective) : declaredObjective;
  const scheduled = candidateSchedule(eligible);
  const plans = scheduled.slice(0, candidateBudget);
  const attempts: CompetitionAttempt<SchoolRenderPlan>[] = [];
  const remaining = { ...limits };
  const ruleCheckMemo = createRuleCheckMemo(registry, context);
  let retainedWorkspace: InferenceWorkspace | undefined;
  const classes = new Set(plans.map((plan) => plan.searchClass ?? 'unclassified')).size;
  // The schedule samples distinct approaches first. Reserve work by technique, rather
  // than dividing it by every approach signature: otherwise a broad inventory can
  // starve every closure. Later batches recycle unused work within the same envelope.
  const firstRound = Math.min(plans.length, Math.max(batchSize, classes));
  if (finite) {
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
  const stats = aggregate(attempts);
  const observedAttempts = () =>
    !request.finalize
      ? attempts
      : attempts.map((attempt) => {
          if (attempt.found.status !== 'proved') return attempt;
          const { completedGoals: _completedGoals, ...found } = attempt.found;
          return { ...attempt, found };
        });
  let proved = attempts.filter((attempt): attempt is ProvedAttempt => attempt.found.status === 'proved');
  const finalized = new Map<ProvedAttempt, unknown>();
  const rejected: { plan: string; root: EvidenceRef; error: string; data?: unknown }[] = [];
  if (request.finalize || finite)
    proved = proved.flatMap((attempt) =>
      (attempt.found.completedGoals ?? [attempt.found]).map((goal) => ({ ...attempt, found: { ...attempt.found, ...goal } })),
    );
  if (!proved.length)
    return {
      status: 'not-found',
      reason:
        candidates.capHit || stats.caps.length || finite?.stops.size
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
  const observeCandidates = request.observeCandidates ?? harnessObserver;
  if (observeCandidates)
    observeCandidates(
      Object.freeze({
        context,
        registry,
        authority,
        candidates: Object.freeze(
          proved.map((attempt) => {
            const plan = plans.find((item) => item.id === attempt.id)!;
            return Object.freeze({
              plan,
              candidate: attempt.found.candidate,
              store: attempt.found.store,
              proof: attempt.found.proof,
              renderPlan: attempt.found.renderPlan,
              limits: attempt.allocatedLimits,
              ...(request.finalize ? { finalize: () => request.finalize!(plan, attempt.found.proof, attempt.found.renderPlan) } : {}),
            });
          }),
        ),
      }),
    );
  const retainedCount = proved.length;
  const unknownRules = [
    ...new Set(proved.flatMap((attempt) => attempt.found.proof.quality?.arithmetic.unknown ?? ['missing-arithmetic-ledger'])),
  ].sort();
  const signatures = new WeakMap<ReplayedProof, string>();
  const semantic = (attempt: ProvedAttempt): string => {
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
  const controlFallback = objective?.incomplete === 'control-pool' && (unpricedRetained > 0 || (ledger?.unmeasured ?? 0) > 0);
  const signatureOf = (attempt: ProvedAttempt) => {
    const rank = completeRanks.get(attempt);
    return (!controlFallback && rank && 'signature' in rank ? rank.signature : undefined) ?? semantic(attempt);
  };
  const score = (attempt: ProvedAttempt) => {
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
  let finalizationAttempts = 0;
  const incomplete: { plan: string; gaps: readonly string[] }[] = [];
  let publishedGaps: { plan: string; gaps: readonly string[] } | undefined;
  if (request.finalize) {
    let accepted: ProvedAttempt | undefined,
      fallback: { readonly attempt: ProvedAttempt; readonly value: unknown; readonly gaps: readonly string[] } | undefined;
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
  const checked = replay(plan.snapshot, found.candidate, found.store, registry, allocatedLimits, authority, {
    context,
    goalPolicy: finalGoalPolicy,
  });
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
    proof: checked.proof,
    renderPlan: found.renderPlan,
    value,
    attempts: observedAttempts(),
    stats,
    candidates,
    search: candidates.capHit || stats.caps.length || stats.pruned.length ? 'bounded' : 'exhausted',
  };
}
