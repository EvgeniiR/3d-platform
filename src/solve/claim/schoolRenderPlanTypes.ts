/** Additive school continuation seam; legacy application-only consumers keep RenderPlan. */
import type { GraphBlockTemplate, GraphRenderedProof, GraphRenderBlock, GraphRenderPlan } from './renderGraphTypes';
import type { CheckedSchoolPresentation, SchoolPresentationMode, SchoolPresentationNode } from './schoolPresentationTypes';
import type { BlockTemplate, ProofSnapshot, RenderPlan, RenderPlanOptions, ReplayedProof } from './types';

export interface SchoolContinuationPlan extends GraphRenderPlan<SchoolPresentationNode> {
  readonly kind: 'school-continuation';
  readonly presentation: CheckedSchoolPresentation;
  readonly rootCompletion: string;
}
/** The only blocks/count on either branch are the final printed blocks. */
export type SchoolRenderPlan = RenderPlan | SchoolContinuationPlan;
export interface SchoolPresentationSelection {
  readonly mode: SchoolPresentationMode;
  readonly expandOwners?: readonly string[];
}
export interface SchoolContinuationPolicy {
  readonly id: string;
  /** Pure profile decision. Null preserves the complete original legacy planning path. */
  select(snapshot: ProofSnapshot, proof: ReplayedProof): SchoolPresentationSelection | null;
  /** Groups partition all node IDs exactly once and absorb whole existing blocks, as checked by C0. */
  group?(
    blocks: readonly GraphRenderBlock<SchoolPresentationNode>[],
    presentation: CheckedSchoolPresentation,
  ): readonly (readonly string[])[];
  /** Partitions contain node IDs, covering this block exactly once. */
  split?(block: GraphRenderBlock<SchoolPresentationNode>, presentation: CheckedSchoolPresentation): readonly (readonly string[])[];
}
export interface SchoolRenderPlanOptions extends RenderPlanOptions {
  readonly schoolPresentation?: SchoolContinuationPolicy;
}
export interface SchoolRenderTemplates {
  readonly legacy: BlockTemplate;
  /** The checker supplies the actual immutable nodes and derived scalar metadata. */
  readonly continuation: (presentation: CheckedSchoolPresentation) => GraphBlockTemplate<SchoolPresentationNode>;
}
/** Deliberately distinct from legacy application-ID diagnostics; public serialization is a separate seam. */
export interface SchoolContinuationRenderedProof extends Pick<GraphRenderedProof, 'steps' | 'names'> {
  readonly kind: 'school-continuation';
  readonly presentation: CheckedSchoolPresentation;
  readonly nodeDiagnostics: GraphRenderedProof['diagnostics'];
}
export type SchoolRenderedProof = GraphRenderedProof | SchoolContinuationRenderedProof;
