/** Private selected-body requests retain both UI identity and original semantic vertices. */
import type { Rad } from '../../math/rad';
import type { PartRole, ProofContext, ProofSnapshot, Tetra, Triple } from '../claim/types';
import type { DistanceRecipe } from '../planning/distanceTypes';
import type { SolveInput } from '../types';

export type PartKind = 'solid-volume' | 'solid-volume-ratio';
/** Transitional seam until the public task adapter preserves ordered target fields. */
export type PartSolveInput = SolveInput & { readonly targetSlots?: Readonly<Record<string, string>> };
export interface PartBody {
  readonly id: string;
  readonly vertices: readonly string[];
  readonly displayOrder: readonly string[];
}
export type PartQuestion =
  | { readonly kind: 'solid-volume'; readonly body: PartBody }
  | { readonly kind: 'solid-volume-ratio'; readonly numerator: PartBody; readonly denominator: PartBody };
export type PartValue = { readonly squared: Rad } | { readonly ratio: Rad };
export interface PartConfiguration {
  readonly whole: PartBody;
  readonly tetra: Tetra;
  readonly cut?: Triple;
  readonly roles: Readonly<Record<string, PartRole>>;
}
export type PartRecipe = Omit<DistanceRecipe, 'argument'> & {
  readonly argument: 'selected-tetrahedron' | 'three-edge-partition' | 'identity';
};
export interface PreparedPartTask {
  readonly status: 'ready';
  readonly question: PartQuestion;
  readonly context: ProofContext;
  readonly plans: readonly { readonly recipe: PartRecipe; readonly snapshot: ProofSnapshot }[];
  readonly capability: { readonly partition: string; readonly recipeIds: readonly string[] };
}
export type PartPreparation =
  | PreparedPartTask
  | { readonly status: 'outside-framework'; readonly reason: 'kind' | 'method' | 'route' | 'target' | 'source-mode' | 'configuration' }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'definitions' | 'point-mismatch' };

export const requestedBodies = (question: PartQuestion): readonly PartBody[] =>
  question.kind === 'solid-volume' ? [question.body] : [question.numerator, question.denominator];
