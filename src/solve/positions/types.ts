import { factKey } from '../claim/identity';
import type { Claim, ClaimPattern, LineRef, ProofContext, ProofSnapshot } from '../claim/types';
import type { DistanceRecipe, PreparedDistancePlan } from '../planning/distanceTypes';
import type { SolveInput } from '../types';

export type PositionKind =
  | 'prove-lines-parallel'
  | 'prove-line-plane-parallel'
  | 'prove-planes-parallel'
  | 'prove-lines-skew'
  | 'lines-position'
  | 'prove-segments-concurrent';
/** Preserve the teacher's ordered carriers; canonicalization belongs to fact identity. */
export type PositionQuestion =
  | { readonly kind: 'prove-lines-parallel' | 'prove-lines-skew' | 'lines-position'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'prove-line-plane-parallel'; readonly line: LineRef; readonly plane: string }
  | { readonly kind: 'prove-planes-parallel'; readonly first: string; readonly second: string }
  | { readonly kind: 'prove-segments-concurrent'; readonly segments: Extract<Claim, { kind: 'segments-concurrent' }>['segments'] };
export type PositionConclusion = Extract<
  Claim,
  { kind: 'line-position' | 'line-plane-parallel' | 'planes-parallel' | 'segments-concurrent' }
>;
export type PositionRecipe = DistanceRecipe;
export interface PositionPlannerInput {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly question: Exclude<PositionQuestion, { kind: 'prove-segments-concurrent' }>;
  readonly route?: SolveInput['route'];
}
export interface PreparedPositionTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: PositionQuestion;
  readonly context: ProofContext;
  readonly source: ProofSnapshot;
  readonly goal: ClaimPattern;
  readonly goals: readonly ClaimPattern[];
  readonly plans: readonly PreparedDistancePlan[];
  readonly capability: {
    readonly partition: string;
    readonly recipeIds: readonly string[];
    readonly sourceKind: NonNullable<ProofSnapshot['figure']>['kind'];
  };
}
export type PositionPreparation =
  | PreparedPositionTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'method' | 'route' | 'plane-form' | 'source-mode' | 'closure' | 'configuration';
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'definitions' | 'point-mismatch' };

/** Categorical target identity is never replaced by a numerical or Boolean answer. */
export function requestedPosition(question: PositionQuestion, claim: Claim): PositionConclusion | null {
  let expected: PositionConclusion;
  if (question.kind === 'prove-segments-concurrent') {
    if (claim.kind !== 'segments-concurrent') return null;
    expected = { kind: 'segments-concurrent', segments: question.segments, point: claim.point };
  } else if (question.kind === 'prove-line-plane-parallel')
    expected = { kind: 'line-plane-parallel', line: question.line, plane: question.plane };
  else if (question.kind === 'prove-planes-parallel')
    expected = { kind: 'planes-parallel', first: question.first, second: question.second };
  else if (question.kind === 'prove-lines-skew')
    expected = { kind: 'line-position', first: question.first, second: question.second, value: 'skew' };
  else if (question.kind === 'lines-position' && claim.kind === 'line-position')
    expected = { ...claim, first: question.first, second: question.second };
  else expected = { kind: 'line-position', first: question.first, second: question.second, value: 'parallel' };
  return factKey(claim) === factKey(expected) ? expected : null;
}
