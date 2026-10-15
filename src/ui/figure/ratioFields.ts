import { tr } from '../../i18n/messages';
/** What the two fields of a division ratio `m : n` say about themselves, in the add form and in the point's editor. */

import { parseRatioParts } from '../../model/definitions';

/** The parse of both terms, and the one sentence for the case the model refuses on both together. */
export function ratioFieldsStatus(m: string, n: string) {
  const parts = parseRatioParts(m, n);
  return {
    ...parts,
    sharedError: parts.bothZero ? tr('Обе части отношения не могут быть нулём одновременно') : null,
  };
}
