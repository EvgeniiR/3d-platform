/** One object per theorem ID; production dispatch owns activation. */
import type { RuleRegistry } from '../claim/types';
import { definitionBox, definitionPrism } from '../rules/definitionBoxPrism';
import { definitionRegularBase } from '../rules/definitionRegular';
import { incidenceAffine, incidenceDefinition, incidenceLineInPlane } from '../rules/pilotIncidence';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { sectionParallelogram, sectionDiagonalMidpoints } from '../rules/sectionShapes';
import { sectionScaleCompose, sectionThalesConverse } from '../rules/sectionRatios';
import { CONCURRENCY_RULES } from '../rules/concurrency';
import { PARALLEL_PROPERTY_RULES } from '../rules/parallelProperties';
import { sourceAdmit } from '../rules/pilotSources';
import { POSITION_RULES } from '../rules/positions';
import {
  sectionDirectionContained,
  sectionDirectionTransfer,
  sectionNativeFace,
  sectionNoncollinear,
  sectionNonparallel,
  sectionCollinearDirections,
  sectionNoncollinearTransfer,
  sectionNonparallelTransfer,
} from '../rules/sectionIncidence';

const composed: RuleRegistry = [
  sourceAdmit,
  definitionBox,
  definitionPrism,
  definitionRegularBase,
  incidenceDefinition,
  incidenceLineInPlane,
  incidenceAffine,
  constructionMidpoint,
  sectionParallelogram,
  sectionDiagonalMidpoints,
  sectionThalesConverse,
  sectionScaleCompose,
  sectionCollinearDirections,
  sectionNoncollinearTransfer,
  sectionNonparallelTransfer,
  sectionNativeFace,
  sectionNoncollinear,
  sectionNonparallel,
  sectionDirectionContained,
  sectionDirectionTransfer,
  ...PARALLEL_PROPERTY_RULES,
  ...POSITION_RULES,
  ...CONCURRENCY_RULES,
];
const unique = new Map(composed.map((rule) => [rule.id, rule]));
for (const rule of composed) if (unique.get(rule.id) !== rule) throw new Error(`Conflicting position rule: ${rule.id}`);
export const POSITION_ADAPTER_RULES: RuleRegistry = Object.freeze([...unique.values()]);
