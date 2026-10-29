/** Source-owned measure questions; finite proposal types remain available to optional accelerators. */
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
  /** Four explicit parallel-projection/trace points are reserved for the admitted affine ratio family. */
  readonly auxiliaryAllowance?: 4;
  readonly argument:
    | 'parallel-projection-ratio'
    | 'right-triangle'
    | 'base-altitude'
    | 'side-area'
    | 'common-height-area'
    | 'trirectangular'
    | 'base-height'
    | 'box-corners'
    | 'midline-lengths'
    | 'affine-volume'
    | 'segment-metric'
    | 'isosceles-altitude'
    | 'parallel-projection'
    | 'directed-scale-ratio'
    | 'measured-lengths-ratio'
    | 'goal-graph';
};
export interface MeasureStrategyInput {
  readonly question: MeasureQuestion;
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly route?: RouteCode;
}
export interface PreparedMeasureRecipePlan {
  readonly recipe: MeasureRecipe;
  readonly snapshot: ProofSnapshot;
  readonly goalGraph?: import('../planning/goalGraph').FiniteGoalGraph;
  readonly plan?: never;
}
export interface PreparedMeasureGoalPlan {
  readonly plan: import('../planning/goalPlan').GoalPlanDescriptor;
  readonly snapshot: ProofSnapshot;
  readonly goalGraph: import('../planning/goalGraph').FiniteGoalGraph;
  readonly recipe?: never;
}
export type PreparedMeasurePlan = PreparedMeasureRecipePlan | PreparedMeasureGoalPlan;
export interface PreparedMeasureTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: MeasureQuestion;
  readonly context: ProofContext;
  /** Authenticated source; retained discovery owns its growing definition domain. */
  readonly source?: ProofSnapshot;
  /** Compatibility payload for explicit finite proposal clients; production preparation leaves it empty. */
  readonly plans: readonly PreparedMeasurePlan[];
  readonly capability: {
    readonly generation?: import('../planning/goalConstructions').GoalConstructionDiagnostics;
    readonly partition: string;
    readonly recipeIds: readonly string[];
  };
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
