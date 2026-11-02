/** Immutable whole-native-solid requests; selected hulls are a different capability. */
import type { Rad } from '../../math/rad';
import type { RootSumTerm } from '../../math/format';
import type { ProofContext, ProofSnapshot } from '../claim/types';

export type SolidKind = 'solid-volume' | 'solid-surface-area';
export interface SolidQuestion {
  readonly kind: SolidKind;
  readonly target: 'figure';
  readonly vertices: readonly string[];
}
export type SolidValue = { readonly squared: Rad } | { readonly terms: readonly Readonly<RootSumTerm>[] };
export interface PreparedSolidTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: SolidQuestion;
  readonly context: ProofContext;
  /** Authenticated source and question precede every discovery or optional acceleration. */
  readonly source: ProofSnapshot;
}
export type SolidPreparation =
  | PreparedSolidTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'kind' | 'method' | 'route' | 'target' | 'source-mode' | 'configuration';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'definitions' | 'point-mismatch' };
