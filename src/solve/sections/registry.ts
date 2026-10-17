/** Shared theorem objects only; the production dispatch owns activation. */
import type { RuleRegistry } from '../claim/types';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { TRANSLATION_RULES } from '../rules/translation';
import { LINEAR_ANGLE_RULES } from '../rules/linearAngle';
import { ANGLE_PROJECTION_RULES } from '../rules/angleProjection';
import { DISTANCE_READING_RULES } from '../rules/distanceReadings';
import { DIVISION_PAIR_RULES } from '../rules/divisionPair';
import { regularDiameterIncidence } from '../rules/regularDiameter';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { SECTION_RATIO_RULES } from '../rules/sectionRatios';
import { SECTION_SHAPE_RULES } from '../rules/sectionShapes';
import { SECTION_AREA_RULES } from '../rules/sectionAreas';
import { INCIDENCE_SEPARATION_RULES } from '../rules/incidenceSeparation';
import { PROJECTION_DIVISION_RULES } from '../rules/projectionDivision';
import { positionNativeOutside, positionDivisionOutside, positionPlaneDirections } from '../rules/positions';
import { cubeParallelReferenceCorners, pyramidMidpointDiagonalCorners } from './cornerStrategies';
import { extendCubeAreaRecipe, extendPyramidAreaRecipes } from './areaStrategies';
import { nativeSectionCorners } from './nativeSectionStrategies';
import { extendNativeSectionAreaRecipes } from './nativeSectionAreaStrategies';
import { homotheticSectionCorners } from './homotheticSectionStrategies';
import { extendHomotheticSectionAreaRecipes } from './homotheticSectionAreaStrategies';
import { areaRegularFan, areaTrianglePolygon } from '../rules/solidMeasures';
import { SECTION_AREA_RELATION_RULES } from '../rules/sectionAreaRelations';
import type { SectionPlanner, SectionPlanRecipe } from './types';

export function composeSectionRules(...families: readonly RuleRegistry[]): RuleRegistry {
  const unique = new Map<string, RuleRegistry[number]>();
  for (const rule of families.flat()) {
    const previous = unique.get(rule.id);
    if (previous && previous !== rule) throw new Error(`Conflicting section rule implementation: ${rule.id}`);
    unique.set(rule.id, rule);
  }
  return Object.freeze([...unique.values()]);
}
export const SECTION_RULES = composeSectionRules(
  POINT_PLANE_RULES,
  ELEMENTARY_METRIC_RULES,
  ANGLE_METRIC_RULES,
  TRANSLATION_RULES,
  LINEAR_ANGLE_RULES,
  ANGLE_PROJECTION_RULES,
  DISTANCE_READING_RULES,
  DIVISION_PAIR_RULES,
  [regularDiameterIncidence],
  SECTION_INCIDENCE_RULES,
  SECTION_RATIO_RULES,
  SECTION_SHAPE_RULES,
  SECTION_AREA_RULES,
  INCIDENCE_SEPARATION_RULES,
  PROJECTION_DIVISION_RULES,
  [positionNativeOutside, positionDivisionOutside, positionPlaneDirections, areaRegularFan, areaTrianglePolygon],
  SECTION_AREA_RELATION_RULES,
);

/** Declaration composition only; complete mathematical acceptance remains with competition/replay. */
export const cubeSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section'
    ? cubeParallelReferenceCorners(input)
        .map((recipe) => extendCubeAreaRecipe(input.base, input.context, recipe))
        .filter((recipe): recipe is SectionPlanRecipe => recipe !== null)
    : [];
export const pyramidSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section'
    ? pyramidMidpointDiagonalCorners(input).flatMap((recipe) => extendPyramidAreaRecipes(input.base, input.context, recipe))
    : [];
export const nativeSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section'
    ? nativeSectionCorners(input).flatMap((corner) => extendNativeSectionAreaRecipes(input.base, input.context, corner))
    : [];
export const homotheticSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section'
    ? homotheticSectionCorners(input).flatMap((corner) => extendHomotheticSectionAreaRecipes(input.base, input.context, corner))
    : [];
export const SECTION_AREA_PLANNERS: readonly SectionPlanner[] = Object.freeze([
  cubeSectionAreaPlanner,
  pyramidSectionAreaPlanner,
  nativeSectionAreaPlanner,
  homotheticSectionAreaPlanner,
]);
