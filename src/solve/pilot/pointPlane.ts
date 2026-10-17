/** Standalone TEST-ONLY compatibility entry; production calls the shared framework directly. */
import { applyMeasureScale } from '../dimensions';
import { withStepViews } from '../stepViews';
import type { SearchLimits } from '../claim/types';
import { preparePointPlane, type PointPlaneScopeReason } from '../pointPlane/prepare';
import { solvePreparedPointPlane, type PointPlaneOutcome } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import type { SolveInput } from '../types';

export type PointPlanePilotOutcome =
  | Exclude<PointPlaneOutcome, { status: 'outside-framework' | 'unsupported-method' }>
  | { readonly status: 'outside-pilot'; readonly reason: PointPlaneScopeReason };

/** The standalone pilot exercises the original geometric recipe independently of public method competition. */
const PILOT_GEOMETRY_RULES = POINT_PLANE_RULES.filter(
  (rule) => !rule.id.startsWith('area.') && !rule.id.startsWith('volume.') && rule.id !== 'distance.from-volume',
);

/** Preserve the two original semantic configurations and finish the raw solution once. */
export function solvePointPlanePilot(input: SolveInput, options: { limits?: Partial<SearchLimits> } = {}): PointPlanePilotOutcome {
  if (input.method && input.method !== 'synthetic') return { status: 'outside-pilot', reason: 'method' };
  const prepared = preparePointPlane(input);
  if (prepared.status === 'outside-framework') return { status: 'outside-pilot', reason: prepared.reason };
  if (prepared.status !== 'ready') return prepared;
  if (!['pyramid-square-centre', 'pyramid-square-far'].includes(prepared.strategy.id))
    return { status: 'outside-pilot', reason: 'configuration' };
  const geometry = { ...prepared, plans: prepared.plans.filter((plan) => plan.argumentPlan === 'geometry') };
  const result = solvePreparedPointPlane(geometry, { rules: PILOT_GEOMETRY_RULES, limits: options.limits });
  if (result.status === 'outside-framework' || result.status === 'unsupported-method') return { status: 'outside-pilot', reason: 'method' };
  if (result.status !== 'proved') return result;
  let solution = withStepViews('distance-point-plane', input.slots, {}, result.solution);
  if (input.scale) solution = applyMeasureScale(solution, 'distance-point-plane', input.scale);
  return { ...result, solution, visibleSteps: solution.steps.length };
}
