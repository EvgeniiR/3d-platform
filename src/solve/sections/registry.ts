import { TRANSLATED_CHORD_RULES } from '../rules/translatedChord';
import { parallelChordIntercept } from '../rules/parallelChordIntercept';
import { hexagonalPrismMidlevel } from '../rules/hexagonalPrismMidlevel';
import { regularHexagonArea } from '../rules/regularHexagonArea';
import { cubeMidpointChords } from '../rules/cubeMidpointChords';
import { QUALITATIVE_RELATION_RULES } from '../rules/qualitativeRelations';
import { SECTION_PARALLELOGRAM_TRACE_RULES } from '../rules/sectionParallelogramTrace';
import { POLYGON_PARTITION_RULES } from '../rules/polygonPartitions';
import { TRAPEZOID_STRIP_RULES } from '../rules/trapezoidStrip';
import { PARALLEL_PLANE_TRACE_RULES } from '../rules/parallelPlaneTraces';
import { SECTION_REGULAR_TRANSVERSAL_RULES } from '../rules/regularTransversal';
import { POLYGON_PROJECTION_RULES } from '../rules/polygonProjection';
import { regularHexagonDirections, regularHexagonCentreDirections } from '../rules/regularHexagon';
import { perpendicularOffsetLength } from '../rules/perpendicularOffsetLength';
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
import { regularDiameter, regularDiameterIncidence, regularHexagonDiameter } from '../rules/regularDiameter';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { sectionParallelIntercept } from '../rules/sectionParallelIntercept';
import { SECTION_PARALLELOGRAM_AREA_RULES } from '../rules/sectionParallelogramArea';
import { isoscelesTrapezoidAltitude } from '../rules/isoscelesTrapezoidAltitude';
import { sectionAreaTrapezoid } from '../rules/sectionTrapezoidArea';
import { PARALLEL_PROPERTY_RULES } from '../rules/parallelProperties';
import { parallelogramSupplement } from '../rules/parallelogramSupplement';
import { GENERAL_DEFINITION_RULES } from '../rules/generalDefinitions';
import { COSINE_LENGTH_RULES } from '../rules/cosineLength';
import { sectionMenelaus } from '../rules/sectionMenelaus';
import { SECTION_RATIO_RULES } from '../rules/sectionRatios';
import { SECTION_CONGRUENCE_RULES } from '../rules/sectionPyramidSymmetry';
import { pyramidReflectedCut } from '../rules/pyramidReflectedCut';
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
import { areaRegularFan, areaTrianglePolygon } from '../rules/solidMeasures';
import { SECTION_AREA_RELATION_RULES } from '../rules/sectionAreaRelations';
import { areaTriangleHomothety } from '../rules/triangleHomothety';
import { pyramidFaceApothem } from '../rules/pyramidDimensions';
import { sectionAreaInteriorFan } from '../rules/interiorFanArea';
import { parallelEdgeCuts, threeSimilarCutsArea } from '../rules/trihedralCut';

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
  PARALLEL_PLANE_TRACE_RULES,
  [
    regularHexagonArea,
    hexagonalPrismMidlevel,
    pyramidFaceApothem,
    cubeMidpointChords,
    regularDiameter,
    regularDiameterIncidence,
    regularHexagonDiameter,
    regularHexagonDirections,
    regularHexagonCentreDirections,
  ],
  SECTION_INCIDENCE_RULES,
  SECTION_PARALLELOGRAM_TRACE_RULES,
  SECTION_RATIO_RULES,
  [sectionMenelaus],
  [sectionParallelIntercept, parallelChordIntercept],
  TRANSLATED_CHORD_RULES,
  SECTION_SHAPE_RULES,
  SECTION_CONGRUENCE_RULES,
  [pyramidReflectedCut],
  PARALLEL_PROPERTY_RULES,
  SECTION_AREA_RELATION_RULES,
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
  [areaTriangleHomothety, sectionAreaInteriorFan],
  [parallelEdgeCuts, threeSimilarCutsArea],
  [perpendicularOffsetLength],
  SECTION_PARALLELOGRAM_AREA_RULES,
  [sectionAreaTrapezoid, isoscelesTrapezoidAltitude],
  [parallelogramSupplement],
  GENERAL_DEFINITION_RULES,
  COSINE_LENGTH_RULES,
);
