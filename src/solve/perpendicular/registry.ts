/** Existing theorem objects only; public activation belongs to the dispatcher owner. */
import type { RuleRegistry } from '../claim/types';
import { recognizeRegularTetrahedron, definitionRegularBase, pyramidHeightDirection } from '../rules/definitionRegular';
import { constructionMidpoint, squareDiagonalDirections, squareDiagonals } from '../rules/pilotSquarePyramid';
import { regularCentre } from '../rules/regularMetric';
import { regularDiameterIncidence } from '../rules/regularDiameter';
import { definitionBox, definitionPrism } from '../rules/definitionBoxPrism';
import { perpendicularPlanes } from '../rules/angleProjection';
import { parallelPerpendicularTransfer, perpendicularParallelNormal } from '../rules/parallelTransport';
import { parallelOnLine } from '../rules/angleMetric';
import {
  incidenceDefinition,
  incidenceAffine,
  incidenceLineInPlane,
  incidencePointOnContainedLine,
  perpendicularPlaneDirection,
  perpendicularTwoDirections,
} from '../rules/pilotIncidence';
import { metricIsoscelesAltitude } from '../rules/elementaryMetric';
import { sourceAdmit } from '../rules/pilotSources';

export const PERPENDICULAR_RULES: RuleRegistry = Object.freeze([
  sourceAdmit,
  definitionBox,
  definitionPrism,
  parallelOnLine,
  perpendicularParallelNormal,
  recognizeRegularTetrahedron,
  definitionRegularBase,
  constructionMidpoint,
  regularCentre,
  squareDiagonalDirections,
  squareDiagonals,
  pyramidHeightDirection,
  regularDiameterIncidence,
  incidenceAffine,
  incidencePointOnContainedLine,
  perpendicularTwoDirections,
  incidenceDefinition,
  incidenceLineInPlane,
  perpendicularPlaneDirection,
  parallelPerpendicularTransfer,
  perpendicularPlanes,
  metricIsoscelesAltitude,
]);
