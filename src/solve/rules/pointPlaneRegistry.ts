import type { RuleRegistry, RuleSpec } from '../claim/types';
import type { SolutionMethod } from '../types';
import { METRIC_RULES } from './metricRegistry';
import { pyramidFaceApothem } from './pyramidDimensions';

export const POINT_PLANE_RULES: RuleRegistry = METRIC_RULES;

/** The normal-section producer requests the apothem after finding its median. */
const requestedFaceApothem: RuleSpec = Object.freeze({
  ...pyramidFaceApothem,
  theorem: Object.freeze({ ...pyramidFaceApothem.theorem, inverse: undefined, backwardEarly: undefined }),
});
const SYNTHETIC_POINT_PLANE_RULES: RuleRegistry = Object.freeze([...POINT_PLANE_RULES, requestedFaceApothem]);

/** The normal-section argument can use a native face altitude alongside the shared metric rules. */
export function pointPlaneRules(method: SolutionMethod): RuleRegistry {
  return method === 'synthetic' ? SYNTHETIC_POINT_PLANE_RULES : POINT_PLANE_RULES;
}

export const POINT_PLANE_ACTIVATION_ENABLED: boolean = true;
