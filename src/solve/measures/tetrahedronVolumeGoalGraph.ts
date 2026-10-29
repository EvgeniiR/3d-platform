import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
/** One admitted catalogue supplies all base/height roles; triangle areas stay open until full-proof search. */
import { freezeSnapshot } from '../claim/identity';
import type { ProofSnapshot, Tetra } from '../claim/types';
import { tetrahedronBasePlanes } from '../planning/tetrahedronVolumeGoalGraph';
import type { MeasureRecipe } from './types';

export function tetrahedronVolumeGoalRecipe(base: ProofSnapshot, tetra: Tetra): { readonly recipe: MeasureRecipe } | null {
  if (Object.keys(base.points).length > 40) return null;
  const { id: _id, ...data } = base;
  const declared = declareMetricSourcePlanes(freezeSnapshot({ ...data, planes: { ...tetrahedronBasePlanes(tetra), ...base.planes } }));
  return {
    recipe: {
      id: 'graph.tetrahedron-volume',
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
