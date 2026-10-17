/** The test-only pilot registry is injected into the core; production dispatch is unchanged. */
import { pyramidHeightDirection } from './definitionRegular';
import type { RuleRegistry } from '../claim/types';
import { sourceAdmit } from './pilotSources';
import {
  incidenceDefinition,
  incidenceAffine,
  incidenceLineInPlane,
  incidencePointOnContainedLine,
  perpendicularPlaneDirection,
  perpendicularTwoDirections,
} from './pilotIncidence';
import { constructionMidpoint, squareCentre, squareMidpointRadius, pyramidStatedHeight } from './pilotSquarePyramid';
import {
  constructionFootLine,
  metricPythagoras,
  metricRightTriangleAltitude,
  distancePerpendicular,
  distanceZero,
  distanceAffineScale,
  distanceShareScale,
} from './pilotMetric';

export const PILOT_RULES: RuleRegistry = Object.freeze([
  sourceAdmit,
  constructionMidpoint,
  squareCentre,
  squareMidpointRadius,
  pyramidStatedHeight,
  pyramidHeightDirection,
  incidenceDefinition,
  incidenceAffine,
  incidenceLineInPlane,
  incidencePointOnContainedLine,
  perpendicularPlaneDirection,
  perpendicularTwoDirections,
  constructionFootLine,
  metricPythagoras,
  metricRightTriangleAltitude,
  distancePerpendicular,
  distanceZero,
  distanceAffineScale,
  distanceShareScale,
]);
