/** Authenticated measure questions adapted to the common source-owned runtime. */
import type { Rad } from '../../math/rad';
import type { LineRef, ProofContext, ProofSnapshot, Tetra, Triple } from '../claim/types';

export type MeasureQuestion =
  | { readonly kind: 'segment-length'; readonly segment: LineRef }
  | { readonly kind: 'segment-ratio'; readonly numerator: LineRef; readonly denominator: LineRef }
  | { readonly kind: 'triangle-area'; readonly triangle: Triple }
  | { readonly kind: 'tetrahedron-volume'; readonly tetra: Tetra };
export type MeasureKind = MeasureQuestion['kind'];
/** Squared exact measure; display takes its nonnegative root through the shared formatter. */
export interface MeasureValue {
  readonly squared: Rad;
}
export interface PreparedMeasureTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: MeasureQuestion;
  readonly context: ProofContext;
  /** Authenticated source; retained discovery owns its growing definition domain. */
  readonly source: ProofSnapshot;
}
export type MeasurePreparation =
  | PreparedMeasureTask
  | {
      readonly status: 'outside-framework';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
      readonly reason:
        'method' | 'source-mode' | 'closure' | 'intersection-source' | 'route' | 'configuration' | 'generation-budget' | 'plane-form';
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'definitions' | 'point-mismatch' };
