/** Bounded competition between independently prepared immutable proof plans. */
import { compare, stableKey } from './identity';
import { proofContext } from './policy';
import { compareProofRank } from './ranking';
import { replay, searchLimits } from './replay';
import { search } from './search';
import { proofSemanticSignature } from './proofQuality';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type {
  ApplicationStore,
  Candidate,
  Claim,
  GoalProofPolicy,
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
}

export interface CompetitionPlan {
  readonly id: string;
  /** Generic technique family for fair bounded enumeration, never a proof-quality preference. */
  readonly searchClass?: string;
  /** Finite enumeration estimate within its technique family; never mathematical quality. */
  readonly searchPriority?: number;
  /** Canonical dependency family within a technique; variants share its initial opportunity. */
  readonly searchApproach?: string;
  readonly snapshot: ProofSnapshot;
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
export interface CompetitionRequest<Value, Presentation extends SchoolContinuationPolicy | undefined = undefined> {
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
export type CompetitionResult<Value, Plan extends SchoolRenderPlan = RenderPlan> = { readonly candidates?: CandidateAccounting } & (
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

/** The shared budget validator rejects any single limit above this value. */
const MAX_PROPOSAL_ALLOWANCE = 1_000_000;
// Facts and applications bound each isolated closure/archive, not computational work across rivals.
const ADDITIVE_LIMITS = ['proposals', 'combinations', 'expansions', 'goals'] as const;
type ProvedAttempt = CompetitionAttempt<SchoolRenderPlan> & {
  readonly found: Extract<SearchResult<SchoolRenderPlan>, { status: 'proved' }>;
};

function signature({ found }: ProvedAttempt): string {
  return proofSemanticSignature(found.proof);
}
/** Fair technique batches ensure many equivalent fans cannot hide a projection or a height proof. */
function candidateSchedule(plans: readonly CompetitionPlan[]): CompetitionPlan[] {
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

/** Fair bounded batches recycle actual unspent work; the winner receives an independent replay. */
export function compete<Value>(request: CompetitionRequest<Value>): CompetitionResult<Value>;
export function compete<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
): CompetitionResult<Value, SchoolRenderPlan>;
export function compete<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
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
  const scheduled = candidateSchedule(available);
  const plans = scheduled.slice(0, candidateBudget);
  const attempts: CompetitionAttempt<SchoolRenderPlan>[] = [];
  const remaining = { ...limits };
  const classes = new Set(plans.map((plan) => plan.searchClass ?? 'unclassified')).size;
  // The schedule samples distinct approaches first. Reserve work by technique, rather
  // than dividing it by every approach signature: otherwise a broad inventory can
  // starve every closure. Later batches recycle unused work within the same envelope.
  const firstRound = Math.min(plans.length, Math.max(batchSize, classes));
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
      const found = search({
        snapshot: plan.snapshot,
        rules: plan.rules,
        goal: plan.goal,
        goalPolicy: plan.goalPolicy,
        authority,
        context,
        renderPolicy,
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
        execution: Object.freeze({ ruleIds: Object.freeze(plan.rules.map((rule) => rule.id)), producers: plan.producers ?? 'all' }),
      });
      for (const key of ADDITIVE_LIMITS) remaining[key] = Math.max(0, remaining[key] - found.stats[key]);
    }
    start = end;
  }
  const candidates: CandidateAccounting = Object.freeze({
    available: available.length,
    attempted: attempts.length,
    completed: attempts.length,
    budget: candidateBudget,
    batchSize,
    capHit: attempts.length < available.length,
    unsearchedPlanIds: Object.freeze(scheduled.slice(attempts.length).map((plan) => plan.id)),
  });
  const stats = aggregate(attempts);
  const proved = attempts.filter((attempt): attempt is ProvedAttempt => attempt.found.status === 'proved');
  if (!proved.length)
    return {
      status: 'not-found',
      reason:
        candidates.capHit || stats.caps.length
          ? 'budget'
          : attempts.some((attempt) => attempt.found.status === 'not-found' && attempt.found.reason === 'presentation')
            ? 'presentation'
            : stats.pruned.length
              ? 'pruned'
              : 'closure-exhausted',
      attempts,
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
    return { status: 'invalid-input', reason: 'inconsistent-plans', attempts, stats, candidates };
  proved.sort(
    (a, b) =>
      compareProofRank(
        {
          cost: a.found.proof.quality?.cost ?? a.found.proof.cost,
          blocks: a.found.renderPlan.blocks.length,
          get signature() {
            return signature(a);
          },
        },
        {
          cost: b.found.proof.quality?.cost ?? b.found.proof.cost,
          blocks: b.found.renderPlan.blocks.length,
          get signature() {
            return signature(b);
          },
        },
      ) || compare(a.id, b.id),
  );
  const { id, found, allocatedLimits } = proved[0];
  const plan = plans.find((item) => item.id === id)!;
  // Never reuse a search session's replay cache at this public certificate boundary.
  const checked = replay(plan.snapshot, found.candidate, found.store, registry, allocatedLimits, authority, {
    context,
    goalPolicy: plan.goalPolicy,
  });
  if (!checked.ok) return { status: 'invalid-input', reason: 'replay', attempts, stats, candidates };
  const root = rootClaim(checked.proof);
  const value = root && plan.goal(root) ? readValue(plan, root) : null;
  if (
    value === null ||
    !equalValues(value, agreedValue) ||
    checked.proof.cost !== found.proof.cost ||
    stableKey(checked.proof.quality) !== stableKey(found.proof.quality) ||
    found.renderPlan.cost !== checked.proof.cost
  )
    return { status: 'invalid-input', reason: 'replay', attempts, stats, candidates };
  return {
    status: 'proved',
    planId: id,
    snapshot: plan.snapshot,
    candidate: found.candidate,
    store: found.store,
    proof: checked.proof,
    renderPlan: found.renderPlan,
    value,
    attempts,
    stats,
    candidates,
    search: candidates.capHit || stats.caps.length || stats.pruned.length ? 'bounded' : 'exhausted',
  };
}
