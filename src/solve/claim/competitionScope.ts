/**
 * A scoped production seam over the ordinary competitions of one solve: it collects every competition's ranked
 * candidates and may add an acceptance predicate to every plan's goal policy. Inactive, nothing in the solve changes.
 * Active, the solve memo is private to the scope, so a constrained solve neither reads nor leaves an ordinary answer.
 */
import { stableKey } from './identity';
import type { CompetitionSearchSession } from './competitionSession';
import type { GenerationSession } from '../planning/generationSession';
import type { CompetitionPlan, CompetitionPool, TransferredCandidate } from './competition';
import type { ProofSnapshot, ReplayedProof, SearchLimits } from './types';
import type { CheckedFragmentData, FragmentRebinding } from './checkedFragments';
import type { RenderNamePins } from './renderGraphTypes';

export interface CompetitionScope {
  /** Restricts backend enrollment to the proof language admitted by the consuming worksheet protocol. */
  readonly proofLanguage?: 'full-cooutput-ancestor-v1' | 'acyclic-program-v1';
  /** Request-owned declaration/goal compiler cursors for prolonged search. */
  readonly generation?: GenerationSession;
  /** Scheduling hint for independent declaration reconstruction; never admission authority. */
  readonly reconstructionTarget?: string;
  /** Scheduling only: false retains every admitted plan while ignoring technique prioritization. */
  readonly guidance?: boolean;
  /** Declaration diagnostics only; carries no source/replay authority. */
  readonly declaredPlans?: (competition: string, planIds: readonly string[]) => void;
  /** Request-owned ordinary search/extraction cursors; absent keeps the synchronous quick solve. */
  readonly session?: CompetitionSearchSession;
  /** Pins presentation aliases from the checked path; carries no point or theorem authority. */
  readonly renderNames?: RenderNamePins;
  /** Distinguishes the scoped goal policies from each other and from the ordinary ones. */
  readonly id: string;
  /** Receives each competition's eligible complete candidates in final ranking order, before they are finalized. */
  readonly collect?: (pool: CompetitionPool, competition: string) => void;
  /** Extra acceptance on top of the plan's own goal policy; it is asked for every competition of the solve. */
  readonly accept?: (
    competition: string,
    snapshot: ProofSnapshot,
    proof: ReplayedProof,
    rebindings?: readonly FragmentRebinding[],
  ) => boolean;
  /** Which producers of a fact every search combines first. */
  readonly producers?: CompetitionPlan['producers'];
  /** Restricts the plans a competition searches; a competition left without a plan finds nothing. */
  readonly plans?: (competition: string, plan: CompetitionPlan) => boolean;
  /** Supplies plain fragment closures to the ordinary plan; only fresh core verification can establish their evidence. */
  readonly continuation?: (competition: string, plan: CompetitionPlan) => readonly CheckedFragmentData[];
  readonly continuationRules?: (competition: string, plan: CompetitionPlan) => CompetitionPlan['continuationRules'];
  /**
   * A wave of a larger search: a positive integer that multiplies the additive search limits, the number of proofs
   * each plan retains and the number of plans a competition searches. Absent, the competition runs as ordinarily.
   */
  readonly scale?: number;
  /**
   * Publishes a candidate proof transferred as data instead of searching: the competition it names skips its search,
   * replays the candidate freshly against its own source, rules and goal policy and goes through its ordinary tail, so
   * its family publishes it exactly as it publishes a proof it found. Every other competition of the solve finds nothing.
   */
  readonly inject?: (competition: string) => TransferredCandidate | undefined;
  /**
   * Preparations that the solves of this scope, and of any scope given the same map, share. A map is valid only for
   * one task: its key names the preparation and the data it was prepared from, never the budget a solve searches with.
   */
  readonly preparations?: Map<string, unknown>;
}
interface ActiveScope {
  readonly scope: CompetitionScope;
  /** Private replacement of the solve memo's roots. */
  readonly memo: WeakMap<object, unknown>;
}
let active: ActiveScope | undefined;

/** Runs `run` with `scope` applied to every competition it starts; scopes do not nest silently, the outer one is restored. */
export function withCompetitionScope<T>(scope: CompetitionScope, run: () => T): T {
  const outer = active;
  active = { scope, memo: new WeakMap() };
  try {
    return run();
  } finally {
    active = outer;
  }
}
let poolObserver: ((pool: CompetitionPool, competition: string) => void) | undefined;
/**
 * Engineering seam for offline measurement: observes the ranked candidates of every competition run inside `run`. Unlike a
 * scope it changes nothing in the solve, so the measured proof is the one a teacher gets.
 */
