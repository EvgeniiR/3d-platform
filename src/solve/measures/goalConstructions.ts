/** Measured segments, triangle sides and orthogonal trihedra generate ordinary measure goals. */
import { RAD_ONE, radDiv, radFromInt } from '../../math/rad';
import type { ProofSnapshot, Triple } from '../claim/types';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import { appendCrossingCentres } from './crossingCentres';
import type { MeasureQuestion, MeasureRecipe } from './types';

const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const TWO_THIRDS = radDiv(radFromInt(2), radFromInt(3))!;

/**
 * An authored face centre is a source claim (`parallelogram-centre`, `triangle-centroid`); its centre theorem turns
 * the claim into the divisions every metric spine reads. The divisions are registered only with that demand.
 */
export function appendFaceCentres(s: MetricSpine, points: readonly string[]): void {
  for (const point of points) {
    const d = s.snapshot.points[point]?.definition;
    if (d?.kind !== 'face-center' || !s.construct(point)) continue;
    if (d.definition === 'parallelogram-diagonals') {
      s.add({ kind: 'centre.parallelogram-diagonals', centre: point, cycle: d.refs }, [
        { kind: 'parallelogram-centre', point, cycle: d.refs },
      ]);
      s.registerDivision(point, d.refs[0], d.refs[2], HALF);
    } else {
      const [a, b, c] = d.refs,
        midpoint = s.addAux({ kind: 'midpoint', a: b, b: c }, 'H');
      if (!s.construct(midpoint)) continue;
      s.add({ kind: 'centre.triangle-median', centre: point, triangle: d.refs, midpoint }, [
        { kind: 'triangle-centroid', point, triangle: d.refs },
        s.division(midpoint)!,
      ]);
      s.registerDivision(point, a, midpoint, TWO_THIRDS);
    }
  }
}

/** `centres`: whether the divisions of authored face centres are constructed (when no bounded native recipe serves the question). */
export function constructMeasureGoals(base: ProofSnapshot, question: MeasureQuestion, centres = true): readonly MeasureRecipe[] {
  const s = new MetricSpine(base);
  if (centres) {
    appendFaceCentres(s, questionPoints(question));
    appendCrossingCentres(s, questionPoints(question));
  }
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

function questionPoints(question: MeasureQuestion): readonly string[] {
  switch (question.kind) {
    case 'segment-length':
      return question.segment;
    case 'segment-ratio':
      return [...question.numerator, ...question.denominator];
    case 'triangle-area':
      return question.triangle;
    default:
      return question.tetra;
  }
}
