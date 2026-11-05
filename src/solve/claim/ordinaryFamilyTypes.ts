import type { ExtensibleInferenceWorkspace } from './inferenceWorkspace';
/** Source, theorem language and publication policies have independent ownership; no prepared plan grants any of them. */
import type { IncrementalGeometryCursor, IncrementalGeometryView, IncrementalSourceCursor } from '../rules/incrementalGeometry';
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
  RuleId,
  RuleSpec,
  SearchLimits,
  SourceAuthority,
} from './types';

export interface OrdinaryFamilyTask {
  /** Semantic policy version: source admission, root reading and discovery semantics share this identity. */
  readonly owner: string;
  readonly source: ProofSnapshot;
  readonly context: ProofContext;
  readonly goal?: ClaimPattern;
  readonly question?: unknown;
  /** Alternative value-free target roles, independently checked by the same final goal policy. */
  readonly goals?: readonly ClaimPattern[];
  /** Restrict proposed root producers; the final goal policy still verifies the checked rule and target. */
  readonly rootRules?: readonly RuleId[];
}
export interface OrdinaryDiscoveryProducer {
  readonly id: string;
  readonly progress?: () => { readonly state: 'running' | 'closed' | 'resource'; readonly caps?: readonly string[] };
  acquire(view: Omit<IncrementalGeometryView, 'goal'> & { readonly source: ProofSnapshot }): IncrementalSourceCursor;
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
  /** The session is a deep repair of a first proof: see `repair` of `createIncrementalSearch`. */
  readonly repair?: true;
  /** The allowance a restricted rival was created with: a session is reused only for the same one, so a larger allowance never leaks into a smaller one. */
  readonly allowance?: number;
  /** A workspace whose checked applications the search starts from; see `seedWorkspace`. */
  readonly seed?: ExtensibleInferenceWorkspace;
  readonly discovery?: (view: IncrementalGeometryView) => IncrementalGeometryCursor;
  readonly stableChecks?: readonly RuleSpec['check'][];
  readonly discoveryProducers?: readonly OrdinaryDiscoveryProducer[];
  readonly sourceIdentity?: (snapshot: ProofSnapshot) => string;
  readonly refreshSource?: (current: ProofSnapshot, source: ProofSnapshot) => ProofSnapshot | null;
  readonly rootGoals?: (snapshot: ProofSnapshot, facts: readonly Claim[], spend: () => boolean) => readonly ClaimPattern[];
  /** Checked alternate role bindings may answer the same semantic target after legitimate definition reuse. */
  readonly acceptsRoot?: (claim: Claim) => boolean;
}
export interface OrdinaryFamilyRequest<Value> extends OrdinarySessionRequest {
  readonly goalPolicy: (snapshot: ProofSnapshot) => GoalProofPolicy;
  readonly renderPolicy: (snapshot: ProofSnapshot) => RenderPolicy;
  readonly finalize: (snapshot: ProofSnapshot, proof: ReplayedProof, plan: RenderPlan) => unknown;
  readonly readValue: (claim: Claim) => Value | null;
  readonly equalValues: (first: Value, second: Value) => boolean;
  readonly teaching?: CompetitionRequest<Value>['teaching'];
  readonly gaps?: (finalized: unknown) => readonly string[];
}
