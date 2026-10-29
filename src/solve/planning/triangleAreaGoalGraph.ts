/** Ordinary triangle-area profile over the shared metric goal program. */
import type { ProofContext, ProofSnapshot, RuleRegistry, Triple } from '../claim/types';
import type { RuleDemand } from './demandTypes';
import type { GoalGraphLimits } from './goalGraph';
import { compileMetricGoalGraph } from './metricGoalGraph';
export { METRIC_GOAL_GRAPH_LIMITS as TRIANGLE_AREA_GRAPH_LIMITS } from './metricGoalGraph';

/** The ordinary area profile retains its original radius and publisher identity. */
export function compileTriangleAreaGoalGraph(
  snapshot: ProofSnapshot,
  context: ProofContext,
  triangle: Triple,
  registry: RuleRegistry,
  seeds: readonly RuleDemand[] = [],
  limits: Partial<GoalGraphLimits> = {},
) {
  return compileMetricGoalGraph(
    snapshot,
    context,
    {
      roots: [{ kind: 'triangle-area-sq', triangle }],
      publisher: { id: 'ordinary-triangle-area', goalPolicy: 'measure-root', presentation: 'measure', requiredChapters: [] },
      domain: { id: 'admitted-triangle-lengths-v1', expansionDepth: 4 },
    },
    registry,
    seeds,
    limits,
  );
}
