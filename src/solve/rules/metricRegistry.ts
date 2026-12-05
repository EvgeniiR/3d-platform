import { metricEquilateralCevians } from './equilateralCevians';
import { congruentCornerCuts } from './congruentCornerCuts';
import { rightTriangleOffsetAltitude } from './rightTriangleOffsetAltitude';
import { metricAltitudeSine } from './metricAltitudeSine';
import { GENERAL_DEFINITION_RULES } from './generalDefinitions';
import { COSINE_LENGTH_RULES } from './cosineLength';
import { parallelogramSupplement } from './parallelogramSupplement';
import { sectionShape, sectionDiagonalMidpoints, sectionParallelogramBimedian } from './sectionShapes';
import { projectionParallelDivision } from './parallelProjection';
import { metricCongruentRightTriangles, metricIsoscelesAltitude } from './elementaryMetric';
import {
  sectionThalesConverse,
  sectionScaleLength,
  sectionDivisionScale,
  sectionDivisionSolve,
  sectionParallelDivisionTransfer,
} from './sectionRatios';
import { sectionNativeFace, incidenceNoncollinear, sectionNoncollinear, sectionCollinearDirections } from './sectionIncidence';
import { pyramidStatedApothem } from './pyramidDimensions';
import { inverseBoxEdge } from './inverseDimensions';
import type { RuleRegistry } from '../claim/types';
import { sourceAdmit } from './pilotSources';
import { definitionBox, definitionPrism } from './definitionBoxPrism';
import { recognizeRegularTetrahedron, definitionRegularBase, pyramidHeightDirection, pyramidStatedHeight } from './definitionRegular';
import {
  incidenceDefinition,
  incidenceAffine,
  incidenceLineInPlane,
  incidencePointOnContainedLine,
  perpendicularPlaneDirection,
  perpendicularTwoDirections,
} from './pilotIncidence';
import { constructionMidpoint, squareCentre, squareDiagonalDirections, squareDiagonals, squareMidpointRadius } from './pilotSquarePyramid';
import {
  constructionFootLine,
  constructionFootPlane,
  metricPythagoras,
  metricPythagorasLeg,
  metricRightTriangleAltitude,
  distancePerpendicular,
  distanceZero,
  distanceAffineScale,
  distanceShareScale,
} from './pilotMetric';
import { REGULAR_METRIC_RULES } from './regularMetric';
import { metricAltitudeArea } from './altitudeArea';
import { TRIANGLE_AREA_RULES } from './triangleArea';
import {
  parallelMidpointTransfer,
  parallelPerpendicularTransfer,
  perpendicularParallelNormal,
  metricEqualSegment,
} from './parallelTransport';
import { similarityParallelDivision } from './similarityDivision';
import { distanceCentralSymmetry, distanceParallelLine, distanceEqualTransfer, projectionFootPlane, distanceFromFoot } from './projection';
import { TETRA_VOLUME_RULES } from './tetraVolume';
import { definitionOctahedron } from './definitionOctahedron';
import { regularCentralAngle, regularChord } from './regularPolygon';
import { metricDivisionLength, metricAffineLength, metricPythagorasConverse, metricFootLineLengths } from './elementaryMetric';
import { TRANSLATION_RULES } from './translation';
import { INCIDENCE_PARALLEL_RULES } from './incidenceParallelCarrier';
import { ENDPOINT_IDENTIFICATION_RULES } from './endpointIdentification';
import { ANGLE_METRIC_RULES } from './angleMetric';
import { ANGLE_PROJECTION_RULES } from './angleProjection';
import { DISTANCE_READING_RULES } from './distanceReadings';
import { metricDivisionPair } from './divisionPair';
import { volumeBoxCorners } from './boxCornersVolume';
import { parallelTransitive, regularParallelChords } from './parallelProperties';
import { regularDiameterIncidence } from './regularDiameter';
import { regularInscribedRightAngle } from './regularInscribed';
import { incidenceNormalProjection } from './normalProjectionIncidence';
import { pyramidApothemHeight } from './pyramidAltitude';

/** Common checked metric catalog; query obligations determine discovery separately. */
const common: RuleRegistry = [
  rightTriangleOffsetAltitude,
  metricAltitudeSine,
  squareDiagonalDirections,
  regularInscribedRightAngle,
  pyramidApothemHeight,
  incidenceNormalProjection,
  parallelTransitive,
  regularParallelChords,
  regularDiameterIncidence,
  sectionParallelogramBimedian,
  sourceAdmit,
  ...GENERAL_DEFINITION_RULES,
  ...COSINE_LENGTH_RULES,
  parallelogramSupplement,
  sectionDiagonalMidpoints,
  sectionShape,
  distanceCentralSymmetry,
  projectionParallelDivision,
  metricCongruentRightTriangles,
  metricEquilateralCevians,
  congruentCornerCuts,
  metricIsoscelesAltitude,
  sectionCollinearDirections,
  sectionDivisionScale,
  sectionDivisionSolve,
  sectionThalesConverse,
  sectionScaleLength,
  sectionNativeFace,
  incidenceNoncollinear,
  sectionNoncollinear,
  inverseBoxEdge,
  pyramidStatedApothem,
  definitionBox,
  definitionPrism,
  recognizeRegularTetrahedron,
  definitionRegularBase,
  pyramidHeightDirection,
  pyramidStatedHeight,
  constructionMidpoint,
  squareCentre,
  squareMidpointRadius,
  squareDiagonals,
  incidenceDefinition,
  incidenceAffine,
  incidenceLineInPlane,
  incidencePointOnContainedLine,
  perpendicularPlaneDirection,
  perpendicularTwoDirections,
  constructionFootLine,
  constructionFootPlane,
  metricPythagoras,
  metricPythagorasLeg,
  metricRightTriangleAltitude,
  metricAltitudeArea,
  distancePerpendicular,
  distanceZero,
  distanceAffineScale,
  distanceShareScale,
  ...REGULAR_METRIC_RULES,
  ...TRIANGLE_AREA_RULES,
  parallelMidpointTransfer,
  sectionParallelDivisionTransfer,
  parallelPerpendicularTransfer,
  perpendicularParallelNormal,
  similarityParallelDivision,
  metricEqualSegment,
  distanceParallelLine,
  distanceEqualTransfer,
  projectionFootPlane,
  distanceFromFoot,
  ...TETRA_VOLUME_RULES,
  // Additional direct-source recipes request these rules through their finite demand sets.
  definitionOctahedron,
  regularCentralAngle,
  regularChord,
  metricDivisionLength,
  metricAffineLength,
  metricPythagorasConverse,
  metricFootLineLengths,
  ...TRANSLATION_RULES,
  ...INCIDENCE_PARALLEL_RULES,
  ...ENDPOINT_IDENTIFICATION_RULES,
  ...ANGLE_METRIC_RULES,
  ...ANGLE_PROJECTION_RULES,
  ...DISTANCE_READING_RULES,
  metricDivisionPair,
  volumeBoxCorners,
];
const unique = new Map<string, RuleRegistry[number]>();
for (const rule of common) {
  const previous = unique.get(rule.id);
  if (previous && previous !== rule) throw Error(`Conflicting common metric rule implementation: ${rule.id}`);
  unique.set(rule.id, rule);
}
export const METRIC_RULES: RuleRegistry = Object.freeze([...unique.values()]);
