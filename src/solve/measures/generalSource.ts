import { appendGeneralGivens, appendGeneralHeight } from '../planning/generalMetric';
export { appendGeneralGivens, appendGeneralHeight } from '../planning/generalMetric';
import { centroidTetrahedronRecipe } from './centroidVolume';
/** Bounded metric requests on admitted triangular and parallelogram sources. */
import type { GeneralFigureSource, Tetra } from '../claim/types';
import { MetricSpine, lengthDemand as length, metricLine as line } from '../planning/metricDemands';
import type { ClaimDemand } from '../planning/demandTypes';
import { appendNativeTriangleArea } from './recipes';
import { finishMeasure } from './divisionRecipes';
import type { MeasureRecipe, MeasureStrategyInput } from './types';

/** The declared base is triangular; SAS rightness or all three actual side lengths justify its area. */
export function appendGeneralBaseArea(plan: MetricSpine): boolean {
  const f = plan.base.figure;
  if ((f?.kind !== 'general-prism' && f?.kind !== 'general-pyramid') || f.base.kind !== 'triangle') return false;
  return appendNativeTriangleArea(plan, f.base.cycle, f.base.given.mode === 'sas' && f.base.given.angle === '90' ? 'elementary' : 'sides');
}

export function generalMeasureRecipes(input: MeasureStrategyInput): readonly MeasureRecipe[] {
  const { base, question } = input;
  const f = base.figure as GeneralFigureSource;
  if (question.kind === 'tetrahedron-volume') {
    const centroid = centroidTetrahedronRecipe(base, question.tetra);
    if (centroid) return [centroid];
  }
  const plan = new MetricSpine(base);
  appendGeneralGivens(plan);
  if (question.kind === 'segment-length') {
    if (!plan.ensureLength(...question.segment)) return [];
    const recipe = finishMeasure(plan, 'measure.general.length', 'segment-metric');
    return recipe ? [recipe] : [];
  }
  if (question.kind === 'segment-ratio') return [];
  const triangle = question.kind === 'triangle-area' ? question.triangle : question.tetra.filter((p) => f.base.cycle.includes(p));
  if (f.base.kind !== 'triangle' || triangle.length !== 3 || !triangle.every((p) => f.base.cycle.includes(p))) return [];
  if (!appendGeneralBaseArea(plan)) return [];
  if (question.kind === 'tetrahedron-volume') {
    const height = appendGeneralHeight(plan);
    if (!height || !question.tetra.includes(height.apex)) return [];
    const tri = f.base.cycle;
    for (const point of tri) if (!plan.membership(point, { kind: 'plane', plane: height.plane })) return [];
    plan.add(
      {
        kind: 'volume.base-height',
        tetra: [height.apex, ...tri] as Tetra,
        apex: height.apex,
        base: tri,
        basePlane: height.plane,
        foot: height.foot,
      },
      [
        { kind: 'triangle-area-sq', triangle: tri },
        ...[...new Set([...tri, height.foot])].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane: height.plane })),
        { kind: 'line-perp-plane', line: line(height.apex, height.foot), plane: height.plane },
        length(height.apex, height.foot),
      ],
    );
  }
  const recipe = finishMeasure(plan, `measure.general.${question.kind}`, question.kind === 'triangle-area' ? 'side-area' : 'base-height');
  return recipe ? [recipe] : [];
}
