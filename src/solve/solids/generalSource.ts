/** Whole-source volumes consume the same proved base area and authored height as selected tetrahedra. */
import { MetricSpine, lengthDemand, metricLine } from '../planning/metricDemands';
import type { ClaimDemand } from '../planning/demandTypes';
import { appendGeneralBaseArea, appendGeneralGivens, appendGeneralHeight } from '../measures/generalSource';
import type { SolidRecipe, SolidStrategyInput } from './types';
export function generalSolidRecipes({ base, question }: SolidStrategyInput): readonly SolidRecipe[] {
  const f = base.figure;
  if ((f?.kind !== 'general-prism' && f?.kind !== 'general-pyramid') || question.kind !== 'solid-volume' || f.base.kind !== 'triangle')
    return [];
  const plan = new MetricSpine(base);
  appendGeneralGivens(plan);
  if (!appendGeneralBaseArea(plan)) return [];
  const height = appendGeneralHeight(plan);
  if (!height) return [];
  const cycle = f.base.cycle;
  plan.add({ kind: 'area.triangle-polygon', cycle }, [{ kind: 'triangle-area-sq', triangle: cycle }]);
  for (const point of cycle) if (!plan.membership(point, { kind: 'plane', plane: height.plane })) return [];
  plan.add(
    {
      kind: f.kind === 'general-prism' ? 'solid.prism-volume' : 'solid.pyramid-volume',
      vertices: [...question.vertices].sort(),
      base: cycle,
      basePlane: height.plane,
      apex: height.apex,
      foot: height.foot,
    },
    [
      { kind: 'polygon-area-sq', cycle },
      ...[...new Set([...cycle, height.foot])].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane: height.plane })),
      { kind: 'line-perp-plane', line: metricLine(height.apex, height.foot), plane: height.plane },
      lengthDemand(height.apex, height.foot),
    ],
  );
  const recipe = plan.finish(`solid.general.${f.kind}.base-height`);
  return recipe ? [{ ...recipe, argument: 'native-base-height' }] : [];
}
