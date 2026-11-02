/** Audited original source callbacks keep their checked conclusions across compatible definition growth. */
import type { RuleRegistry } from '../claim/types';
import { sourceAdmit } from './pilotSources';
import { definitionBox, definitionPrism } from './definitionBoxPrism';
import { definitionRegularBase, pyramidHeightDirection, pyramidStatedHeight } from './definitionRegular';
import { definitionOctahedron } from './definitionOctahedron';
import { pyramidApothemHeight } from './pyramidAltitude';
import { pyramidStatedApothem } from './pyramidDimensions';
import { GENERAL_DEFINITION_RULES } from './generalDefinitions';
import { sectionNativeFace } from './sectionIncidence';
import { definitionNativeRectangle } from './nativeSolidProperties';

const originals = [
  sourceAdmit,
  definitionBox,
  definitionPrism,
  definitionRegularBase,
  definitionOctahedron,
  pyramidHeightDirection,
  pyramidStatedHeight,
  pyramidApothemHeight,
  pyramidStatedApothem,
  sectionNativeFace,
  definitionNativeRectangle,
  ...GENERAL_DEFINITION_RULES,
];
export function ordinarySourceChecks(rules: RuleRegistry) {
  return originals
    .filter((original) => rules.some((rule) => rule.id === original.id && rule.check === original.check))
    .map((rule) => rule.check);
}
