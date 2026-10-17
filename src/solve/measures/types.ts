/** Immutable native measure questions and bounded recipe preparation. */
import type { Rad } from '../../math/rad';
import type { LineRef, ProofContext, ProofSnapshot, Tetra, Triple } from '../claim/types';
import type { DistanceRecipe } from '../planning/distanceTypes';
import type { RouteCode } from '../routes';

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
export type MeasureRecipe = Omit<DistanceRecipe, 'auxiliaryAllowance' | 'argument'> & {
  readonly argument:
    | 'right-triangle'
    | 'base-altitude'
    | 'side-area'
    | 'trirectangular'
    | 'base-height'
    | 'box-corners'
    | 'midline-lengths'
    | 'affine-volume'
    | 'segment-metric'
    | 'isosceles-altitude'
    | 'parallel-projection'
    | 'directed-scale-ratio'
    | 'measured-lengths-ratio';
};
export interface MeasureStrategyInput {
  readonly question: MeasureQuestion;
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly route?: RouteCode;
}
export interface PreparedMeasurePlan {
  readonly recipe: MeasureRecipe;
  readonly snapshot: ProofSnapshot;
}
export interface PreparedMeasureTask {
  readonly status: 'ready';
  readonly question: MeasureQuestion;
  readonly context: ProofContext;
  readonly plans: readonly PreparedMeasurePlan[];
  readonly capability: { readonly partition: string; readonly recipeIds: readonly string[] };
}
export type MeasurePreparation =
  | PreparedMeasureTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'method' | 'source-mode' | 'closure' | 'route' | 'configuration' | 'plane-form';
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'definitions' | 'point-mismatch' };
