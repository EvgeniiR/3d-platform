/** Existing theorem objects only; public activation belongs to the dispatcher owner. */
import type { RuleRegistry } from '../claim/types';
import { recognizeRegularTetrahedron, definitionRegularBase, pyramidHeightDirection } from '../rules/definitionRegular';
import { constructionMidpoint, pyramidStatedHeight, squareDiagonalDirections, squareDiagonals } from '../rules/pilotSquarePyramid';
import { regularCentre, regularSideAltitude } from '../rules/regularMetric';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { regularParallelChords } from '../rules/parallelProperties';
import { sectionDirectionContained, sectionParallelMembership } from '../rules/sectionIncidence';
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
  // The structural techniques of the planner read these (a stated height, a regular side's altitude, parallel chords, a direction through a point).
  pyramidStatedHeight,
  regularSideAltitude,
  regularParallelChords,
  sectionDirectionContained,
  sectionParallelMembership,
  definitionOctahedron,
]);