export function observeRankedPools<T>(observer: (pool: CompetitionPool, competition: string) => void, run: () => T): T {
  const outer = poolObserver;
  poolObserver = observer;
  try {
    return run();
  } finally {
    poolObserver = outer;
  }
}
export const activePoolObserver = () => poolObserver;
export function activeCompetitionScope(): CompetitionScope | undefined {
  return active?.scope;
}
/** The search limits a larger wave multiplies; depth, auxiliaries and corners define the proof language and stay fixed. */
const SCALED_LIMITS = [
  'facts',
  'applications',
  'proposals',
  'combinations',
  'expansions',
  'goals',
  'alternatives',
  'replayOperations',
] as const;
/** The ceiling `searchLimits` enforces on every budget. */
const LIMIT_CEILING = 1_000_000;
/** The limits of a competition under the active scope: `scale` times the ordinary ones, each below the ceiling every budget obeys. */
export function scopedLimits(limits: SearchLimits): SearchLimits {
  const scale = active?.scope.scale ?? 1;
  if (active?.scope.session) return { ...limits, alternatives: Math.max(limits.alternatives, 48) };
  if (scale === 1) return limits;
  const scaled = { ...limits };
  for (const key of SCALED_LIMITS) scaled[key] = Math.min(LIMIT_CEILING, limits[key] * scale);
  return scaled;
}
/** The number of plans one competition searches under the active scope. */
export function scopedCandidateBudget(budget: number): number {
  const scale = active?.scope.scale;
  // Without a growing scope the request's own value stands, so an invalid one is still rejected by the competition.
  return scale === undefined || scale === 1 ? budget : Math.min(LIMIT_CEILING, budget * scale);
}
/**
 * The preparation `make` builds from `data`, built once for every solve of the scopes that share a `preparations` map.
 * A heavy preparation is a pure function of its data and independent of the search budget, so a solve that only re-checks
 * a proof need not repeat it. Without such a scope it is simply built.
 */
export function scopedPreparation<T>(label: string, data: unknown, make: () => T): T {
  const store = active?.scope.preparations;
  if (!store) return make();
  const key = `${label}:${stableKey(data)}`;
  if (store.has(key)) return store.get(key) as T;
  const made = make();
  store.set(key, made);
  return made;
}
/**
 * As `scopedPreparation`, for a result that is a pure function of one object a preparation owns, such as the focused rules
 * of one recipe: the object itself is the key.
 */
export function scopedByIdentity<T>(label: string, owner: object, make: () => T): T {
  const store = active?.scope.preparations;
  if (!store) return make();
  const key = `identity:${label}`;
  let owners = store.get(key) as WeakMap<object, unknown> | undefined;
  if (!owners) store.set(key, (owners = new WeakMap()));
  if (owners.has(owner)) return owners.get(owner) as T;
  const made = make();
  owners.set(owner, made);
  return made;
}
/** The solve memo's roots while a scope is active; undefined for an ordinary solve. */
export function scopedMemoRoots(): WeakMap<object, unknown> | undefined {
  return active?.memo;
}
/** The identity of one competition inside a solve: its plans, independent of the budget that schedules them. */
export function competitionKey(plans: readonly Pick<CompetitionPlan, 'id'>[]): string {
  return stableKey(plans.map((plan) => plan.id).sort());
}
/** Whether the active scope lets this plan of the competition be searched. */
export function scopedPlanAllowed(plan: CompetitionPlan, competition: string): boolean {
  return active?.scope.plans?.(competition, plan) ?? true;
}
/** The plan as the active scope sees it; the very same object when the scope changes nothing. */
export function scopedPlan(plan: CompetitionPlan, competition: string, rebindings: readonly FragmentRebinding[] = []): CompetitionPlan {
  const scope = active?.scope;
  if (!scope || (!scope.accept && !scope.producers && !scope.continuation && !scope.continuationRules)) return plan;
  const own = plan.goalPolicy;
  return {
    ...plan,
    goalPolicy: scope.accept
      ? {
          id: `${own.id}|${scope.id}`,
          accept: (snapshot, proof) => own.accept(snapshot, proof) && scope.accept!(competition, snapshot, proof, rebindings),
        }
      : own,
    ...(scope.producers ? { producers: scope.producers } : {}),
    ...(scope.continuation ? { continuation: scope.continuation(competition, plan) } : {}),
    ...(scope.continuationRules ? { continuationRules: scope.continuationRules(competition, plan) } : {}),
  };
}

/** A growing inventory keeps its source/question-owned family namespace. */
export function competitionIdentity(request: {
  readonly identity?: string;
  readonly plans: readonly Pick<CompetitionPlan, 'id'>[];
}): string {
  return request.identity ?? competitionKey(request.plans);
}
