import { factKey, immutable } from '../claim/identity';
import type { Claim, ClaimPattern, LineRef, PlaneId, ProofContext, ProofSnapshot } from '../claim/types';
import type { DistanceRecipe } from '../planning/distanceTypes';

/** Private family contract until the separate public activation gate passes. */
export type PerpendicularKind = 'prove-lines-perpendicular' | 'prove-line-plane-perpendicular' | 'prove-planes-perpendicular';
export type PerpendicularQuestion =
  | { readonly kind: 'prove-lines-perpendicular'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'prove-line-plane-perpendicular'; readonly line: LineRef; readonly plane: PlaneId }
  | { readonly kind: 'prove-planes-perpendicular'; readonly first: PlaneId; readonly second: PlaneId };
export type PerpendicularConclusion = Extract<Claim, { kind: 'orthogonal-directions' | 'line-perp-plane' | 'planes-perpendicular' }>;
export type PerpendicularRecipe = DistanceRecipe;
export interface PerpendicularPlannerInput {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly question: PerpendicularQuestion;
}
export interface PreparedPerpendicularTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: PerpendicularQuestion;
  readonly context: ProofContext;
  readonly source: ProofSnapshot;
  readonly goal: ClaimPattern;
  readonly plans: readonly import('../planning/goalPlan').DistancePlan[];
  readonly capability: {
    readonly generation?: import('../planning/goalConstructions').GoalConstructionDiagnostics;
    readonly partition: string;
    readonly recipeIds: readonly string[];
    readonly sourceKind: import('../claim/types').FigureSource['kind'];
  };
}
export type PerpendicularPreparation =
  | PreparedPerpendicularTask
  | {
      readonly status: 'outside-framework';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
      readonly reason: 'method' | 'route' | 'plane-form' | 'source-mode' | 'closure' | 'configuration' | 'generation-budget';
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'definitions' | 'point-mismatch' };

/** Unoriented fact identity does not reorder the teacher's requested carriers. */
export function requestedPerpendicular(question: PerpendicularQuestion, claim: Claim): PerpendicularConclusion | null {
  const expected: PerpendicularConclusion =
    question.kind === 'prove-lines-perpendicular'
      ? { kind: 'orthogonal-directions', first: question.first, second: question.second }
      : question.kind === 'prove-line-plane-perpendicular'
        ? { kind: 'line-perp-plane', line: question.line, plane: question.plane }
        : { kind: 'planes-perpendicular', first: question.first, second: question.second };
  return factKey(claim) === factKey(expected) ? immutable(expected) : null;
}
