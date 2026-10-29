/** Finite semantic requests for checked section proofs; recipes assert no mathematical facts. */
import type { Cycle, LineRef, Placement, PlaneRecord, PointId, PointRecord, ProofContext, ProofSnapshot, RuleId } from '../claim/types';
import type { RuleDemand } from '../planning/demandTypes';
import type { RouteCode } from '../routes';
import { SECTION_CONSTRUCTOR_LIMITS } from '../planning/constructorCatalogue';

/** Default search resource allowance; mathematical source admission does not depend on it. */
export const DEFAULT_SECTION_AUXILIARIES = SECTION_CONSTRUCTOR_LIMITS.auxiliaries;

export interface SectionPlanRecipe {
  readonly id: string;
  readonly metricAreaGraph?: true;
  readonly question: { readonly kind: 'section' | 'section-kind'; readonly plane: string };
  /** Proposed traversal only; the boundary rule independently certifies the complete cut. */
  readonly cycle: Cycle;
  readonly auxiliaries: Readonly<Record<PointId, PointRecord & { readonly origin: 'auxiliary' }>>;
  readonly goalCorners: readonly Placement[];
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly ruleIds: readonly RuleId[];
  readonly demands: readonly RuleDemand[];
  readonly traceEvents: readonly SectionTraceEvent[];
  readonly route?: RouteCode;
}
export type SectionTraceEvent =
  | { readonly kind: 'join'; readonly carrier: string; readonly through: LineRef; readonly target: PointId; readonly edge: LineRef }
  | {
      readonly kind: 'parallel';
      readonly carrier: string;
      readonly through: PointId;
      readonly along: LineRef;
      readonly target: PointId;
      readonly edge: LineRef;
    };
export type SectionPlanner = (input: {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly question: SectionPlanRecipe['question'];
  readonly route?: RouteCode;
  /** Ordinary consumers with an already enrolled open metric replacement; other languages retain closed tails. */
  readonly openMetricAreaCycles?: readonly Cycle[];
}) => readonly SectionPlanRecipe[];
