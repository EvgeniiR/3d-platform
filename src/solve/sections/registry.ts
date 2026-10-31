import { centralBoxSectionAreaPlanner } from './centralBoxAreaStrategies';
import { QUALITATIVE_RELATION_RULES } from '../rules/qualitativeRelations';
import { regularMidpointSectionAreaPlanner } from './regularSectionAreaStrategies';
import { SECTION_PARALLELOGRAM_TRACE_RULES } from '../rules/sectionParallelogramTrace';
import { POLYGON_PARTITION_RULES } from '../rules/polygonPartitions';
import { TRAPEZOID_STRIP_RULES } from '../rules/trapezoidStrip';
import { SECTION_REGULAR_TRANSVERSAL_RULES } from '../rules/regularTransversal';
import { POLYGON_PROJECTION_RULES } from '../rules/polygonProjection';
import { hexagonalPrismSectionAreaPlanner, hexagonalPrismSectionKindPlanner } from './hexagonalPrismSectionStrategies';
import { regularHexagonDirections, regularHexagonCentreDirections } from '../rules/regularHexagon';
import { tetrahedronMidpointSectionAreaPlanner } from './tetrahedronMidpointSectionStrategies';
import { perpendicularOffsetLength } from '../rules/perpendicularOffsetLength';
import { rightTriangleOffsetAltitude } from '../rules/rightTriangleOffsetAltitude';
import { retainedTraceSectionCorners } from './retainedTraceSectionStrategies';
import { extendRetainedTraceSectionAreaRecipes } from './retainedTraceSectionAreaStrategies';
/** Shared theorem objects only; the production dispatch owns activation. */
import type { RuleRegistry } from '../claim/types';
import { METRIC_RULES } from '../rules/metricRegistry';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { TRANSLATION_RULES } from '../rules/translation';
import { LINEAR_ANGLE_RULES } from '../rules/linearAngle';
import { ANGLE_PROJECTION_RULES } from '../rules/angleProjection';
import { DISTANCE_READING_RULES } from '../rules/distanceReadings';
import { DIVISION_PAIR_RULES } from '../rules/divisionPair';
import { regularDiameterIncidence } from '../rules/regularDiameter';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { sectionParallelIntercept } from '../rules/sectionParallelIntercept';
import { SECTION_PARALLELOGRAM_AREA_RULES } from '../rules/sectionParallelogramArea';
import { sectionAreaTrapezoid } from '../rules/sectionTrapezoidArea';
import { PARALLEL_PROPERTY_RULES } from '../rules/parallelProperties';
import { parallelogramSupplement } from '../rules/parallelogramSupplement';
import { GENERAL_DEFINITION_RULES } from '../rules/generalDefinitions';
import { COSINE_LENGTH_RULES } from '../rules/cosineLength';
import { sectionMenelaus } from '../rules/sectionMenelaus';
import { SECTION_RATIO_RULES } from '../rules/sectionRatios';
import { SECTION_CONGRUENCE_RULES } from '../rules/sectionPyramidSymmetry';
import { SECTION_SHAPE_RULES } from '../rules/sectionShapes';
import { SECTION_AREA_RULES } from '../rules/sectionAreas';
import { INCIDENCE_SEPARATION_RULES } from '../rules/incidenceSeparation';
import { PROJECTION_DIVISION_RULES } from '../rules/projectionDivision';
import {
  positionNativeOutside,
  positionDivisionOutside,
  positionParallelLinePlane,
  positionParallelCarrierOutside,
  positionPlaneDirections,
} from '../rules/positions';
import { cubeParallelReferenceCorners, pyramidMidpointDiagonalCorners } from './cornerStrategies';
import { extendCubeAreaRecipe, extendPyramidAreaRecipes } from './areaStrategies';
import { nativeSectionCorners } from './nativeSectionStrategies';
import { parallelFaceSectionCorners } from './parallelFaceSectionStrategies';
import { extendParallelFaceSectionKindRecipes } from './parallelFaceSectionKindStrategies';
import { midpointSectionCorners, extendMidpointSectionKindRecipes } from './midpointSectionStrategies';
import { extendNativeSectionKindRecipes } from './nativeSectionKindStrategies';
import { extendNativeSectionAreaRecipes } from './nativeSectionAreaStrategies';
import { homotheticSectionCorners } from './homotheticSectionStrategies';
import { extendHomotheticSectionAreaRecipes } from './homotheticSectionAreaStrategies';
import { extendParallelFaceSectionAreaRecipes } from './parallelFaceSectionAreaStrategies';
import { extendPyramidProjectedHeightRecipe } from './pyramidProjectedHeightStrategies';
import { areaRegularFan, areaTrianglePolygon } from '../rules/solidMeasures';
import { SECTION_AREA_RELATION_RULES } from '../rules/sectionAreaRelations';
import { areaTriangleHomothety } from '../rules/triangleHomothety';
import { sectionAreaInteriorFan } from '../rules/interiorFanArea';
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
  QUALITATIVE_RELATION_RULES,
  METRIC_RULES,
  ELEMENTARY_METRIC_RULES,
  ANGLE_METRIC_RULES,
  TRANSLATION_RULES,
  LINEAR_ANGLE_RULES,
  ANGLE_PROJECTION_RULES,
  DISTANCE_READING_RULES,
  DIVISION_PAIR_RULES,
  [regularDiameterIncidence, regularHexagonDirections, regularHexagonCentreDirections],
  SECTION_INCIDENCE_RULES,
  SECTION_PARALLELOGRAM_TRACE_RULES,
  SECTION_RATIO_RULES,
  [sectionMenelaus],
  [sectionParallelIntercept],
  SECTION_SHAPE_RULES,
  SECTION_CONGRUENCE_RULES,
  PARALLEL_PROPERTY_RULES,
  SECTION_AREA_RULES,
  POLYGON_PARTITION_RULES,
  TRAPEZOID_STRIP_RULES,
  POLYGON_PROJECTION_RULES,
  SECTION_REGULAR_TRANSVERSAL_RULES,
  INCIDENCE_SEPARATION_RULES,
  PROJECTION_DIVISION_RULES,
  [
    positionNativeOutside,
    positionDivisionOutside,
    positionParallelLinePlane,
    positionParallelCarrierOutside,
    positionPlaneDirections,
    areaRegularFan,
    areaTrianglePolygon,
  ],
  SECTION_AREA_RELATION_RULES,
  [areaTriangleHomothety, sectionAreaInteriorFan],
  [rightTriangleOffsetAltitude, perpendicularOffsetLength],
  SECTION_PARALLELOGRAM_AREA_RULES,
  [sectionAreaTrapezoid],
  [parallelogramSupplement],
  GENERAL_DEFINITION_RULES,
  COSINE_LENGTH_RULES,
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
    ? nativeSectionCorners(input).flatMap((corner) =>
        extendNativeSectionAreaRecipes(input.base, input.context, corner, input.openMetricAreaCycles),
      )
    : [];
