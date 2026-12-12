import type { RuleRegistry } from '../claim/types';
import type { SolutionMethod } from '../types';
import { METRIC_RULES } from './metricRegistry';
import { requestedPyramidFaceApothem } from './pyramidDimensions';
import { sectionParallelogram } from './sectionShapes';
import { sectionScaleAsDivision, sectionScaleCompose, sectionThalesConverse } from './sectionRatios';

export const POINT_PLANE_RULES: RuleRegistry = METRIC_RULES;

// A reflected intercept requests these theorems with its own concrete roles. Their
// independent, broader searches are useful to sections and irrelevant here.
const interceptRules = [sectionParallelogram, sectionScaleAsDivision, sectionScaleCompose].map((rule) =>
  Object.freeze({
    ...rule,
    backward: undefined,
    theorem: Object.freeze({ ...rule.theorem, forwardFacts: undefined, inverse: undefined, backwardFacts: undefined }),
  }),
);
const VOLUME_POINT_PLANE_RULES: RuleRegistry = Object.freeze([...POINT_PLANE_RULES, ...interceptRules]);
const SYNTHETIC_POINT_PLANE_RULES: RuleRegistry = Object.freeze([...POINT_PLANE_RULES, requestedPyramidFaceApothem]);
const SYNTHETIC_INTERCEPT_RULES: RuleRegistry = Object.freeze([...SYNTHETIC_POINT_PLANE_RULES, ...interceptRules]);
// Similarity already gives both the length and the parallel on this native height triangle.
// Retain the Thales checker for concrete requests without enumerating a second proof of that parallel.
const TETRAHEDRAL_SHARE_RULES: RuleRegistry = Object.freeze(
  SYNTHETIC_POINT_PLANE_RULES.map((rule) =>
    rule.id === sectionThalesConverse.id
      ? Object.freeze({ ...rule, *propose() {}, theorem: Object.freeze({ ...rule.theorem, forwardFacts: undefined }) })
      : rule,
  ),
);

/** The normal-section argument can use a native face altitude alongside the shared metric rules. */
export function pointPlaneRules(
  method: SolutionMethod,
  {
    reflectedIntercept = false,
    nativeTriangularFace = false,
    tetrahedralShare = false,
  }: { reflectedIntercept?: boolean; nativeTriangularFace?: boolean; tetrahedralShare?: boolean } = {},
): RuleRegistry {
  if (method === 'synthetic' && tetrahedralShare) return TETRAHEDRAL_SHARE_RULES;
  if (method === 'synthetic') return reflectedIntercept ? SYNTHETIC_INTERCEPT_RULES : SYNTHETIC_POINT_PLANE_RULES;
  if (method === 'volume' && nativeTriangularFace) return SYNTHETIC_POINT_PLANE_RULES;
  if (method === 'volume' && reflectedIntercept) return VOLUME_POINT_PLANE_RULES;
  return POINT_PLANE_RULES;
}

export const POINT_PLANE_ACTIVATION_ENABLED: boolean = true;
