import { incidenceReplaceCarrier } from '../rules/parallelProjection';
/** Standalone angle rule composition; production dispatch has a separate activation gate. */
import type { RuleRegistry } from '../claim/types';
import { METRIC_RULES } from '../rules/metricRegistry';
import { ANGLE_METRIC_RULES, requestedIsoscelesApex } from '../rules/angleMetric';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { TRANSLATION_RULES } from '../rules/translation';
import { LATERAL_FACE_RULES } from '../rules/lateralFaces';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { regularCentralAngle, regularChord } from '../rules/regularPolygon';
import { metricParallelHeights } from '../rules/parallelHeights';
import { angleAreaProjection } from '../rules/areaProjectionAngle';
import { LINEAR_ANGLE_RULES } from '../rules/linearAngle';
import { PARALLEL_PROPERTY_RULES } from '../rules/parallelProperties';
import { ANGLE_PROJECTION_RULES } from '../rules/angleProjection';
import { DISTANCE_READING_RULES } from '../rules/distanceReadings';
import { DIVISION_PAIR_RULES } from '../rules/divisionPair';
import { volumeBoxCorners } from '../rules/boxCornersVolume';
import { regularDiameter, regularDiameterIncidence, regularHexagonDiameter } from '../rules/regularDiameter';
import { angleDihedralRealization } from '../rules/dihedralRealization';
import {
  sectionPlaneDefinition,
  sectionDirectionContained,
  sectionParallelMembership,
  sectionNativeFace,
  incidenceNoncollinear,
  sectionNoncollinear,
  sectionNonparallel,
  sectionDirectionTransfer,
} from '../rules/sectionIncidence';
import { incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { positionDivisionOutside, positionNativeOutside, positionPlaneDirections } from '../rules/positions';
import { sectionThalesConverse } from '../rules/sectionRatios';
import { SECTION_SHAPE_RULES } from '../rules/sectionShapes';
import { definitionNativeRectangle } from '../rules/nativeSolidProperties';
import { parallelogramCentreDiagonals } from '../rules/faceCentres';
import { requestedPyramidFaceApothem } from '../rules/pyramidDimensions';

export const ANGLE_ACTIVATION_ENABLED: boolean = true;

const composedRules: RuleRegistry = [
  ...METRIC_RULES,
  incidenceReplaceCarrier,
  angleAreaProjection,
  metricParallelHeights,
  ...ELEMENTARY_METRIC_RULES,
  ...ANGLE_METRIC_RULES,
  requestedIsoscelesApex,
  ...TRANSLATION_RULES,
  ...LATERAL_FACE_RULES,
  ...LINEAR_ANGLE_RULES,
  ...PARALLEL_PROPERTY_RULES,
  ...ANGLE_PROJECTION_RULES,
  ...DISTANCE_READING_RULES,
  ...DIVISION_PAIR_RULES,
  volumeBoxCorners,
  definitionOctahedron,
  regularCentralAngle,
  regularChord,
  regularHexagonDiameter,
  regularDiameter,
  regularDiameterIncidence,
  ...SECTION_SHAPE_RULES,
  definitionNativeRectangle,
  parallelogramCentreDiagonals,
  requestedPyramidFaceApothem,
  angleDihedralRealization,
  sectionNativeFace,
  incidenceNoncollinear,
  sectionNoncollinear,
  sectionThalesConverse,
  sectionPlaneDefinition,
  sectionDirectionContained,
  sectionParallelMembership,
  // The authored plane is carried to the parallel plane of its ray ends by the criterion of parallel planes.
  sectionNonparallel,
  sectionDirectionTransfer,
  incidenceNoncollinearPlane,
  positionDivisionOutside,
  positionNativeOutside,
  positionPlaneDirections,
];
const uniqueRules = new Map<string, RuleRegistry[number]>();
for (const rule of composedRules) {
  const previous = uniqueRules.get(rule.id);
  if (previous && previous !== rule) throw new Error(`Conflicting angle rule implementation: ${rule.id}`);
  uniqueRules.set(rule.id, rule);
}
export const ANGLE_RULES: RuleRegistry = Object.freeze([...uniqueRules.values()]);
