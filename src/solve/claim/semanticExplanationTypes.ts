/** Proposed mathematical display data; no localized text or self-issued validity flags. */
import type { SchoolArithmeticExplanation, SchoolArithmeticExpression } from './arithmeticWork';
import type { Claim, EvidenceRef, PointDefinition, RuleBinding, SourceFact } from './types';

/** Angle closure displays the computed squared cosine, its signed cosine and the exact angle reading. */
export type SemanticReading =
  'predicate' | 'squared' | 'scalar' | 'positive-root' | 'cos-squared' | 'cosine' | 'sine' | 'degrees' | 'angle' | 'surface-sum';
/** A surface sum can retain exact formal radicals beyond the coordinate field. */
export interface SemanticSurfaceSum {
  readonly operands: readonly { readonly evidence: EvidenceRef; readonly claim: Extract<Claim, { kind: 'polygon-area-sq' }> }[];
  readonly conclusion: EvidenceRef;
  readonly terms: Extract<Claim, { kind: 'solid-surface-area' }>['terms'];
}
export interface SemanticAssertion {
  readonly evidence: EvidenceRef;
  /** Exact objects, orientation and quantity; equal values do not authorize another object. */
  readonly claim: Claim;
  readonly reading: SemanticReading;
  /** Optional substitution from the independently reconstructed school arithmetic DAG. */
  readonly expression?: number;
}
export interface SemanticPremise extends SemanticAssertion {
  /** Original ordered theorem role; repeated roles remain distinct. */
  readonly role: number;
}
export interface SemanticInference {
  readonly owner: string;
  readonly rule: string;
  readonly binding: RuleBinding;
  readonly premises: readonly SemanticPremise[];
  readonly conclusions: readonly EvidenceRef[];
  readonly arithmetic: SchoolArithmeticExplanation['applications'][number];
  readonly definitions: readonly { readonly point: string; readonly origin: 'given' | 'auxiliary'; readonly definition: PointDefinition }[];
  readonly source?: { readonly id: string; readonly fact: SourceFact };
  readonly surfaceSum?: SemanticSurfaceSum;
}
export interface SemanticIntroduction {
  readonly point: string;
  readonly owner: string;
  readonly definition: PointDefinition;
  readonly parents: readonly string[];
}
export interface SemanticExplanationNode {
  readonly id: string;
  readonly owners: readonly string[];
  readonly dependencies: readonly string[];
  readonly introductions: readonly SemanticIntroduction[];
  readonly assertions: readonly SemanticAssertion[];
  readonly inferences: readonly SemanticInference[];
  /** All hidden intermediate theorem work in this compressed mathematical paragraph. */
  readonly compression: { readonly kind: 'inference-chain'; readonly support: readonly string[] };
}
export interface SemanticExplanation {
  readonly contract: 'semantic-explanation-v1';
  readonly expressions: readonly SchoolArithmeticExpression[];
  readonly nodes: readonly SemanticExplanationNode[];
}
export interface SemanticExplanationGap {
  readonly kind: 'assertion' | 'premise' | 'inference' | 'expression' | 'arithmetic' | 'unsupported';
  readonly node?: string;
  readonly owner?: string;
  readonly evidence?: EvidenceRef;
  readonly detail: string;
}
export interface CheckedSemanticExplanation {
  readonly proposal: SemanticExplanation;
  readonly nodes: readonly SemanticExplanationNode[];
  readonly expressions: readonly SchoolArithmeticExpression[];
  /** Content omissions remain explicit through selection and retained publication evidence. */
  readonly gaps: readonly SemanticExplanationGap[];
  readonly coverage: {
    readonly applications: number;
    readonly requiredAssertions: number;
    readonly checkedAssertions: number;
    readonly orderedPremises: number;
    readonly checkedPremises: number;
  };
}
