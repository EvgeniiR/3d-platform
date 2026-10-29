/** Immutable whole-native-solid requests; selected hulls are a different capability. */
import type { Rad } from '../../math/rad';
import type { RootSumTerm } from '../../math/format';
import type { ProofContext, ProofSnapshot } from '../claim/types';
import type { DistanceRecipe } from '../planning/distanceTypes';

export type SolidKind = 'solid-volume' | 'solid-surface-area';
export interface SolidQuestion {
  readonly kind: SolidKind;
  readonly target: 'figure';
  readonly vertices: readonly string[];
}
export type SolidValue = { readonly squared: Rad } | { readonly terms: readonly Readonly<RootSumTerm>[] };
export type SolidRecipe = Omit<DistanceRecipe, 'argument'> & {
  readonly argument: 'native-base-height' | 'native-octahedron' | 'native-tetrahedron' | 'native-face-sum';
};
export interface SolidStrategyInput {
  readonly question: SolidQuestion;
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
}
export type SolidPlanner = (input: SolidStrategyInput) => readonly SolidRecipe[];
export interface PreparedSolidTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: SolidQuestion;
  readonly context: ProofContext;
  /** Authenticated source and question precede every discovery or optional acceleration. */
  readonly source: ProofSnapshot;
  readonly plans: readonly { readonly recipe: SolidRecipe; readonly snapshot: ProofSnapshot }[];
  readonly capability: { readonly partition: string; readonly recipeIds: readonly string[] };
}
export type SolidPreparation =
  | PreparedSolidTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'kind' | 'method' | 'route' | 'target' | 'source-mode' | 'configuration';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'definitions' | 'point-mismatch' };