export const homotheticSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section'
    ? homotheticSectionCorners(input).flatMap((corner) => extendHomotheticSectionAreaRecipes(input.base, input.context, corner))
    : [];
const parallelFaceSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section'
    ? parallelFaceSectionCorners(input).flatMap((corner) => {
        const projected = extendPyramidProjectedHeightRecipe(input.base, input.context, corner);
        return [...extendParallelFaceSectionAreaRecipes(input.base, input.context, corner), ...(projected ? [projected] : [])];
      })
    : [];
export const retainedTraceSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section'
    ? retainedTraceSectionCorners(input).flatMap((corner) => extendRetainedTraceSectionAreaRecipes(input.base, input.context, corner))
    : [];
export const SECTION_AREA_PLANNERS: readonly SectionPlanner[] = Object.freeze([
  regularMidpointSectionAreaPlanner,
  centralBoxSectionAreaPlanner,
  cubeSectionAreaPlanner,
  pyramidSectionAreaPlanner,
  nativeSectionAreaPlanner,
  homotheticSectionAreaPlanner,
  parallelFaceSectionAreaPlanner,
  retainedTraceSectionAreaPlanner,
  tetrahedronMidpointSectionAreaPlanner,
  hexagonalPrismSectionAreaPlanner,
]);

/** Native classification uses the same boundary proof and its own theorem-complete tail. */
const nativeSectionKindPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section-kind'
    ? nativeSectionCorners(input).flatMap((corner) => extendNativeSectionKindRecipes(input.base, input.context, corner))
    : [];
const parallelFaceSectionKindPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section-kind'
    ? parallelFaceSectionCorners(input).flatMap((corner) => extendParallelFaceSectionKindRecipes(input.base, input.context, corner))
    : [];
const midpointSectionKindPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section-kind'
    ? midpointSectionCorners(input).flatMap((corner) => extendMidpointSectionKindRecipes(input.base, input.context, corner))
    : [];
export const SECTION_KIND_PLANNERS: readonly SectionPlanner[] = Object.freeze([
  nativeSectionKindPlanner,
  parallelFaceSectionKindPlanner,
  midpointSectionKindPlanner,
  hexagonalPrismSectionKindPlanner,
]);
