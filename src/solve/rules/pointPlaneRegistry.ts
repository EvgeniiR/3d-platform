import { sectionShape, sectionDiagonalMidpoints } from './sectionShapes';
import { projectionParallelDivision } from './parallelProjection';
import { metricCongruentRightTriangles, metricIsoscelesAltitude } from './elementaryMetric';
import { sectionThalesConverse, sectionScaleLength } from './sectionRatios';
import { sectionNativeFace, sectionNoncollinear } from './sectionIncidence';
import { pyramidStatedApothem } from './pyramidDimensions';
/** Shared closed rules for the bounded point-to-plane framework and its standalone wrapper. */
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
import { constructionMidpoint, squareCentre, squareDiagonals, squareMidpointRadius } from './pilotSquarePyramid';
import {
  constructionFootLine,
  metricPythagoras,
  metricPythagorasLeg,
  metricRightTriangleAltitude,
  distancePerpendicular,
  distanceZero,
  distanceAffineScale,
  distanceShareScale,
} from './pilotMetric';
import { REGULAR_METRIC_RULES } from './regularMetric';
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
import { constructionTranslation, incidenceTranslation } from './translation';
import { parallelOnLine } from './angleMetric';
import { perpendicularPlanes, perpendicularPlaneSection } from './angleProjection';
import { projectionFootLine } from './distanceReadings';
import { metricDivisionPair } from './divisionPair';
import { volumeBoxCorners } from './boxCornersVolume';

/** Dispatch admitted point-to-plane tasks through the checked semantic proof framework. */
export const POINT_PLANE_ACTIVATION_ENABLED: boolean = true;

export const POINT_PLANE_RULES: RuleRegistry = Object.freeze([
  sourceAdmit,
  sectionDiagonalMidpoints,
  sectionShape,
  distanceCentralSymmetry,
  projectionParallelDivision,
  metricCongruentRightTriangles,
  metricIsoscelesAltitude,
  sectionThalesConverse,
  sectionScaleLength,
  sectionNativeFace,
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
  metricPythagoras,
  metricPythagorasLeg,
  metricRightTriangleAltitude,
  distancePerpendicular,
  distanceZero,
  distanceAffineScale,
  distanceShareScale,
  ...REGULAR_METRIC_RULES,
  ...TRIANGLE_AREA_RULES,
  parallelMidpointTransfer,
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
  constructionTranslation,
  incidenceTranslation,
  parallelOnLine,
  perpendicularPlanes,
  perpendicularPlaneSection,
  projectionFootLine,
  metricDivisionPair,
  volumeBoxCorners,
]);
