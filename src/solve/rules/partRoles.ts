/** Semantic selected-body requests and source roles shared by original declarations and family adapters. */
import type { PartRole, Square, Tetra, Triple } from '../claim/types';
import type { SelectedShape } from './selectedShapeInventory';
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
export const requestedBodies = (question: PartQuestion): readonly PartBody[] =>
  question.kind === 'solid-volume-ratio' ? [question.numerator, question.denominator] : [question.body];

/** A native figure and its explicitly selected parent can name the same mathematical body. */
export const samePartBody = (first: PartBody, second: PartBody): boolean =>
  first.vertices.length === second.vertices.length && first.vertices.every((vertex) => second.vertices.includes(vertex));

/** Source identity keeps the selected object and vertices; display order belongs to presentation. */
export const sameRequestedPartBody = (first: PartBody, second: PartBody) => first.id === second.id && samePartBody(first, second);
export function partQuestionMathematics(question: PartQuestion) {
  const body = (value: PartBody) => ({ id: value.id, vertices: [...value.vertices].sort() });
  return question.kind === 'solid-volume-ratio'
    ? { kind: question.kind, numerator: body(question.numerator), denominator: body(question.denominator) }
    : { kind: question.kind, body: body(question.body), ...(question.kind === 'polyhedron-kind' ? { named: question.named } : {}) };
}
