import { intersectionRatioRecipes } from './intersectionRatio';
import { generalMeasureRecipes } from './generalSource';
/** Native capability is selected before proof search; no failed solver retries another engine. */
import { subdivisionAreaRecipes } from './triangleSubdivision';
import { divisionAreaRecipes, divisionVolumeRecipes, admittedMeasurePoints } from './divisionRecipes';
import { selectedLengthRecipes } from './lengthRecipes';
import { selectedRatioRecipes } from './ratioRecipes';
import { centroidRatioRecipes, residualTriangleRecipes } from './residualRecipes';
import type { MeasureRecipe, MeasureStrategyInput } from './types';
import { nativeMeasurePoints, nativeTetrahedronRecipes, nativeTriangleRecipes } from './recipes';

export function planMeasure(input: MeasureStrategyInput): readonly MeasureRecipe[] {
  if (input.route || !input.base.admission || !input.base.figure) return [];
  if (input.base.figure.kind === 'general-prism' || input.base.figure.kind === 'general-pyramid') return generalMeasureRecipes(input);
  if (input.question.kind === 'segment-ratio') {
    const intersection = intersectionRatioRecipes(input.base, input.question.numerator, input.question.denominator);
    if (intersection.length) return intersection;
    const centroid = centroidRatioRecipes(input.base, input.question.numerator, input.question.denominator, input.context);
    return centroid.length
      ? centroid
      : selectedRatioRecipes(input.base, input.question.numerator, input.question.denominator, input.context);
  }
  if (input.question.kind === 'triangle-area') {
    const residual = residualTriangleRecipes(input.base, input.question.triangle, input.context);
    if (residual.length) return residual;
    const subdivision = subdivisionAreaRecipes(input.base, input.question.triangle);
    if (subdivision.length) return subdivision;
  }
  if (input.question.kind === 'segment-length') return selectedLengthRecipes(input.base, input.question.segment, input.context);
  const vertices = nativeMeasurePoints(input.base.figure);
  const selected = input.question.kind === 'triangle-area' ? input.question.triangle : input.question.tetra;
  if (!admittedMeasurePoints(input.base, selected)) return [];
  if (!selected.every((point) => vertices.includes(point)))
    return input.question.kind === 'triangle-area'
      ? divisionAreaRecipes(input.base, input.question.triangle, input.context)
      : divisionVolumeRecipes(input.base, input.question.tetra, input.context);
  if (input.question.kind === 'triangle-area') {
    const figure = input.base.figure;
    const cycles =
      figure.kind === 'regular-octahedron'
        ? [
            figure.equator,
            [figure.poles[0], figure.equator[0], figure.poles[1], figure.equator[2]],
            [figure.poles[0], figure.equator[1], figure.poles[1], figure.equator[3]],
          ]
        : [];
    const nativeRole =
      figure.kind === 'box' ||
      (figure.kind === 'regular-prism' && figure.bottom.length === 3) ||
      (figure.kind === 'regular-pyramid' &&
        figure.base.length === 4 &&
        selected.includes(figure.apex) &&
        Math.abs(
          figure.base.indexOf(selected.filter((point) => point !== figure.apex)[0]) -
            figure.base.indexOf(selected.filter((point) => point !== figure.apex)[1]),
        ) === 2) ||
      cycles.some((cycle) => selected.every((point) => cycle.includes(point)));
    if (!nativeRole) return [];
  }
  return input.question.kind === 'triangle-area'
    ? nativeTriangleRecipes(input.base, input.question.triangle, input.context)
    : nativeTetrahedronRecipes(input.base, input.question.tetra, input.context);
}
