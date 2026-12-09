import { metricParallelHeights } from '../rules/parallelHeights';
import { parallelTransitive } from '../rules/parallelProperties';
import { positionDivisionOutside } from '../rules/positions';
import { PARALLEL_PROJECTION_RULES } from '../rules/parallelProjection';
import {
  sectionThales,
  sectionThalesNonparallel,
  sectionDivisionSolve,
  sectionDivisionScale,
  sectionScaleAsDivision,
  sectionScaleCompose,
} from '../rules/sectionRatios';
import { constructionLineIntersection, sectionCollinearDirections } from '../rules/sectionIncidence';
import { sectionDiagonalMidpoints } from '../rules/sectionShapes';
import { parallelogramSupplement } from '../rules/parallelogramSupplement';
import { GENERAL_DEFINITION_RULES } from '../rules/generalDefinitions';
import { COSINE_LENGTH_RULES } from '../rules/cosineLength';
/** The declared measure language is independent of question preparation and optional accelerators. */
import type { RuleRegistry } from '../claim/types';
import { METRIC_RULES } from '../rules/metricRegistry';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { MEASURE_READING_RULES } from '../rules/measureReadings';
import { centreMediansCross, parallelogramCentreDiagonals, triangleCentroidMedian } from '../rules/faceCentres';
import { incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { definitionNativeRectangle, octahedronCentralAxes } from '../rules/nativeSolidProperties';
import { positionNativeOutside } from '../rules/positions';

import { sectionThalesConverse, sectionScaleLength } from '../rules/sectionRatios';
import { sectionNativeFace, sectionNoncollinear } from '../rules/sectionIncidence';
import { perpendicularThree } from '../rules/angleProjection';
import { regularDiameter, regularDiameterIncidence, regularHexagonDiameter } from '../rules/regularDiameter';
import { pyramidFaceApothem } from '../rules/pyramidDimensions';
import { pyramidProjectedMedianLength } from '../rules/pyramidProjectedMedianLength';
import { perpendicularBisectorPlane } from '../rules/perpendicularBisectorPlane';

export const MEASURE_ACTIVATION_ENABLED: boolean = true;

const unique = new Map<string, RuleRegistry[number]>();
for (const rule of [
  ...METRIC_RULES,
  metricParallelHeights,
  pyramidFaceApothem,
  pyramidProjectedMedianLength,
  ...PARALLEL_PROJECTION_RULES,
  parallelTransitive,
  positionDivisionOutside,
  sectionThales,
  sectionThalesNonparallel,
  sectionDivisionSolve,
  sectionDivisionScale,
  sectionScaleAsDivision,
  sectionScaleCompose,
  constructionLineIntersection,
  sectionCollinearDirections,
  ...GENERAL_DEFINITION_RULES,
  ...COSINE_LENGTH_RULES,
  sectionDiagonalMidpoints,
  parallelogramSupplement,
  ...ELEMENTARY_METRIC_RULES,
  ...ANGLE_METRIC_RULES,
  ...MEASURE_READING_RULES,
  triangleCentroidMedian,
  parallelogramCentreDiagonals,
  centreMediansCross,
  definitionNativeRectangle,
  incidenceNoncollinearPlane,
  positionNativeOutside,
  sectionThalesConverse,
  sectionScaleLength,
  sectionNativeFace,
  sectionNoncollinear,
  perpendicularThree,
  regularHexagonDiameter,
  regularDiameter,
  regularDiameterIncidence,
  octahedronCentralAxes,
  perpendicularBisectorPlane,
]) {
  const previous = unique.get(rule.id);
  if (previous && previous !== rule) throw Error(`Conflicting measure rule implementation: ${rule.id}`);
  unique.set(rule.id, rule);
}
export const MEASURE_RULES: RuleRegistry = Object.freeze([...unique.values()]);
