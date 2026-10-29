/** Both school methods authenticate the same source; theorem search owns the live definition domain. */
import { memoized } from '../solveMemo';
import type { SolveInput } from '../types';
import { prepareOrdinarySection } from './ordinary';
import type { SectionPreparation } from './prepare';

export function prepareSectionShared(input: SolveInput, kind: 'section' | 'section-kind'): SectionPreparation {
  return memoized('ordinary-section-source', kind, input, () => prepareOrdinarySection(input, kind));
}
