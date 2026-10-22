/** Goal-independent extension fragments for checked angle arguments. */
import type { Application, PointId, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { createMathTemplate, MathApplicationContext, MathFragment } from './math';
import type { AngleValue } from '../claim/types';

export type MathRuntime = ReturnType<typeof createMathTemplate>;
export interface AngleMathFragment extends MathFragment {
  /** Actual proved semantic rays; no implicit opposite ray or supplementary-angle drawing. */
  readonly angles?: readonly { readonly at: PointId; readonly first: PointId; readonly second: PointId; readonly value?: AngleValue }[];
}
export type AngleFragmentRenderer = (app: Application, context: MathApplicationContext) => AngleMathFragment | null;
export type AngleFragmentProfile = (app: Application, consumed: ReadonlyMap<string, ReadonlySet<number>>) => number | null;
export type AngleTemplateFactory = (snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime) => AngleFragmentRenderer;
