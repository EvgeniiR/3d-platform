/** Private finite family registry; public activation is separately owned. */
import type { RuleRegistry } from '../claim/types';
import { definitionBox } from '../rules/definitionBoxPrism';
import { sourceAdmit } from '../rules/pilotSources';
import { volumeTrirectangular } from '../rules/tetraVolume';
import { VOLUME_PART_RULES } from '../rules/volumeParts';

export const PART_RULES: RuleRegistry = Object.freeze([sourceAdmit, definitionBox, volumeTrirectangular, ...VOLUME_PART_RULES]);
