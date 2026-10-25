/** Immutable preparation contracts shared by finite angle strategies and their adapter. */
import type {
  AngleTarget,
  FigureSource,
  PlaneRecord,
  PointDefinition,
  PointId,
  PointRecord,
  ProofContext,
  ProofSnapshot,
  RuleId,
} from '../claim/types';
import type { RouteCode } from '../routes';

export type AngleQuestion =
  | { readonly kind: 'angle-lines'; readonly target: Extract<AngleTarget, { kind: 'lines' }> }
  | { readonly kind: 'angle-line-plane'; readonly target: Extract<AngleTarget, { kind: 'line-plane' }> }
  | { readonly kind: 'angle-planes'; readonly target: Extract<AngleTarget, { kind: 'planes' }> }
  | { readonly kind: 'dihedral-edge'; readonly target: Extract<AngleTarget, { kind: 'dihedral' }> };
export type AngleKind = AngleQuestion['kind'];

export type { ClaimDemand, RuleDemand } from '../planning/demandTypes';
import type { RuleDemand } from '../planning/demandTypes';

export interface AnglePlanRecipe {
  /** Stable semantic recipe identity, separate from display text and stored route codes. */
  readonly id: string;
  readonly argument: 'geometry' | 'volume';
  readonly auxiliaries: Readonly<Record<PointId, Omit<PointRecord, 'origin'> & { readonly origin: 'auxiliary' }>>;
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  /** Existing objects from the original Scene; preparation admits their definition closure. */
  readonly witnesses: readonly PointId[];
  readonly ruleIds: readonly RuleId[];
  readonly demands: readonly RuleDemand[];
  readonly route?: RouteCode;
  /** Set by a technique whose argument needs a fourth constructed point or a larger proposal share; the other plans keep the defaults. */
  readonly auxiliaryAllowance?: 4;
  readonly proposalAllowance?: number;
}
export interface AngleStrategyInput {
  readonly question: AngleQuestion;
  /** Independently admitted direct source and the original selected-definition closure. */
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly route?: RouteCode;
}
export type AnglePlanner = (input: AngleStrategyInput) => readonly AnglePlanRecipe[];
export interface PreparedAnglePlan {
  readonly recipe: AnglePlanRecipe;
  readonly snapshot: ProofSnapshot;
}
export interface PreparedAngleTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: AngleQuestion;
  readonly context: ProofContext;
  readonly capability: {
    readonly generation?: import('../planning/goalConstructions').GoalConstructionDiagnostics;
    readonly partition: string;
    readonly sourceKind: FigureSource['kind'];
    readonly sourceMode: Extract<FigureSource, { readonly mode: string }>['mode'];
    readonly closureKinds: readonly PointDefinition['kind'][];
    readonly recipeIds: readonly string[];
    readonly route?: RouteCode;
  };
  readonly plans: readonly PreparedAnglePlan[];
}
export type AnglePreparation =
  | PreparedAngleTask
  | {
      readonly status: 'outside-framework';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
      readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'generation-budget' | 'plane-form';
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };
