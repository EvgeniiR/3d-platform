/** The technique contract (D-101): a plan producer that finds its roles in a structural index and justifies them with a spine. */
import { stableKey } from '../../claim/identity';
import type { AngleTarget, Chapter, LineRef, PlaneId, PointId, Tetra, Triple } from '../../claim/types';
import type { PerpendicularGoal } from '../goalConstructions';
import type { DistanceRecipe } from '../distanceTypes';
import type { MetricSpine } from '../metricDemands';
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

export interface Technique<R extends TechniqueRole = TechniqueRole> {
  /** Dotted semantic identity, e.g. `angle.planes.foot-perpendicular`; plan ids are `technique.<id>#<role key>`. */
  readonly id: string;
  readonly goals: readonly TechniqueGoalKind[];
  /** `volume` techniques serve the volume method, `geometry` ones the synthetic method. */
  readonly argument: 'geometry' | 'volume';
  /** A technique whose argument needs four constructed points asks the search for the fourth; the global limit stays three. */
  readonly auxiliaryAllowance?: 4;
  /** The proposal budget of a plan whose proof is larger than the default share; the other plans keep theirs. */
  readonly proposalAllowance?: number;
  /** Chapters an explicit curriculum must contain for the technique to be offered. */
  readonly requiredChapters?: readonly Chapter[];
  /** Roles in teacher order, no side effects; reads facts of the index only, never the figure kind or a vertex index. */
  roles(goal: TechniqueGoal, index: StructuralIndex): Iterable<R>;
  /** Writes the argument into a forked spine; false when the role is not derivable. */
  build(goal: TechniqueGoal, role: R, spine: MetricSpine): boolean;
}
/** A technique file exports `defineTechnique({...})`, which checks the role type and erases it for the registry. */
export function defineTechnique<R extends TechniqueRole>(technique: Technique<R>): Technique {
  return technique as unknown as Technique;
}

export interface TechniquePlan extends DistanceRecipe {
  /** The technique id. */
  readonly technique: string;
}

export interface TechniqueLimits {
  /** Roles read from one technique. */
  readonly rolesExamined: number;
  /** Cheapest plans kept per technique. */
  readonly plansPerTechnique: number;
  /** Plans per question. */
  readonly plans: number;
  /** Constructed points per plan. */
  readonly constructions: number;
}
export const TECHNIQUE_LIMITS: TechniqueLimits = Object.freeze({ rolesExamined: 8, plansPerTechnique: 2, plans: 12, constructions: 3 });
