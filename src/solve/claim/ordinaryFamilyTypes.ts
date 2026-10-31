/** Source, theorem language and publication policies have independent ownership; no prepared plan grants any of them. */
import type { IncrementalGeometryCursor, IncrementalGeometryView } from '../rules/incrementalGeometry';
import type { CheckedFragmentData } from './checkedFragments';
import type { CompetitionRequest } from './competition';
import type {
  Claim,
  ClaimPattern,
  GoalProofPolicy,
  ProofContext,
  ProofSnapshot,
  RenderPlan,
  RenderPolicy,
  ReplayedProof,
  RuleRegistry,
  RuleSpec,
  SearchLimits,
  SourceAuthority,
} from './types';

export interface OrdinaryFamilyTask {
  readonly owner: string;
  readonly source: ProofSnapshot;
  readonly context: ProofContext;
  readonly goal?: ClaimPattern;
  readonly question?: unknown;
  /** Alternative value-free target roles, independently checked by the same final goal policy. */
  readonly goals?: readonly ClaimPattern[];
}
export interface OrdinaryCertificateProducer {
  readonly id: string;
  readonly progress?: () => { readonly state: 'running' | 'closed' | 'resource'; readonly caps?: readonly string[] };
  /** Specialized exact boundary/finite algorithms supply original checked applications, never source authority. */
  acquire(view: {
    readonly source: ProofSnapshot;
    readonly snapshot: () => ProofSnapshot;
    readonly spend: () => boolean;
  }): Iterator<CheckedFragmentData | undefined, void>;
}
export interface OrdinarySessionRequest {
  readonly task: OrdinaryFamilyTask;
  readonly rules: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly limits?: Partial<SearchLimits>;
  /** The head start of structural alternatives over general-purpose tools (`planning/incrementalSearch.ts`); zero admits the tools at once. */
  readonly structureFirst?: number;
  /** Names a search that differs from the ordinary one of the same question (a rival without a tool), so that it has its own session. */
  readonly variant?: string;
  readonly discovery?: (view: IncrementalGeometryView) => IncrementalGeometryCursor;
  readonly stableChecks?: readonly RuleSpec['check'][];
  readonly producers?: readonly OrdinaryCertificateProducer[];
  readonly sourceIdentity?: (snapshot: ProofSnapshot) => string;
  readonly refreshSource?: (current: ProofSnapshot, source: ProofSnapshot) => ProofSnapshot | null;
  readonly rootGoals?: (snapshot: ProofSnapshot, facts: readonly Claim[], spend: () => boolean) => readonly ClaimPattern[];
  /** Checked alternate role bindings may answer the same semantic target after legitimate definition reuse. */
  readonly acceptsRoot?: (claim: Claim) => boolean;
}
export interface OrdinaryFamilyRequest<Value> extends OrdinarySessionRequest {
  readonly candidateBudget?: number;
  readonly goalPolicy: (snapshot: ProofSnapshot) => GoalProofPolicy;
  readonly renderPolicy: (snapshot: ProofSnapshot) => RenderPolicy;
  readonly finalize: (snapshot: ProofSnapshot, proof: ReplayedProof, plan: RenderPlan) => unknown;
  readonly readValue: (claim: Claim) => Value | null;
  readonly equalValues: (first: Value, second: Value) => boolean;
  readonly teaching?: CompetitionRequest<Value>['teaching'];
  readonly gaps?: (finalized: unknown) => readonly string[];
}
