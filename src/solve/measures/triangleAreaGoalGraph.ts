import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
/** Ordinary adapter: the area goal and its prerequisites remain open until the final admitted world is compiled. */
import type { ProofSnapshot } from '../claim/types';
import type { MeasureRecipe } from './types';

export function triangleAreaGoalRecipe(base: ProofSnapshot): { readonly recipe: MeasureRecipe } | null {
  // Only the world is declared here; preparation compiles it after original source and constructor admission.
  if (Object.keys(base.points).length > 40) return null;
  const declared = declareMetricSourcePlanes(base);
  return {
    recipe: {
      id: 'graph.triangle-area',
      argument: 'goal-graph',
      auxiliaries: Object.fromEntries(
        Object.entries(base.points).filter(([, record]) => record.origin === 'auxiliary'),
      ) as MeasureRecipe['auxiliaries'],
      planes: declared.planes,
      witnesses: [],
      demands: [],
      ruleIds: [],
      finiteOnly: true,
    },
  };
}
