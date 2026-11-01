/** Private selected-body requests retain both UI identity and original semantic vertices. */
import type { RootSumTerm } from '../../math/format';
import type { Rad } from '../../math/rad';
import type { ProofContext, ProofSnapshot } from '../claim/types';
import type { PartBodyKind, PartQuestion, PartConfiguration } from '../rules/partRoles';
export type { PartBody, PartBodyKind, PartQuestion, PartConfiguration } from '../rules/partRoles';
export { requestedBodies, samePartBody } from '../rules/partRoles';
import type { SolveInput } from '../types';

export type PartKind = 'solid-volume' | 'solid-volume-ratio' | 'solid-surface-area' | 'polyhedron-kind';
/** Ordered body fields remain separate from the primary target alias. */
export type PartSolveInput = SolveInput & { readonly targetSlots?: Readonly<Record<string, string>> };
export type PartValue =
  { readonly squared: Rad } | { readonly ratio: Rad } | { readonly terms: readonly Readonly<RootSumTerm>[] } | PartBodyKind;
/** Authenticated selected-body meaning is independent of any discovery plan or publication route. */
export interface PreparedPartSource {
  readonly status: 'ready';
  readonly question: PartQuestion;
  readonly context: ProofContext;
  readonly snapshot: ProofSnapshot;
  readonly scene: NonNullable<PartSolveInput['scene']>;
  readonly selected: readonly string[];
  readonly configuration: PartConfiguration;
}
export type PartPreparation =
  | PreparedPartSource
  | {
      readonly status: 'outside-framework';
      readonly reason: 'kind' | 'method' | 'route' | 'target' | 'source-mode' | 'closure' | 'configuration';
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'definitions' | 'point-mismatch' };
