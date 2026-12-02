import { definitionGeneralBase, definitionGeneralExtrusion } from '../rules/generalDefinitions';
import { areaHeron } from '../rules/triangleArea';
import { metricPythagoras } from '../rules/pilotMetric';
/** One object per theorem ID; production dispatch owns activation. */
import type { RuleRegistry } from '../claim/types';
import { definitionBox, definitionPrism } from '../rules/definitionBoxPrism';
import { recognizeRegularTetrahedron, definitionRegularBase } from '../rules/definitionRegular';
import { incidenceAffine, incidenceDefinition, incidenceLineInPlane } from '../rules/pilotIncidence';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { sectionParallelogram, sectionDiagonalMidpoints, sectionShape } from '../rules/sectionShapes';
import { sectionScaleCompose, sectionThalesConverse, sectionParallelDivisionTransfer } from '../rules/sectionRatios';
import { parallelMidpointTransfer } from '../rules/parallelTransport';
import { CONCURRENCY_RULES } from '../rules/concurrency';
import { PARALLEL_PROPERTY_RULES } from '../rules/parallelProperties';
import { sourceAdmit } from '../rules/pilotSources';
import { POSITION_RULES, positionOutsideSpanned } from '../rules/positions';
import { incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { incidenceReplaceCollinear } from '../rules/parallelProjection';
import {
  sectionDirectionContained,
  sectionDirectionTransfer,
  sectionPlaneDirectionTransfer,
  sectionPlaneDefinition,
  sectionNativeFace,
  sectionNoncollinear,
  sectionNoncollinearArea,
  sectionNonparallel,
  sectionCollinearDirections,
  sectionNoncollinearTransfer,
  sectionNonparallelTransfer,
  sectionParallelMembership,
} from '../rules/sectionIncidence';

const composed: RuleRegistry = [
  sourceAdmit,
  areaHeron,
  metricPythagoras,
  definitionGeneralBase,
  definitionGeneralExtrusion,
  definitionBox,
  definitionPrism,
  recognizeRegularTetrahedron,
  definitionRegularBase,
  incidenceDefinition,
  incidenceLineInPlane,
  incidenceAffine,
  incidenceNoncollinearPlane,
  incidenceReplaceCollinear,
  constructionMidpoint,
  sectionParallelogram,
  sectionShape,
  sectionDiagonalMidpoints,
  sectionThalesConverse,
  sectionScaleCompose,
  parallelMidpointTransfer,
  sectionParallelDivisionTransfer,
  sectionCollinearDirections,
  sectionNoncollinearTransfer,
  sectionNonparallelTransfer,
  sectionNativeFace,
  sectionNoncollinear,
  sectionNoncollinearArea,
  sectionNonparallel,
  sectionDirectionContained,
  sectionDirectionTransfer,
  sectionPlaneDirectionTransfer,
  sectionPlaneDefinition,
  sectionParallelMembership,
  ...PARALLEL_PROPERTY_RULES,
  ...POSITION_RULES,
  positionOutsideSpanned,
  ...CONCURRENCY_RULES,
];
const unique = new Map(composed.map((rule) => [rule.id, rule]));
for (const rule of composed) if (unique.get(rule.id) !== rule) throw new Error(`Conflicting position rule: ${rule.id}`);
export const POSITION_ADAPTER_RULES: RuleRegistry = Object.freeze([...unique.values()]);
