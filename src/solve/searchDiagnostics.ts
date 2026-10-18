/** Transient execution evidence; neither a mathematical certificate nor saved lesson content. */
import { immutable } from './claim/identity';
import type { ProofContext, SearchExecution, SearchLimits, SearchStats } from './claim/types';
import type { CoordinateExecution, CoordinateLimits, CoordinateUsage } from './coordinates/types';
import type { CandidateAccounting } from './claim/competition';
import type { ProofQuality } from './claim/proofQuality';
import type { GenerationStage } from './planning/generationAccounting';

interface AttemptResult {
  readonly status: string;
  readonly reason?: string;
  readonly search?: 'bounded' | 'exhausted';
  readonly stats: SearchStats;
  readonly proof?: { readonly quality?: ProofQuality };
}
interface SolveSearchAttempt {
  readonly id: string;
  readonly recipe?: string;
  readonly allocatedLimits: SearchLimits;
  readonly searchClass?: string;
  readonly searchApproach?: string;
  readonly searchPriority?: number;
  /** Missing execution metadata is unknown, never an empty active rule set. */
  readonly execution: SearchExecution | null;
  readonly outcome: string;
  readonly reason?: string;
  readonly completion?: 'bounded' | 'exhausted';
  readonly stats: SearchStats;
  readonly quality?: ProofQuality;
}
export type SolveSearchDiagnostics = {
  /** Earlier school attempts remain distinct from the selected continuation and its quality. */
  readonly schoolAttempts?: readonly SolveSearchDiagnostics[];
} & (
  | {
      readonly status: 'searched';
      readonly family: string;
      readonly strategy?: string;
      readonly context?: ProofContext;
      readonly outcome: string;
      readonly reason?: string;
      readonly winner?: string;
      readonly completion?: 'bounded' | 'exhausted';
      readonly stats: SearchStats;
      readonly attempts: readonly SolveSearchAttempt[];
      readonly candidates?: CandidateAccounting;
      readonly generation?: readonly GenerationStage[];
      readonly quality?: ProofQuality;
    }
  | {
      readonly status: 'not-searched' | 'unavailable';
      readonly family: string;
      readonly outcome: string;
      readonly reason?: string;
      readonly generation?: readonly GenerationStage[];
    }
  | {
      readonly status: 'coordinate-budget';
      readonly family: 'coordinate-section';
      readonly outcome: string;
      readonly reason?: string;
      readonly limits: CoordinateLimits;
      readonly usage: CoordinateUsage;
      readonly caps: readonly (keyof CoordinateLimits)[];
      readonly recipes: readonly string[];
    }
);

interface DiagnosticOutcome {
  readonly status: string;
  readonly reason?: string;
  readonly search?: 'bounded' | 'exhausted';
  readonly stats?: SearchStats;
  readonly planId?: string;
  readonly argumentPlan?: string;
  readonly candidates?: CandidateAccounting;
  readonly generation?: readonly GenerationStage[];
  readonly proof?: object;
  readonly attempts?: readonly {
    readonly id: string;
    readonly allocatedLimits: SearchLimits;
    readonly searchClass?: string;
    readonly searchApproach?: string;
    readonly searchPriority?: number;
    readonly execution?: SearchExecution;
    readonly found: AttemptResult;
  }[];
  readonly planDiagnostics?: readonly {
    readonly argumentPlan: string;
    readonly recipe?: string;
    readonly allocatedLimits: SearchLimits;
    readonly searchClass?: string;
    readonly searchApproach?: string;
    readonly searchPriority?: number;
    readonly execution?: SearchExecution;
    readonly stats: SearchStats;
    readonly outcome: string;
    readonly reason?: string;
    readonly search?: 'bounded' | 'exhausted';
  }[];
}

export function noSearchDiagnostics(
  family: string,
  outcome: string,
  reason?: string,
  generation?: readonly GenerationStage[],
): SolveSearchDiagnostics {
  return immutable({ status: 'not-searched', family, outcome, ...(reason ? { reason } : {}), ...(generation ? { generation } : {}) });
}

/** Copy only actual attempts and effective allocations, never archives, coordinates or inferred zero counters. */
export function searchDiagnostics(
  family: string,
  outcome: DiagnosticOutcome,
  context?: ProofContext,
  strategy?: string,
): SolveSearchDiagnostics {
  const quality = (outcome.proof as { readonly quality?: ProofQuality } | undefined)?.quality;
  const generation = outcome.generation;
  const attempts: SolveSearchAttempt[] = outcome.attempts
    ? outcome.attempts.map(({ id, allocatedLimits, searchClass, searchApproach, searchPriority, execution, found }) => ({
        id,
        allocatedLimits,
        ...(searchClass ? { searchClass } : {}),
        ...(searchApproach ? { searchApproach } : {}),
        ...(searchPriority !== undefined ? { searchPriority } : {}),
        execution: execution ?? null,
        outcome: found.status,
        ...(found.reason ? { reason: found.reason } : {}),
        ...(found.search ? { completion: found.search } : {}),
        stats: found.stats,
        ...(found.proof?.quality ? { quality: found.proof.quality } : {}),
      }))
    : (outcome.planDiagnostics ?? []).map(
        ({
          argumentPlan,
          recipe,
          allocatedLimits,
          searchClass,
          searchApproach,
          searchPriority,
          execution,
          stats,
          outcome,
          reason,
          search,
        }) => ({
          id: argumentPlan,
          ...(recipe ? { recipe } : {}),
          allocatedLimits,
          ...(searchClass ? { searchClass } : {}),
          ...(searchApproach ? { searchApproach } : {}),
          ...(searchPriority !== undefined ? { searchPriority } : {}),
          execution: execution ?? null,
          stats,
          outcome,
          ...(reason ? { reason } : {}),
          ...(search ? { completion: search } : {}),
        }),
      );
  if (attempts.length && !outcome.stats)
    return immutable({ status: 'unavailable', family, outcome: outcome.status, reason: 'aggregate-not-retained' });
  if (!attempts.length || !outcome.stats) {
    // An adapter may retain a stop/count without its attempt records; this cannot certify no work.
    if (
      outcome.stats &&
      (outcome.status !== 'invalid-input' ||
        Object.entries(outcome.stats).some(([key, value]) =>
          key === 'caps' || key === 'pruned' ? (value as readonly string[]).length > 0 : (value as number) > 0,
        ))
    )
      return immutable({ status: 'unavailable', family, outcome: outcome.status, reason: 'attempts-not-retained' });
    // Only preparation refusals establish that search never began. Missing searched records remain unknown.
    if (
      outcome.status === 'outside-framework' ||
      outcome.status === 'unsupported-method' ||
      (outcome.status === 'invalid-input' && ['fields', 'geometry', 'definitions', 'point-mismatch'].includes(outcome.reason ?? ''))
    )
      return noSearchDiagnostics(family, outcome.status, outcome.reason, outcome.generation);
    return immutable({ status: 'unavailable', family, outcome: outcome.status, reason: 'execution-not-retained' });
  }
  return immutable({
    status: 'searched',
    family,
    ...(strategy ? { strategy } : {}),
    ...(context ? { context } : {}),
    outcome: outcome.status,
    ...(outcome.reason ? { reason: outcome.reason } : {}),
    ...((outcome.planId ?? outcome.argumentPlan) ? { winner: outcome.planId ?? outcome.argumentPlan } : {}),
    ...(outcome.search ? { completion: generation?.some((stage) => stage.capHit) ? ('bounded' as const) : outcome.search } : {}),
    stats: outcome.stats,
    attempts,
    ...(outcome.candidates ? { candidates: outcome.candidates } : {}),
    ...(generation ? { generation } : {}),
    ...(quality ? { quality } : {}),
  });
}

/** The coordinate engine accounts one whole request; selected-proof usage is never called aggregate. */
export function coordinateDiagnostics(outcome: {
  readonly status: string;
  readonly reason?: string;
  readonly execution?: CoordinateExecution;
}): SolveSearchDiagnostics {
  if (outcome.execution)
    return immutable({
      status: 'coordinate-budget',
      family: 'coordinate-section',
      outcome: outcome.status,
      ...(outcome.reason ? { reason: outcome.reason } : {}),
      ...outcome.execution,
    });
  if (outcome.status === 'outside-slice' || (outcome.status === 'refused' && outcome.reason !== 'limit'))
    return noSearchDiagnostics('coordinate-section', outcome.status, outcome.reason);
  return immutable({ status: 'unavailable', family: 'coordinate-section', outcome: outcome.status, reason: 'execution-not-retained' });
}
