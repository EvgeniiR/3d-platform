/** Measured segments, triangle sides and orthogonal trihedra generate ordinary measure goals. */
import type { ProofSnapshot, Triple } from '../claim/types';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import type { MeasureQuestion, MeasureRecipe } from './types';

export function constructMeasureGoals(base: ProofSnapshot, question: MeasureQuestion): readonly MeasureRecipe[] {
  const s = new MetricSpine(base);
  if (question.kind === 'segment-length') {
    if (!s.ensureLength(...question.segment)) return [];
    const recipe = s.finish('goal.measured-segment');
    return recipe ? [{ ...recipe, argument: 'segment-metric' }] : [];
  }
  if (question.kind === 'segment-ratio') {
    const { numerator, denominator } = question;
    if (![numerator, denominator].every(([a, b]) => s.ensureLength(a, b))) return [];
    s.add({ kind: 'measure.ratio-lengths', numerator, denominator }, [length(...numerator), length(...denominator)]);
    const recipe = s.finish('goal.measured-ratio');
    return recipe ? [{ ...recipe, argument: 'measured-lengths-ratio' }] : [];
  }
  if (question.kind === 'triangle-area') {
    const triangle = question.triangle;
    s.carrier(triangle);
    if (!triangle.every((a, at) => s.ensureLength(a, triangle[(at + 1) % 3]))) return [];
    s.add(
      { kind: 'area.heron', triangle },
      triangle.map((a, at) => length(a, triangle[(at + 1) % 3])),
    );
    const recipe = s.finish('goal.measured-triangle');
    return recipe ? [{ ...recipe, argument: 'side-area' }] : [];
  }
  const plans: MeasureRecipe[] = [];
  for (const vertex of question.tetra) {
    const s = new MetricSpine(base),
      ends = question.tetra.filter((point) => point !== vertex).sort() as unknown as Triple,
      [a, b, c] = ends.map((point) => line(vertex, point));
    if (!ends.every((point) => s.ensureLength(vertex, point)) || !s.orthogonal(a, b) || !s.orthogonal(a, c) || !s.orthogonal(b, c))
      continue;
    s.add({ kind: 'volume.trirectangular', vertex, ends }, [
      ...ends.map((point) => length(vertex, point)),
      orthogonal(a, b),
      orthogonal(a, c),
      orthogonal(b, c),
    ]);
    const recipe = s.finish('goal.orthogonal-trihedron');
    if (recipe) plans.push({ ...recipe, argument: 'trirectangular' });
  }
  return recipeAlternatives(plans);
}
