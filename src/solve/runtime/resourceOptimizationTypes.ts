/** Plain worker transport and limits; importing this module never loads a source checker or solver. */
import type { AppLocale } from '../../i18n/locale';
import type { SymbolicLimits } from '../claim/boundedCnf';
import type { QualifiedDemandLimits } from '../claim/qualifiedDemand';
import type { QualifiedWitnessLimits } from '../claim/qualifiedDemandWitness';
import type {
  ResourceClosureLimits,
  ResourceClosureStats,
  ResourceClosureWitness,
  RESOURCE_CLOSURE_METRIC,
} from '../claim/resourceClosure';
import type { ResourceClosureDecodeStats, ResourceClosureEncodingStats } from '../claim/resourceClosureEncoding';
import type { GenerationStage } from '../planning/generationAccounting';
import type {
  NativeBoxProgramSourceLimits,
  NativeBoxProgramSourceStats,
  NATIVE_BOX_PROGRAM_PROFILE,
} from '../sections/nativeBoxProgramSource';
import type { NativeProgramMaterializationLimits } from '../sections/nativeProgramCatalogue';
import type { NativeSectionDomain, NativeSectionDomainOptions, NativeSectionDomainView } from '../sections/nativeSectionDomain';
import type { CheckedSectionProgram, NativeSectionProgramStats, NativeSectionProgramView } from '../sections/nativeSectionProgram';
import type { NativeSectionPublication, NativeSectionPublicationView } from '../sections/finalize';
import type { PreparedSectionTask } from '../sections/prepare';
import type { NativeSectionPublicationLimits, NativeSectionPublicationStats } from '../sections/nativeSectionPublicationBudget';
import type { Solution, SolveInput, SolveProofDiagnostics } from '../types';
import type { BrowserSatBounds, BrowserSatLedger } from './browserSat';
import type { ResourceOptimizationAcquisitionLedgerView, ResourceOptimizationAcquisitionLimits } from './resourceOptimizationAcquisition';

export const RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS = 30_000;
export const RESOURCE_OPTIMIZATION_MAXIMUM_DECISIONS = 5;
export const RESOURCE_OPTIMIZATION_PHASES = Object.freeze([
  'acquisition',
  'source',
  'domain',
  'initial-witness',
  'compile',
  'runtime',
  'decode',
  'native',
  'publication',
  'delivery',
] as const);
export type ResourceOptimizationPhase = (typeof RESOURCE_OPTIMIZATION_PHASES)[number];
type ResourceOptimizationMetric = typeof RESOURCE_CLOSURE_METRIC;
type ResourceOptimizationProfile = typeof NATIVE_BOX_PROGRAM_PROFILE;

export interface ResourceOptimizationBinding {
  readonly requestKey: string;
  readonly workerEpoch: number;
  readonly sequence: number;
  readonly locale: AppLocale;
}
declare const contextBrand: unique symbol;
export interface ResourceOptimizationContext {
  readonly [contextBrand]: true;
}
export type ResourceOptimizationStop = 'cancelled' | 'binding-changed' | 'deadline';
export interface ResourceOptimizationPhaseLedger {
  readonly calls: number;
  /** Returned within this run; the operation's checked status remains separate. */
  readonly completed: number;
  readonly interrupted: number;
  readonly failed: number;
  /** Inclusive elapsed time; the whole context is the authoritative total. */
  readonly wallMilliseconds: number;
}
export interface ResourceOptimizationContextView {
  readonly binding: ResourceOptimizationBinding;
  readonly wallMilliseconds: number;
  readonly elapsedMilliseconds: number;
  readonly remainingMilliseconds: number;
  readonly status: 'active' | ResourceOptimizationStop;
  readonly phases: Readonly<Record<ResourceOptimizationPhase, ResourceOptimizationPhaseLedger>>;
}

