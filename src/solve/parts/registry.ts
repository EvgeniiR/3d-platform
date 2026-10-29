/** Original selected-body and partition declarations supplement the common school theorem language. */
import { sectionParallelDivisionTransfer } from '../rules/sectionRatios';
import { SELECTED_BODY_RULES } from '../rules/selectedBodies';
import { FACE_CENTRE_BODY_RULES } from '../rules/faceCentreBodies';
import { SOLID_RULES, composeSolidRules } from '../solids/registry';
import type { RuleRegistry } from '../claim/types';
import { definitionBox } from '../rules/definitionBoxPrism';
import { sourceAdmit } from '../rules/pilotSources';
import { volumeTrirectangular } from '../rules/tetraVolume';
import { PYRAMID_PART_RULES } from '../rules/pyramidParts';
import { VOLUME_PART_RULES } from '../rules/volumeParts';

export const PART_RULES: RuleRegistry = composeSolidRules(SOLID_RULES, [
  sourceAdmit,
  definitionBox,
  volumeTrirectangular,
  ...VOLUME_PART_RULES,
  ...FACE_CENTRE_BODY_RULES,
  ...SELECTED_BODY_RULES,
  sectionParallelDivisionTransfer,
  ...PYRAMID_PART_RULES,
]);
