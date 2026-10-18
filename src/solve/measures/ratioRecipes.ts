/** School ratios consume scale evidence or independently derived lengths from the admitted source. */
import { canonicalLine, stableKey } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot } from '../claim/types';
import { MetricSpine, lengthDemand } from '../planning/metricDemands';
import { admittedMeasurePoints, appendDivisionScale, finishMeasure } from './divisionRecipes';
import { subdivisionRatioRecipe } from './triangleSubdivision';
import type { MeasureRecipe } from './types';

const sameSegment = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));

export function selectedRatioRecipes(
  base: ProofSnapshot,
  numerator: LineRef,
  denominator: LineRef,
  _context: ProofContext,
): readonly MeasureRecipe[] {
  if (!base.admission || !base.figure || !admittedMeasurePoints(base, [...numerator, ...denominator])) return [];
  // The two authored roles are fixed; reciprocal reading retains the same actual scale producer.
  for (const [inner, outer] of [
    [numerator, denominator],
    [denominator, numerator],
  ] as const) {
    const plan = new MetricSpine(base),
      scale = appendDivisionScale(plan, ...inner);
    if (!scale || !sameSegment(scale.second, outer)) continue;
    plan.add({ kind: 'measure.ratio-scale', numerator, denominator }, [scale]);
    const recipe = finishMeasure(plan, 'measure.ratio.authored-midline', 'directed-scale-ratio');
    return recipe ? [recipe] : [];
  }
  const subdivision = subdivisionRatioRecipe(base, numerator, denominator);
  if (subdivision) return [subdivision];
  const plan = new MetricSpine(base);
  if (!plan.ensureLength(...numerator) || !plan.ensureLength(...denominator)) return [];
  plan.add({ kind: 'measure.ratio-lengths', numerator, denominator }, [lengthDemand(...numerator), lengthDemand(...denominator)]);
  const recipe = finishMeasure(plan, 'measure.ratio.school-lengths', 'measured-lengths-ratio');
  return recipe ? [recipe] : [];
}
