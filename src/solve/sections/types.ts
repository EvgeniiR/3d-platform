/** Source proposals carry constructor definitions and original theorem requests into the common agenda. */
import type { Cycle, LineRef, Placement, PlaneRecord, PointId, PointRecord, ProofContext, ProofSnapshot } from '../claim/types';
import type { RuleDemand } from '../planning/demandTypes';
import { SECTION_CONSTRUCTOR_LIMITS } from '../planning/constructorCatalogue';

/** Default search resource allowance; mathematical source admission does not depend on it. */
export const DEFAULT_SECTION_AUXILIARIES = SECTION_CONSTRUCTOR_LIMITS.auxiliaries;

export interface SectionBoundaryProposal {
  readonly question: { readonly kind: 'section' | 'section-kind'; readonly plane: string };
  /** Proposed traversal only; the boundary rule independently certifies the complete cut. */
  readonly cycle: Cycle;
  readonly auxiliaries: Readonly<Record<PointId, PointRecord & { readonly origin: 'auxiliary' }>>;
  readonly goalCorners: readonly Placement[];
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly demands: readonly RuleDemand[];
  readonly traceEvents: readonly SectionTraceEvent[];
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
export interface SectionBoundaryInput {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly question: SectionBoundaryProposal['question'];
}
