/** Complete original proofs share one value-agreement, ranking and publication boundary. */
import type { TeachingDomain } from './teachingEnrollment';
import type { TeachingObjectiveSetup } from './teachingObjective';
import type { TeachingWeights } from './teachingQuality';
import type {
  ApplicationStore,
  Candidate,
  EvidenceRef,
  Claim,
  Chapter,
  CompleteProofObjective,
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
  SearchResult,
  SearchStats,
  SourceAuthority,
} from './types';

export interface CandidateAccounting {
  readonly available: number;
  readonly attempted: number;
  readonly completed: number;
  readonly capHit: boolean;
}
export interface CompetitionPlan {
  readonly id: string;
  readonly proofLanguage?: 'acyclic-program-v1';
  readonly snapshot: ProofSnapshot;
  readonly rules: RuleRegistry;
  readonly goal: (claim: Claim) => boolean;
  readonly goalPolicy: GoalProofPolicy;
  readonly renderPolicy?: RenderPolicy;
  readonly requiredChapters?: readonly Chapter[];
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
export interface CompetitionPool<Plan extends RenderPlan = RenderPlan> {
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
export interface CompetitionRequest<Value, Plan extends RenderPlan = RenderPlan> {
  /** Stable family/question namespace when the admitted plan inventory grows; never proof authority. */
  readonly identity?: string;
  /** Explicit engineering harness observer; absent in the production SolveInput path. */
  readonly observeCandidates?: (pool: CompetitionPool<Plan>) => void;
  /** A ready-made objective (engineering harnesses and tests); production adapters declare `teaching` instead. */
  readonly completeObjective?: CompleteProofObjective;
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
  /** Finite distinct semantic plans; their archives never mix and searched plans share one budget. */
  readonly plans: readonly CompetitionPlan[];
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
export interface CompetitionAttempt<Plan extends RenderPlan = RenderPlan> {
  readonly id: string;
  readonly allocatedLimits: SearchLimits;
  readonly searchClass?: string;
  readonly searchApproach?: string;
  readonly searchPriority?: number;
  readonly execution?: SearchExecution;
  readonly found: SearchResult<Plan>;
  /** The snapshot this attempt's proof was found and checked in; a restricted rival may extend the source differently from the winner. */
  readonly snapshot?: ProofSnapshot;
}
export interface CompetitionCertificate<Value, Plan extends RenderPlan = RenderPlan> {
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
export type CompetitionResult<Value, Plan extends RenderPlan = RenderPlan> = {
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
