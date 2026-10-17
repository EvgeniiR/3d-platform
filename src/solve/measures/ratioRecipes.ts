/** Two finite ratio arguments consume actual scale or length evidence from the admitted source. */
import { canonicalLine, stableKey } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot } from '../claim/types';
import { MetricSpine, lengthDemand } from '../planning/metricDemands';
import { BOX_VERTEX_BITS } from '../planning/pointPlaneRecipes';
import { admittedMeasurePoints, appendDivisionScale, finishMeasure } from './divisionRecipes';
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
  const figure = base.figure;
  if (figure.kind !== 'box') return [];
  const vertices = [...figure.bottom, ...figure.top];
  if (![...numerator, ...denominator].every((point) => vertices.includes(point))) return [];
  const dimension = (segment: LineRef) => {
    const first = BOX_VERTEX_BITS[vertices.indexOf(segment[0])],
      second = BOX_VERTEX_BITS[vertices.indexOf(segment[1])];
    return first.filter((value, index) => value !== second[index]).length;
  };
  if ([dimension(numerator), dimension(denominator)].sort().join(',') !== '2,3') return [];
  const plan = new MetricSpine(base);
  if (!plan.ensureLength(...numerator) || !plan.ensureLength(...denominator)) return [];
  plan.add({ kind: 'measure.ratio-lengths', numerator, denominator }, [lengthDemand(...numerator), lengthDemand(...denominator)]);
  const recipe = finishMeasure(plan, 'measure.ratio.box-diagonals', 'measured-lengths-ratio');
  return recipe ? [recipe] : [];
}