/** Every override only tightens the corresponding source/core/runtime/publisher envelope. */
export interface QualifiedNativeSectionAttemptLimits {
  readonly compilations: number;
  readonly continuations: number;
}
export interface ResourceOptimizationLimits {
  readonly decisions?: number;
  readonly acquisition?: Partial<ResourceOptimizationAcquisitionLimits>;
  readonly source?: Partial<NativeBoxProgramSourceLimits>;
  readonly domain?: NativeSectionDomainOptions['limits'];
  readonly admission?: Partial<ResourceClosureLimits>;
  readonly compilation?: Partial<SymbolicLimits> & { readonly work?: number };
  readonly decoding?: {
    readonly work?: number;
    readonly bytes?: number;
    readonly finalizeWork?: number;
    readonly closureLimits?: Partial<ResourceClosureLimits>;
  };
  readonly runtime?: Partial<Omit<BrowserSatBounds, 'signal'>>;
  readonly materialization?: Partial<NativeProgramMaterializationLimits>;
  readonly native?: Partial<Pick<NativeSectionProgramStats, 'work' | 'metadataFields' | 'metadataBytes' | 'replayOperations'>>;
  readonly publication?: Partial<NativeSectionPublicationLimits>;
  /** Command totals; each issued operation also retains its original per-operation ceiling. */
  readonly qualification?: {
    readonly attempts?: Partial<QualifiedNativeSectionAttemptLimits>;
    readonly capture?: Partial<{ readonly work: number; readonly bytes: number }>;
    readonly compiler?: Partial<Pick<QualifiedDemandLimits, 'work' | 'bytes'>>;
    readonly erasure?: Partial<Pick<QualifiedWitnessLimits, 'work' | 'bytes'>>;
    readonly monitor?: Partial<Pick<QualifiedWitnessLimits, 'work' | 'bytes'>>;
    readonly conversion?: Partial<Pick<QualifiedDemandLimits, 'work' | 'bytes'>>;
    readonly adapter?: Partial<Pick<ResourceClosureLimits, 'work' | 'bytes'>>;
  };
}
export interface NativeSectionOptimizationRequest {
  readonly binding: ResourceOptimizationBinding;
  readonly profile: ResourceOptimizationProfile;
  readonly kind: 'section';
  readonly input: SolveInput;
  readonly goalContract: 'unqualified-section-area';
  readonly wallMilliseconds: number;
  /** Captured before postMessage, on the shared performance.timeOrigin + performance.now() scale. */
  readonly deadlineAt: number;
  /** Direct/worker-local cancellation only. No live signal or capability is transported from the UI. */
  readonly signal?: AbortSignal;
  readonly limits?: ResourceOptimizationLimits;
}
export type NativeSectionOptimizationRunRequest = Omit<NativeSectionOptimizationRequest, 'kind' | 'input'>;
/** An operational budget only; every query still requires the semantic owner's closed domain. */
export type QualifiedNativeSectionExecutionRunRequest = Omit<NativeSectionOptimizationRunRequest, 'profile' | 'goalContract'> & {
  /** Internal command shape: preparation, followed by at most the selected and active saved histories. */
  readonly sourceStages?: 1 | 2 | 3;
};
declare const runBrand: unique symbol;
export interface ResourceOptimizationRun {
  readonly [runBrand]: true;
}
declare const worldBrand: unique symbol;
export interface ResourceOptimizationWorld {
  readonly [worldBrand]: true;
}
export interface NativeSectionOptimizationWorldRequest {
  readonly task: PreparedSectionTask;
  /** Observational producer identity. This label supplies no source authority. */
  readonly sourceLabel?: string;
  /** Allocation only; it never enlarges or resets the shared decision allowance. */
  readonly decisionAllowance?: number;
}
export interface ResourceOptimizationWorldExecution {
  readonly world: ResourceOptimizationWorld;
  readonly view: ResourceOptimizationView;
}
export interface NativeSectionOptimizationJob extends ResourceOptimizationWorldExecution {
  readonly run: ResourceOptimizationRun;
}
/** Worker-local receipt view. Only its plain `view` belongs on transport. */
export type ResourceOptimizationWorldObservation =
  | {
      readonly status: 'current';
      readonly view: ResourceOptimizationView;
      /** The original intact single-plan task; producer ownership is checked separately by the outer caller. */
      readonly task: PreparedSectionTask;
      readonly domain?: NativeSectionDomain;
      readonly witness?: ResourceClosureWitness;
      readonly mathematicalWitness?: ResourceClosureWitness;
      readonly program?: CheckedSectionProgram;
      readonly publication?: NativeSectionPublication;
      /** These genuine getter payloads are authenticated and charged within this observation. Only proof.applications is checked inventory. */
      readonly programView?: NativeSectionProgramView;
      readonly publicationView?: NativeSectionPublicationView;
      readonly sourceLabel?: string;
      readonly currentTeachingCost: 'not-certified';
      readonly checkedPrice?: {
        readonly metric: ResourceOptimizationMetric;
        readonly cost: number;
        readonly language: 'acyclic-program-v1';
        readonly basis: 'checked-used-resource-union';
      };
    }
  | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string; readonly view?: ResourceOptimizationView };

