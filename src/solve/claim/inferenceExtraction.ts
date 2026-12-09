/** Shared graph records and concrete evidence references for checked inference. */
export interface InferenceEdge {
  readonly id: number;
  readonly premises: readonly number[];
  readonly outputs: readonly number[];
  readonly estimate: number;
  /** Checked constructor outputs, used only to retain diverse concrete supports. */
  readonly introduces?: readonly string[];
}
export interface InferenceGraph {
  readonly namespace: object;
  readonly edges: readonly InferenceEdge[];
  producers(fact: number): readonly { readonly inference: number; readonly output: number }[];
}
export interface InferenceSupport {
  readonly namespace: object;
  readonly edge: InferenceEdge;
  readonly inference: number;
  readonly premises: readonly InferenceSupportRef[];
}
export interface InferenceSupportRef {
  readonly node: InferenceSupport;
  readonly output: number;
}
