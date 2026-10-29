import { goalGraphRules } from '../planning/goalGraphRules';
/** Compatibility boundary for existing angle plans; the focus implementation is shared. */
import { focusRules } from '../planning/focus';
import type { RuleRegistry } from '../claim/types';
import type { DistancePlan } from '../planning/goalPlan';

export function focusAngleRules(prepared: DistancePlan, registry: RuleRegistry): RuleRegistry {
  if (prepared.goalGraph)
    return goalGraphRules({ graph: prepared.goalGraph, snapshot: prepared.snapshot, registry }, { gated: true, boundRequests: true });
  if (!prepared.recipe) throw Error('Open angle plan requires its checked goal graph');
  return focusRules(prepared.snapshot, prepared.recipe.demands, registry, prepared.recipe.ruleIds);
}

/** Scheduling reads the finite grammar, independently of retained recipe containers. */
export function anglePlanDemands(prepared: DistancePlan): readonly import('../planning/demandTypes').RuleDemand[] {
  if (!prepared.goalGraph) return prepared.recipe!.demands;
  const nodes = new Map(prepared.goalGraph.nodes.map((node) => [node.id, node.goal]));
  return [
    ...prepared.goalGraph.seeds,
    ...prepared.goalGraph.alternatives.map((row) => ({
      binding: row.binding,
      facts: row.premises.map((id) => nodes.get(id)!),
    })),
  ];
}
