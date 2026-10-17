/** Existing theorem objects only; public activation belongs to the dispatcher owner. */
import type { RuleRegistry } from '../claim/types';
import { definitionBox } from '../rules/definitionBoxPrism';
import { perpendicularPlanes } from '../rules/angleProjection';
import { parallelPerpendicularTransfer } from '../rules/parallelTransport';
import { incidenceDefinition, incidenceLineInPlane, perpendicularPlaneDirection } from '../rules/pilotIncidence';
import { sourceAdmit } from '../rules/pilotSources';

export const PERPENDICULAR_RULES: RuleRegistry = Object.freeze([
  sourceAdmit,
  definitionBox,
  incidenceDefinition,
  incidenceLineInPlane,
  perpendicularPlaneDirection,
  parallelPerpendicularTransfer,
  perpendicularPlanes,
]);
