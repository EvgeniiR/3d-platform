/** Immutable data contracts for finite distance recipes and their preparation boundary. */
import type { LineRef, PlaneRecord, PointId, PointRecord, ProofContext, ProofSnapshot, RuleId } from '../claim/types';
import type { RuleDemand } from './demandTypes';
import type { RouteCode } from '../routes';

export type { ClaimDemand } from './demandTypes';

export type DistanceQuestion =
  | { readonly kind: 'distance-point-line'; readonly point: PointId; readonly line: LineRef }
  | { readonly kind: 'distance-point-plane'; readonly point: PointId; readonly plane: string };

export interface DistanceRecipe {
  readonly id: string;
  readonly argument: 'geometry' | 'volume';
  readonly auxiliaries: Readonly<Record<PointId, Omit<PointRecord, 'origin'> & { readonly origin: 'auxiliary' }>>;
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly witnesses: readonly PointId[];
  readonly ruleIds: readonly RuleId[];
  readonly demands: readonly RuleDemand[];
  readonly metricGoal?: import('./metricFamilyGoals').MetricFamilyGoal;
  /** Discovery stays within this declared finite theorem script; original checks and replay still apply. */
  readonly finiteOnly?: true;
  readonly route?: RouteCode;
  /** Reserved for the named generic point-plane projection; other recipes retain three. */
  readonly auxiliaryAllowance?: 4;
  /** The proposal budget a larger recipe asks for; the competition raises that plan's share to it and no other plan's. */
  readonly proposalAllowance?: number;
}

interface DistanceStrategyInput {
  readonly question: DistanceQuestion;
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly route?: RouteCode;
}

export interface PreparedDistancePlan {
  readonly recipe: DistanceRecipe;
  readonly snapshot: ProofSnapshot;
  readonly goalGraph?: import('./goalGraph').FiniteGoalGraph;
}

export type DistancePlanner = (input: DistanceStrategyInput) => readonly DistanceRecipe[];
