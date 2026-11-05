/** Transient execution evidence; neither a mathematical certificate nor saved lesson content. */
import { immutable } from './claim/identity';
import type { AgendaDiagnostics, ProofContext, SearchExecution, SearchLimits, SearchStats } from './claim/types';
import type { CoordinateExecution, CoordinateLimits, CoordinateUsage } from './coordinates/types';
import type { CandidateAccounting, ProofSelection } from './claim/competition';
import type { ProofQuality } from './claim/proofQuality';
import type { GenerationStage } from './planning/generationAccounting';

interface AttemptResult {
  readonly agenda?: AgendaDiagnostics;
  readonly status: string;
  readonly reason?: string;
  readonly search?: 'bounded' | 'exhausted';
  readonly stats: SearchStats;
  readonly proof?: { readonly quality?: ProofQuality };
}
interface SolveAgendaSummary {
  readonly inference?: AgendaDiagnostics['inference'];
  readonly ruleCheckMemo?: AgendaDiagnostics['ruleCheckMemo'];
  readonly proposalWork?: AgendaDiagnostics['proposalWork'];
  readonly combinationWork: AgendaDiagnostics['combinationWork'];
  readonly combinationWorkByRule?: AgendaDiagnostics['combinationWorkByRule'];
  readonly notificationProposalCharges: number;
  readonly unchangedVectors: number;
  readonly firstAdmissions?: AgendaDiagnostics['firstAdmissions'];
  readonly frontierCaptures?: AgendaDiagnostics['frontierCaptures'];
  readonly pendingRules?: AgendaDiagnostics['pendingRules'];
  readonly attemptedHits: number;
  readonly frontierAdditions: number;
  readonly frontierEvictions: number;
  /** Acceptance is the goal policy's decision, before presentation and winner selection. */
  readonly goals: { readonly charged: number; readonly accepted: number; readonly rejected: number };
  readonly presentationRejections: {
    readonly total: number | null;
    readonly sample: NonNullable<AgendaDiagnostics['renderRejected']> | null;
    readonly sampleScope: 'retained-engine-sample';
  };
}
function summarizeAgenda(agenda: AgendaDiagnostics): SolveAgendaSummary {
  const accepted = agenda.chargedGoals.filter((goal) => goal.accepted).length;
  return {
    ...(agenda.inference ? { inference: agenda.inference } : {}),
    ...(agenda.ruleCheckMemo ? { ruleCheckMemo: agenda.ruleCheckMemo } : {}),
    ...(agenda.proposalWork ? { proposalWork: agenda.proposalWork } : {}),
    combinationWork: agenda.combinationWork,
    ...(agenda.combinationWorkByRule ? { combinationWorkByRule: agenda.combinationWorkByRule } : {}),
    notificationProposalCharges: agenda.notificationProposalCharges,
    unchangedVectors: agenda.unchangedVectors,
    ...(agenda.pendingRules ? { pendingRules: agenda.pendingRules } : {}),
    ...(agenda.frontierCaptures ? { frontierCaptures: agenda.frontierCaptures } : {}),
    ...(agenda.firstAdmissions ? { firstAdmissions: agenda.firstAdmissions } : {}),
    attemptedHits: agenda.attemptedHits,
    frontierAdditions: agenda.frontierAdditions,
    frontierEvictions: agenda.frontierEvictions,
    goals: { charged: agenda.chargedGoals.length, accepted, rejected: agenda.chargedGoals.length - accepted },
    presentationRejections: {
      total: agenda.renderRejectedCount ?? null,
      sample: agenda.renderRejected ?? null,
      sampleScope: 'retained-engine-sample',
    },
  };
}
interface SolveSearchAttempt {
  readonly agenda?: SolveAgendaSummary;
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
interface IncrementalLifecycleObservation {
  readonly id: string;
  readonly turns: number;
  readonly revision: number;
  readonly cancelled: boolean;
  readonly checked: number;
  readonly extractionWork: number;
  readonly sourceWork: number;
  readonly focusedWork?: number;
}
export type SolveSearchDiagnostics = {
  /** Observational job identity and cumulative work, never source or replay authority. */
  readonly lifecycle?: IncrementalLifecycleObservation;
  /** Earlier school attempts remain distinct from the selected continuation and its quality. */
  readonly schoolAttempts?: readonly SolveSearchDiagnostics[];
  readonly selection?: ProofSelection;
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
      /** Partial execution evidence remains useful when the complete trace is unavailable. */
      readonly outcomeReason?: string;
      readonly stats?: SearchStats;
      readonly attempts?: readonly SolveSearchAttempt[];
      readonly candidates?: CandidateAccounting;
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
  readonly ordinary?: {
    readonly session: { readonly id: string; readonly turns: number; readonly revision: number; readonly cancelled: boolean };
    readonly agenda: { readonly checkedTuples: number; readonly sourceWork: number };
    readonly extraction: { readonly stats: { readonly work: number } };
    readonly focusedWork?: number;
  };
  readonly status: string;
  readonly reason?: string;
  readonly search?: 'bounded' | 'exhausted';
  readonly stats?: SearchStats;
  readonly planId?: string;
  readonly argumentPlan?: string;
  readonly candidates?: CandidateAccounting;
  readonly generation?: readonly GenerationStage[];
  readonly selection?: ProofSelection;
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
        ...(found.agenda ? { agenda: summarizeAgenda(found.agenda) } : {}),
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
  const unavailable = (reason: string): SolveSearchDiagnostics =>
    immutable({
      status: 'unavailable',
      family,
      outcome: outcome.status,
      reason,
      ...(outcome.reason ? { outcomeReason: outcome.reason } : {}),
      ...(outcome.stats ? { stats: outcome.stats } : {}),
      ...(attempts.length ? { attempts } : {}),
      ...(outcome.candidates ? { candidates: outcome.candidates } : {}),
      ...(generation ? { generation } : {}),
    });
  if (attempts.length && !outcome.stats) return unavailable('aggregate-not-retained');
  if (!attempts.length || !outcome.stats) {
    // An adapter may retain a stop/count without its attempt records; this cannot certify no work.
    if (
      outcome.stats &&
      (outcome.status !== 'invalid-input' ||
        Object.entries(outcome.stats).some(([key, value]) =>
          key === 'caps' || key === 'pruned' ? (value as readonly string[]).length > 0 : (value as number) > 0,
        ))
    )
      return unavailable('attempts-not-retained');
    // Only preparation refusals establish that search never began. Missing searched records remain unknown.
    if (
      outcome.status === 'outside-framework' ||
      outcome.status === 'unsupported-method' ||
      (outcome.status === 'invalid-input' && ['fields', 'geometry', 'definitions', 'point-mismatch'].includes(outcome.reason ?? ''))
    )
      return noSearchDiagnostics(family, outcome.status, outcome.reason, outcome.generation);
    return unavailable('execution-not-retained');
  }
  return immutable({
    status: 'searched',
    ...(outcome.ordinary
      ? {
          lifecycle: {
            ...outcome.ordinary.session,
            checked: outcome.ordinary.agenda.checkedTuples,
            sourceWork: outcome.ordinary.agenda.sourceWork,
            extractionWork: outcome.ordinary.extraction.stats.work,
            ...(outcome.ordinary.focusedWork ? { focusedWork: outcome.ordinary.focusedWork } : {}),
          },
        }
      : {}),
    family,
    ...(outcome.selection ? { selection: outcome.selection } : {}),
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

export type SearchBoundary =
  | 'resource-stop'
  | 'unprintable-proof'
  | 'unsupported-source-definition'
  | 'unsupported-method-or-construction'
  | 'finite-implemented-search-exhausted'
  | 'invalid-input'
  | 'unknown';

/** Execution evidence never establishes mathematical impossibility or insufficient premises. */
export function searchBoundary(diagnostic: SolveSearchDiagnostics): SearchBoundary | null {
  if (diagnostic.outcome === 'proved' || diagnostic.outcome === 'ok') return null;
  if (diagnostic.outcome === 'invalid-input') return 'invalid-input';
  if (
    diagnostic.reason === 'budget' ||
    diagnostic.reason === 'generation-budget' ||
    diagnostic.reason === 'limit' ||
    ('candidates' in diagnostic && diagnostic.candidates?.capHit) ||
    ('generation' in diagnostic && diagnostic.generation?.some((stage) => stage.capHit)) ||
    (diagnostic.status === 'searched' &&
      (diagnostic.stats.caps.length > 0 || diagnostic.attempts.some((attempt) => attempt.execution?.planning?.capHit))) ||
    (diagnostic.status === 'coordinate-budget' && diagnostic.caps.length > 0)
  )
    return 'resource-stop';
  if (diagnostic.reason === 'presentation' || diagnostic.outcome === 'render-error') return 'unprintable-proof';
  if (diagnostic.reason === 'closure-exhausted') return 'finite-implemented-search-exhausted';
  if (diagnostic.outcome === 'outside-framework') {
    if (['source-mode', 'closure', 'template', 'plane-form'].includes(diagnostic.reason ?? '')) return 'unsupported-source-definition';
    if (['method', 'route', 'configuration', 'target'].includes(diagnostic.reason ?? '')) return 'unsupported-method-or-construction';
  }
  if (diagnostic.outcome === 'unsupported-method') return 'unsupported-method-or-construction';
  return 'unknown';
}
