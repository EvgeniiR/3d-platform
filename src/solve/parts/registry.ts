/** Private finite family registry; public activation is separately owned. */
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
  ...PYRAMID_PART_RULES,
]);
