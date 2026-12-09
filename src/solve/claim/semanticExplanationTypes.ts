/** Proposed mathematical display data; no localized text or self-issued validity flags. */
import type { SchoolArithmeticExplanation, SchoolArithmeticExpression } from './arithmeticWork';
import type { OctahedralTetrahedronVolume } from './octahedralTetrahedron';
import type { PyramidCentreSection, PyramidMedianSection } from './pyramidMedianSection';
import type { Claim, Cycle, EvidenceRef, LineRef, PointDefinition, RuleBinding, SourceFact, Square, Triple } from './types';

/** Angle closure displays the computed squared cosine, its signed cosine and the exact angle reading. */
export type SemanticReading =
  'predicate' | 'squared' | 'scalar' | 'positive-root' | 'cos-squared' | 'cosine' | 'sine' | 'degrees' | 'angle' | 'surface-sum';
/** A surface sum can retain exact formal radicals beyond the coordinate field. */
interface SemanticSurfaceSum {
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
interface SemanticPremise extends SemanticAssertion {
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
  /** The complete base chord of a triangular section through a source pyramid's apex. */
  readonly pyramidSectionChord?: { readonly apex: string; readonly chord: LineRef };
  /** Native face whose side supports the two half-plane witnesses, with optional division carrier. */
  readonly nativeDihedralSides?: readonly {
    readonly point: string;
    readonly ray: string;
    readonly face: Cycle;
    readonly side?: LineRef;
  }[];
  /** A square inside the figure whose adjacent sides supply the checked right angle. */
  readonly rightAngleSquare?: Square;
  /** The two other octahedron vertices equidistant from the vertices of this central square. */
  readonly octahedronSquareAxis?: LineRef;
  /** A principal diagonal equal to a diagonal of the declared equatorial square. */
  readonly octahedronDiagonal?: {
    readonly base: Square;
    readonly diagonal: LineRef;
    readonly axis: LineRef;
    readonly edge: LineRef;
    readonly squaredEdge: Extract<Claim, { kind: 'length-sq' }>['value'];
  };
  /** The selected central square, perpendicular and radius justify a tetrahedron in the original octahedron. */
  readonly octahedralTetrahedron?: OctahedralTetrahedronVolume;
  readonly medianSection?: PyramidMedianSection;
  readonly centreSection?: PyramidCentreSection;
  /** A sequence of opposite sides in rectangular faces explicitly connecting two native edge directions. */
  readonly boxEdgePath?: readonly LineRef[];
  /** The two intersecting face edges that certify the normal at a box vertex. */
  readonly boxNormalEdges?: readonly [LineRef, LineRef];
  /** Face and edge direction certified by the original box declaration. */
  readonly boxDiagonalNormal?: { readonly face: Triple; readonly normal: LineRef; readonly diagonal: LineRef };
  /** The two segments proved parallel by a translation between opposite faces of the source box. */
  readonly boxFaceDiagonals?: readonly [LineRef, LineRef];
}
interface SemanticIntroduction {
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
