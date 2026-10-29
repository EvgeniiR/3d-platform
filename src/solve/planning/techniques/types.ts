/** The technique contract (D-101): structural roles with open goal schemes. */
import { stableKey } from '../../claim/identity';
import type { AngleTarget, Chapter, LineRef, PlaneId, PointId, Tetra, Triple } from '../../claim/types';
import type { PerpendicularGoal } from '../goalConstructions';
import type { StructuralIndex } from '../structure/types';
import type { PositionQuestion } from '../../positions/types';

/** The question a technique answers, as the families prepare it. */
export type TechniqueGoal =
  | { readonly kind: 'angle'; readonly target: AngleTarget }
  | { readonly kind: 'distance-point-plane'; readonly point: PointId; readonly plane: PlaneId }
  | { readonly kind: 'distance-point-line'; readonly point: PointId; readonly line: LineRef }
  | { readonly kind: 'distance-lines'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'triangle-area'; readonly triangle: Triple }
  | { readonly kind: 'tetra-volume'; readonly tetra: Tetra }
  | { readonly kind: 'position'; readonly question: PositionQuestion }
  | { readonly kind: 'perpendicular'; readonly goal: PerpendicularGoal };
type TechniqueGoalKind = TechniqueGoal['kind'];

/** A role key: the stable key of the role's point ids, in the order the technique names them. */
export const techniqueRoleKey = (...points: readonly string[]): string => stableKey(points);

/** One way to instantiate a technique; `key` is canonical (a stable key of the role's point ids) and names the plan. */
export interface TechniqueRole {
  readonly key: string;
  /** Points the role constructs; a role above the construction limit is not examined. */
  readonly constructions: number;
}

export interface TechniqueLimits {
  /** Roles read from one technique. */
  readonly rolesExamined: number;
  /** Distinct open construction worlds kept per technique; rows within a world remain alternatives. */
  readonly plansPerTechnique: number;
  /** Plans per question. */
  readonly plans: number;
  /** Constructed points per plan. */
  readonly constructions: number;
}
export const TECHNIQUE_LIMITS: TechniqueLimits = Object.freeze({ rolesExamined: 8, plansPerTechnique: 2, plans: 12, constructions: 3 });

/** A finite geometric scheme requests hypotheses; it never constructs a proof or probes a metric builder. */
export interface TechniqueProposal {
  /** Explicit intermediate producer choices; their premise goals remain open to the shared grammar. */
  readonly declaredTargets?: readonly import('../../claim/types').ClaimPattern[];
  /** Compound formula conclusions use their declared alternatives; their hypotheses remain open. */
  readonly formulaTargets?: readonly import('../../claim/types').ClaimPattern[];
  readonly metricFrame?: readonly PointId[];
  readonly exactMetricFrame?: true;
  readonly normalGoals?: readonly Extract<import('../../claim/types').ClaimPattern, { kind: 'line-perp-plane' }>[];
  readonly root: import('../../claim/types').ClaimPattern;
  readonly auxiliaries: Readonly<
    Record<string, Omit<import('../../claim/types').PointRecord, 'origin'> & { readonly origin: 'auxiliary' }>
  >;
  readonly planes: Readonly<Record<string, import('../../claim/types').PlaneRecord>>;
  readonly rows: readonly {
    readonly target: import('../../claim/types').ClaimPattern;
    readonly obligation: import('../../claim/types').BackwardObligation;
  }[];
}
export interface GoalTechnique<R extends TechniqueRole = TechniqueRole> {
  readonly language: 'goal-graph';
  readonly auxiliaryAllowance?: 4;
  readonly proposalAllowance?: number;
  readonly id: string;
  readonly goals: readonly TechniqueGoalKind[];
  readonly argument: 'geometry' | 'volume';
  readonly requiredChapters?: readonly Chapter[];
  roles(goal: TechniqueGoal, index: StructuralIndex, work?: Pick<TechniqueProposalWork, 'spend'>): Iterable<R>;
  propose(goal: TechniqueGoal, role: R, index: StructuralIndex, work: TechniqueProposalWork): TechniqueProposal | null;
}
export type Technique = GoalTechnique;
export function defineGoalTechnique<R extends TechniqueRole>(technique: GoalTechnique<R>): GoalTechnique {
  return technique as unknown as GoalTechnique;
}
export interface TechniqueProposalWork {
  spend(): boolean;
  /** Optional request-local residency admission before retaining a generated row. */
  retain?(row: TechniqueProposal['rows'][number]): boolean;
}
