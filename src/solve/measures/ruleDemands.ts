/** Semantic measure-plan metadata; goal graph productions remain graph data, never a recipe script. */
import type { GoalPlanDescriptor } from '../planning/goalPlan';
import type { RuleDemand } from '../planning/demandTypes';
import type { PreparedMeasurePlan } from './types';

export const measurePlanId = (entry: PreparedMeasurePlan): string => entry.plan?.id ?? entry.recipe!.id;
export function measurePlanDescriptor(entry: PreparedMeasurePlan): GoalPlanDescriptor {
  if (entry.plan) return entry.plan;
  const { id, auxiliaryAllowance, proposalAllowance } = entry.recipe;
  return {
    id,
    argument: 'geometry',
    renderPolicy: 'native-measure-school-v1',
    ...(auxiliaryAllowance ? { auxiliaryAllowance } : {}),
    ...(proposalAllowance ? { proposalAllowance } : {}),
  };
}
export function measureRuleDemands(entry: PreparedMeasurePlan): readonly RuleDemand[] {
  if (!entry.goalGraph) return entry.recipe!.demands;
  const graph = entry.goalGraph,
    nodes = new Map(graph.nodes.map((node) => [node.id, node.goal]));
  return [
    ...graph.seeds,
    ...graph.alternatives.map((alternative) => ({ binding: alternative.binding, facts: alternative.premises.map((id) => nodes.get(id)!) })),
  ];
}
export const measureRuleIds = (entry: PreparedMeasurePlan) => entry.goalGraph?.domain.ruleIds ?? entry.recipe!.ruleIds;
export const measureAuxiliaries = (entry: PreparedMeasurePlan) =>
  entry.recipe?.auxiliaries ??
  Object.fromEntries(Object.entries(entry.snapshot.points).filter(([, record]) => record.origin === 'auxiliary'));
