/** Bounded competition between independently prepared immutable proof plans. */
import { applicationShape, compare, stableKey } from './identity';
import { proofContext } from './policy';
import { replay, searchLimits } from './replay';
import { search } from './search';
import { schoolPlanRootBlock } from './schoolRenderPlan';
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
  SearchLimits,
  SearchRequest,
  SearchResult,
  SearchStats,
  SourceAuthority,
} from './types';

export interface CompetitionPlan {
  readonly id: string;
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
   * recipe does not take work from a smaller one. Never evidence; the other limits keep their split.
   */
  readonly proposalAllowance?: number;
  /** Forwarded to the search: which producers of a fact it combines first. */
  readonly producers?: SearchRequest['producers'];
}
export interface CompetitionRequest<Value, Presentation extends SchoolContinuationPolicy | undefined = undefined> {
  readonly schoolPresentation?: Presentation;
  /** One or two distinct semantic plans; their archives never mix. */
  readonly plans: readonly CompetitionPlan[];
  readonly context: ProofContext;
  readonly authority: SourceAuthority;
  readonly registry: RuleRegistry;
  readonly renderPolicy: RenderPolicy;
  readonly limits?: Partial<SearchLimits>;
  /** Verify the requested target identity as well as reading its exact value. Null rejects it. */
  readonly readValue: (plan: CompetitionPlan, claim: Claim) => Value | null;
  readonly equalValues: (a: Value, b: Value) => boolean;
}
export interface CompetitionAttempt<Plan extends SchoolRenderPlan = RenderPlan> {
  readonly id: string;
  readonly allocatedLimits: SearchLimits;
  readonly found: SearchResult<Plan>;
}
export interface CompetitionCertificate<Value, Plan extends SchoolRenderPlan = RenderPlan> {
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
export type CompetitionResult<Value, Plan extends SchoolRenderPlan = RenderPlan> =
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
    };

/** The shared budget validator rejects any single limit above this value. */
const MAX_PROPOSAL_ALLOWANCE = 1_000_000;
const ADDITIVE_LIMITS = ['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals'] as const;
type ProvedAttempt = CompetitionAttempt<SchoolRenderPlan> & {
  readonly found: Extract<SearchResult<SchoolRenderPlan>, { status: 'proved' }>;
};

function signature({ found }: ProvedAttempt): string {
  const blocks = found.renderPlan.blocks;
  return stableKey([
    applicationShape(found.store[found.candidate.root.app]),
    found.candidate.root.output,
    schoolPlanRootBlock(found.renderPlan, found.candidate.root).id,
    [...blocks].sort((a, b) => compare(a.id, b.id)).map((block) => [block.id, [...block.dependsOn].sort(compare)]),
  ]);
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

/** One fixed allocation, one search per plan, then an independent replay of the best found proof. */
export function compete<Value>(request: CompetitionRequest<Value>): CompetitionResult<Value>;
export function compete<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
): CompetitionResult<Value, SchoolRenderPlan>;
export function compete<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
): CompetitionResult<Value, SchoolRenderPlan> {
  const { authority, registry, renderPolicy, readValue, equalValues } = request;
  const plans = [...request.plans].sort((a, b) => compare(a.id, b.id));
  const invalidPlans = (): CompetitionResult<Value, SchoolRenderPlan> => ({
    status: 'invalid-input',
    reason: 'plans',
    attempts: [],
    stats: aggregate([]),
  });
  if (
    !plans.length ||
    plans.length > 2 ||
    plans.some((plan) => !plan.id.trim() || (plan.auxiliaryAllowance !== undefined && plan.auxiliaryAllowance !== 4)) ||
    plans.some((plan) => plan.snapshot.section && plan.auxiliaryAllowance !== undefined) ||
    plans.some(
      (plan) =>
        plan.proposalAllowance !== undefined &&
        (!Number.isSafeInteger(plan.proposalAllowance) || plan.proposalAllowance < 0 || plan.proposalAllowance > MAX_PROPOSAL_ALLOWANCE),
    ) ||
    new Set(plans.map((plan) => plan.id)).size !== plans.length ||
    !compatibleRules(plans, registry)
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
  const attempts: CompetitionAttempt<SchoolRenderPlan>[] = plans.map((plan, index) => {
    const allocatedLimits = { ...searchLimits(limits, plan.snapshot) };
    if (plan.snapshot.section) allocatedLimits.goalCorners = Math.min(limits.goalCorners, plan.snapshot.section.goalCorners.length);
    if (plan.auxiliaryAllowance === 4 && request.limits?.auxiliaries === undefined) allocatedLimits.auxiliaries = 4;
    for (const key of ADDITIVE_LIMITS)
      allocatedLimits[key] = Math.floor(limits[key] / plans.length) + (index < limits[key] % plans.length ? 1 : 0);
    if (plan.proposalAllowance !== undefined && request.limits?.proposals === undefined)
      allocatedLimits.proposals = Math.max(allocatedLimits.proposals, plan.proposalAllowance);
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
    return { id: plan.id, allocatedLimits, found };
  });
  const stats = aggregate(attempts);
  const proved = attempts.filter((attempt): attempt is ProvedAttempt => attempt.found.status === 'proved');
  if (!proved.length)
    return {
      status: 'not-found',
      reason: stats.caps.length
        ? 'budget'
        : attempts.some((attempt) => attempt.found.status === 'not-found' && attempt.found.reason === 'presentation')
          ? 'presentation'
          : stats.pruned.length
            ? 'pruned'
            : 'closure-exhausted',
      attempts,
      stats,
    };
  const values = proved.map(({ id, found }) => {
    const plan = plans.find((item) => item.id === id)!;
    const root = rootClaim(found.proof);
    return root && plan.goal(root) ? readValue(plan, root) : null;
  });
  const agreedValue = values[0];
  if (agreedValue === null || values.some((value) => value === null || !equalValues(value, agreedValue)))
    return { status: 'invalid-input', reason: 'inconsistent-plans', attempts, stats };
  proved.sort(
    (a, b) =>
      a.found.proof.cost - b.found.proof.cost ||
      a.found.renderPlan.blocks.length - b.found.renderPlan.blocks.length ||
      compare(signature(a), signature(b)) ||
      compare(a.id, b.id),
  );
  const { id, found, allocatedLimits } = proved[0];
  const plan = plans.find((item) => item.id === id)!;
  // Never reuse a search session's replay cache at this public certificate boundary.
  const checked = replay(plan.snapshot, found.candidate, found.store, registry, allocatedLimits, authority, {
    context,
    goalPolicy: plan.goalPolicy,
  });
  if (!checked.ok) return { status: 'invalid-input', reason: 'replay', attempts, stats };
  const root = rootClaim(checked.proof);
  const value = root && plan.goal(root) ? readValue(plan, root) : null;
  if (
    value === null ||
    !equalValues(value, agreedValue) ||
    checked.proof.cost !== found.proof.cost ||
    found.renderPlan.cost !== checked.proof.cost
  )
    return { status: 'invalid-input', reason: 'replay', attempts, stats };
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
    search: stats.caps.length || stats.pruned.length ? 'bounded' : 'exhausted',
  };
}