/** Only view belongs on transport; observation retains the worker-local authority decision. */
export interface ResourceOptimizationWorldDelivery {
  readonly observation: ResourceOptimizationWorldObservation;
  readonly view: ResourceOptimizationView;
}

type ResourceOptimizationStopCode =
  | ResourceOptimizationStop
  | 'unsupported-request'
  | 'unsupported-task'
  | 'unsupported-profile'
  | 'unsupported-constraints'
  | 'source-unavailable'
  | 'source-invalid'
  | 'source-budget'
  | 'acquisition-budget'
  | 'domain-budget'
  | 'initial-witness-budget'
  | 'compilation-budget'
  | 'runtime-inconclusive'
  | 'runtime-verification-failed'
  | 'assignment-rejected'
  | 'native-budget'
  | 'native-refused'
  | 'publication-budget'
  | 'publication-refused'
  | 'decision-budget'
  | 'inconsistent-certificates'
  | 'callback-failure';
export interface ResourceOptimizationFailure {
  readonly code: ResourceOptimizationStopCode;
  /** Diagnostic data, never rendered as product wording. */
  readonly diagnostic?: string;
}
export interface ResourceOptimizationAcquisition {
  readonly provider: 'legacy-section-prefix' | 'provided-section-plan';
  readonly coverage: 'prefix' | 'unknown';
  /** Observations from the actual existing generator; these are not exhaustion capabilities. */
  readonly generation: readonly GenerationStage[];
  readonly availablePlans: number;
  readonly attemptedPlans: number;
  readonly skippedPlans: number;
  readonly unattemptedPlans: number;
}
export interface ResourceOptimizationScope {
  /** A worker-local observational label, never a capability or a source identity substitute. */
  readonly domain: string;
  readonly profile: ResourceOptimizationProfile;
  readonly language: 'acyclic-program-v1';
  readonly metric: ResourceOptimizationMetric;
  readonly originalDepth: number;
  readonly goal: 'one-exact-literal-section-area-output';
  readonly declarations: 'checked-current-native-face-notation-free';
  readonly constructors: 'zero-only';
  readonly scale: 'plain';
  readonly coverage: NativeSectionDomainView['coverage'];
  readonly globalOptimality: 'not-claimed';
}
export interface ResourceOptimizationMathematicalView {
  readonly metric: ResourceOptimizationMetric;
  readonly lowerBound: number;
  readonly lowerEvidence: 'nonnegative-unit-prices' | 'checked-cnf-unsat';
  readonly upperBound?: number;
  readonly upperEvidence?: 'independently-checked-raw-witness';
  readonly infeasibilityEvidence?: 'complete-original-depth-all-paid-closure';
  readonly completion: 'no-incumbent' | 'open' | 'optimum' | 'infeasible';
}
export interface ResourceOptimizationPublishedView {
  readonly metric: ResourceOptimizationMetric;
  readonly cost: number;
  readonly locale: AppLocale;
  readonly language: 'acyclic-program-v1';
  readonly solution: Solution;
  readonly evidence: Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }> & { readonly replayLanguage: 'acyclic-program-v1' };
  /** A data snapshot for this original request; it cannot recreate a live receipt in another worker. */
  readonly authority: 'checked-request-snapshot';
  readonly optimality: 'same-finite-domain-minimum' | 'not-certified';
}
export interface ResourceOptimizationNativeAttempt {
  readonly metric: ResourceOptimizationMetric;
  readonly cost: number;
  readonly outcome: 'published' | 'native-refused' | 'publication-refused' | 'incomplete';
  readonly failure?: ResourceOptimizationFailure;
}
export interface ResourceOptimizationDecisionView {
  readonly domain?: string;
  readonly maximumCost: number;
  readonly status: 'sat' | 'checked-unsat' | 'inconclusive' | 'verification-failed';
  readonly checkedCost?: number;
  readonly failure?: ResourceOptimizationFailure;
  readonly compilation?: ResourceClosureEncodingStats;
  readonly runtime?: BrowserSatLedger;
  readonly decode?: ResourceClosureDecodeStats;
}
interface ResourceOptimizationSearchCounters {
  readonly compilation: SymbolicLimits;
  readonly compilationWork: number;
  readonly decodingWork: number;
  readonly decodingBytes: number;
  readonly finalizeWork: number;
  readonly runtimeSlices: number;
  readonly proofBytes: number;
  readonly modelBytes: number;
  readonly wasmBytesPeak: number;
  /** Explicit buffer estimate, separate from a measured browser VM heap. */
  readonly explicitJsBufferBytesPeak: number;
}
export interface ResourceOptimizationAccounting {
  readonly stop?: ResourceOptimizationFailure;
  readonly context?: ResourceOptimizationContextView;
  readonly acquisition?: ResourceOptimizationAcquisitionLedgerView;
  readonly input?: Readonly<{ fields: number; metadataBytes: number; borrowedBytes: number }>;
  readonly queryBinding?: Readonly<{ work: number; bytes: number }>;
  readonly source?: NativeBoxProgramSourceStats;
  readonly domain?: Readonly<{ work: number; bytes: number; nativeApplications: number; nativeOutputs: number }>;
  readonly admission?: ResourceClosureStats;
  readonly search?: ResourceOptimizationSearchCounters;
  readonly native?: NativeSectionProgramStats;
  readonly publication?: NativeSectionPublicationStats;
  /** Materialization plus its source authentication; work/bytes are cumulative, structural caps apply per wire. */
  readonly materialization?: Readonly<{ work: number; bytes: number }>;
  readonly qualificationAttempts?: Readonly<QualifiedNativeSectionAttemptLimits & { readonly limits: QualifiedNativeSectionAttemptLimits }>;
  readonly qualification?: Readonly<{
    readonly capture: Readonly<{ work: number; bytes: number }>;
    readonly compiler: Readonly<{ work: number; bytes: number }>;
    readonly erasure: Readonly<{ work: number; bytes: number }>;
    readonly monitor: Readonly<{ work: number; bytes: number }>;
    readonly conversion: Readonly<{ work: number; bytes: number }>;
    readonly adapter: Readonly<{ work: number; bytes: number }>;
  }>;
  readonly decisions: readonly ResourceOptimizationDecisionView[];
}
export interface ResourceOptimizationView {
  readonly binding: ResourceOptimizationBinding;
  readonly status: 'acquiring' | 'searching' | 'finished' | 'inconclusive' | 'unsupported' | 'cancelled' | 'binding-changed';
  /** Historical bounds/publication describe only this captured request; adoption requires a fresh private world observation. */
  readonly sourceObservation: 'not-admitted' | 'current' | 'historical' | 'invalidated';
  readonly scope?: ResourceOptimizationScope;
  readonly acquisition: ResourceOptimizationAcquisition;
  readonly mathematical?: ResourceOptimizationMathematicalView;
  readonly publication?: ResourceOptimizationPublishedView;
  readonly delivery: {
    readonly attempts: readonly ResourceOptimizationNativeAttempt[];
    readonly alternatives: 'not-exhausted';
  };
  readonly accounting: ResourceOptimizationAccounting;
  readonly stop?: ResourceOptimizationFailure;
}
