/** Private selected-body requests retain both UI identity and original semantic vertices. */
import type { RootSumTerm } from '../../math/format';
import type { Rad } from '../../math/rad';
import type { PartRole, ProofContext, ProofSnapshot, Square, Tetra, Triple } from '../claim/types';
import type { DistanceRecipe } from '../planning/distanceTypes';
import type { SelectedShape } from '../solids/selectedShape';
import type { SolveInput } from '../types';

export type PartKind = 'solid-volume' | 'solid-volume-ratio' | 'solid-surface-area' | 'polyhedron-kind';
/** Transitional seam until the public task adapter preserves ordered target fields. */
export type PartSolveInput = SolveInput & { readonly targetSlots?: Readonly<Record<string, string>> };
export interface PartBody {
  readonly id: string;
  readonly vertices: readonly string[];
  readonly displayOrder: readonly string[];
}
/** The strongest school name of a selected body that a certificate decides: a right prism or a pyramid with `n` base corners, or a regular tetrahedron. */
export interface PartBodyKind {
  readonly family: 'prism' | 'pyramid' | 'regular-tetrahedron';
  readonly n: number;
}
export type PartQuestion =
  | { readonly kind: 'polyhedron-kind'; readonly body: PartBody; readonly named: PartBodyKind }
  | { readonly kind: 'solid-volume'; readonly body: PartBody }
  | { readonly kind: 'solid-surface-area'; readonly body: PartBody }
  | { readonly kind: 'solid-volume-ratio'; readonly numerator: PartBody; readonly denominator: PartBody };
export type PartValue =
  { readonly squared: Rad } | { readonly ratio: Rad } | { readonly terms: readonly Readonly<RootSumTerm>[] } | PartBodyKind;
interface PyramidPartConfiguration {
  readonly family: 'pyramid';
  readonly whole: PartBody;
  readonly apex: string;
  readonly base: Square;
  readonly cut?: Square;
  readonly roles: Readonly<Record<string, PartRole>>;
}
interface TetraPartConfiguration {
  readonly family: 'tetra';
  readonly whole: PartBody;
  readonly tetra: Tetra;
  readonly cut?: Triple;
  readonly roles: Readonly<Record<string, PartRole>>;
}
/** A selected body that is a right prism or a pyramid over a convex base; any native figure may contain it. */
interface SelectedShapeConfiguration {
  readonly family: 'selected-shape';
  readonly whole: PartBody;
  readonly shapes: readonly SelectedShape[];
  readonly roles: Readonly<Record<string, PartRole>>;
}
export type PartConfiguration =
  | SelectedShapeConfiguration
  | TetraPartConfiguration
  | PyramidPartConfiguration
  | {
      readonly family: 'face-centres';
      readonly whole: PartBody;
      readonly equator: Square;
      readonly poles: readonly [string, string];
      readonly roles: Readonly<Record<string, PartRole>>;
    };
export type PartRecipe = Omit<DistanceRecipe, 'argument'> & {
  readonly argument:
    | 'selected-tetrahedron'
    | 'three-edge-partition'
    | 'identity'
    | 'pyramid-homothety'
    | 'face-centre-bipyramid'
    | 'selected-prism'
    | 'selected-pyramid';
};
export type PartPlanner = (snapshot: ProofSnapshot, question: PartQuestion) => readonly PartRecipe[];
export interface PreparedPartTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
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
  question.kind === 'solid-volume-ratio' ? [question.numerator, question.denominator] : [question.body];

/** A native figure and its explicitly selected parent can name the same mathematical body. */
export const samePartBody = (first: PartBody, second: PartBody): boolean =>
  first.vertices.length === second.vertices.length && first.vertices.every((vertex) => second.vertices.includes(vertex));
