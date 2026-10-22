/** Closed school display vocabulary. None of these records is a mathematical premise. */
import type { Rad } from '../../math/rad';
import type { Rat } from '../../math/rational';
import type { Application, EvidenceRef, LineRef, PointRecord, ReplayedProof, RuleBinding } from './types';

export type SchoolSourceLengthSelector =
  | { readonly kind: 'tetrahedron-edge'; readonly index: 0 | 1 | 2 | 3 | 4 | 5 }
  | { readonly kind: 'box-edge'; readonly axis: 0 | 1 | 2 }
  | { readonly kind: 'regular-side' | 'prism-height' | 'regular-edge' };
export type SchoolScalarSlot =
  | { readonly kind: 'claim-scalar'; readonly ref: EvidenceRef; readonly field: 'value' | 't' | 'cosSquared' | 'scale' }
  | { readonly kind: 'surface-radicand' | 'surface-coefficient'; readonly ref: EvidenceRef; readonly term: number }
  | { readonly kind: 'source-length'; readonly ref: EvidenceRef; readonly selector: SchoolSourceLengthSelector };

/** Canonical is the total scalar fallback; operands uses only enumerated existing theorem identities. */
export type SchoolPresentationMode = 'canonical' | 'operands';
export type SchoolPresentationPayload =
  | { readonly kind: 'operation'; readonly phase: 'whole' | 'formula' | 'completion' }
  | { readonly kind: 'substitution'; readonly premise: number }
  | { readonly kind: 'scalar-prefix'; readonly slot: SchoolScalarSlot; readonly prefixEnd: number; readonly previous: string | null }
  | { readonly kind: 'scalar-alias'; readonly slot: SchoolScalarSlot; readonly prefix: string }
  | { readonly kind: 'surface-term'; readonly ref: EvidenceRef; readonly term: number }
  | { readonly kind: 'surface-face-group'; readonly ref: EvidenceRef; readonly premises: readonly number[] }
  | {
      readonly kind: 'surface-prefix';
      readonly ref: EvidenceRef;
      readonly basis: 'canonical' | 'faces';
      readonly prefixEnd: number;
      readonly previous: string | null;
    }
  | {
      readonly kind: 'result';
      readonly ref: EvidenceRef;
      readonly form:
        | 'scalar'
        | 'positive-root'
        | 'source-length'
        | 'rectangle-product'
        | 'regular-fan'
        | 'area-transfer'
        | 'surface-sum'
        | 'surface-faces';
    };
/** Opt-in finite episode metadata extends this display language, never the theorem registry. */
export type SchoolExplanationProfileId = 'perpendicular-distance-pythagoras-v1';
export type SchoolExplanationRule =
  | 'source.admit'
  | 'definition.box'
  | 'incidence.definition'
  | 'incidence.line-in-plane'
  | 'perpendicular.two-directions'
  | 'metric.pythagoras'
  | 'metric.pythagoras-converse'
  | 'distance.perpendicular';
export interface SchoolExplanationObligation {
  readonly profile: SchoolExplanationProfileId;
  readonly roles: Extract<RuleBinding, { kind: SchoolExplanationRule }>;
  /** Concrete output identities; equal-valued or coincident objects are not interchangeable. */
  readonly conclusions: readonly EvidenceRef[];
  /** Ordered premise roles, including repeated references. */
  readonly premises: readonly EvidenceRef[];
  readonly definitions: readonly { readonly point: string; readonly definition: PointRecord['definition'] }[];
  readonly scalars: readonly SchoolScalarSlot[];
  readonly witnesses: {
    readonly points: readonly string[];
    readonly segments: readonly LineRef[];
    readonly planes: readonly string[];
  };
}
export interface SchoolPresentationNode {
  readonly id: string;
  readonly owner: string;
  /** Derived once at the owner's first fragment, never supplied by a scalar definition. */
  readonly introduces: readonly string[];
  readonly payload: SchoolPresentationPayload;
  readonly explanation?: SchoolExplanationObligation;
}
export interface SchoolPresentation {
  readonly explanationProfile?: SchoolExplanationProfileId;
  /** Template-profile overflow may request the same closed phases even for short scalar slots. */
  readonly expandOwners: readonly string[];
  readonly mode: SchoolPresentationMode;
  readonly nodes: readonly SchoolPresentationNode[];
}
export type SchoolScalarReference =
  | { readonly kind: 'literal'; readonly slot: SchoolScalarSlot }
  | { readonly kind: 'term'; readonly slot: SchoolScalarSlot; readonly index: number }
  | { readonly kind: 'symbol'; readonly node: string; readonly symbol: string }
  | { readonly kind: 'evidence'; readonly ref: EvidenceRef; readonly quantity: 'scalar' | 'positive-root' | 'surface' };
/** Flat, finite identities only; no caller expressions, callbacks, TeX or coordinate casts. */
export type SchoolDisplayValue =
  | { readonly kind: 'scalar' | 'positive-root'; readonly value: SchoolScalarReference }
  | { readonly kind: 'sum' | 'product'; readonly values: readonly SchoolScalarReference[] }
  | { readonly kind: 'multiple' | 'weighted-root'; readonly coefficient: Rat; readonly value: SchoolScalarReference };
export interface SchoolScalarRecord {
  readonly slot: SchoolScalarSlot;
  readonly value: Rad;
  readonly valueKey: string;
  readonly termCount: number;
}
export interface SchoolScalarDefinition {
  readonly node: string;
  readonly symbol: string;
  readonly owner: string;
  readonly value: SchoolDisplayValue;
  readonly slot?: SchoolScalarSlot;
  /** Exact canonical coverage [0,prefixEnd), including signs. */
  readonly prefixEnd?: number;
  readonly result?: EvidenceRef;
}
export interface SchoolNodeMetadata {
  readonly dependencies: readonly string[];
  readonly symbolDefinitions: readonly string[];
  readonly symbolUses: readonly string[];
  readonly pointUses: readonly string[];
  readonly cueOwner: string;
  readonly covers: readonly EvidenceRef[];
  /** Whole/formula wording remains the consumer's registered template obligation. */
  readonly profile:
    | { readonly kind: 'template'; readonly owner: string; readonly phase: 'whole' | 'formula' | 'completion' }
    | { readonly kind: 'scalar'; readonly physicalRows: 1; readonly summands: number };
  readonly value?: SchoolDisplayValue;
}
export interface CheckedSchoolPresentation extends SchoolPresentation {
  readonly kind: 'checked-school-presentation';
  readonly snapshot: string;
  readonly root: EvidenceRef;
  /** Original unique mathematical applications and cost. No display-node charge. */
  readonly proof: ReplayedProof;
  readonly owners: ReadonlyMap<string, Application>;
  readonly metadata: ReadonlyMap<string, SchoolNodeMetadata>;
  readonly scalars: ReadonlyMap<string, SchoolScalarRecord>;
  readonly symbols: ReadonlyMap<string, SchoolScalarDefinition>;
  readonly aliases: ReadonlyMap<string, SchoolScalarReference>;
  readonly results: ReadonlyMap<string, SchoolScalarReference>;
  readonly coverage: ReadonlyMap<string, string>;
  readonly completion: ReadonlyMap<string, string>;
  readonly introductions: ReadonlyMap<string, string>;
  readonly signatures: ReadonlyMap<string, string>;
  readonly rootCompletion: string;
  readonly cost: number;
}
