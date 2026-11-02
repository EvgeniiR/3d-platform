/** Exact goal projection shared by the live section adapter and its finite root certificate. */
import type { Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, SectionKindValue } from '../claim/types';
import type { SectionBoundaryProposal } from './types';

export const cycleKey = (recipe: Pick<SectionBoundaryProposal, 'question' | 'cycle'>) =>
  factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle });

export function sectionAreaValue(recipe: Pick<SectionBoundaryProposal, 'question' | 'cycle'>, claim: Claim): Rad | null {
  return recipe.question.kind === 'section' &&
    claim.kind === 'section-area-sq' &&
    claim.plane === recipe.question.plane &&
    factKey({ kind: 'section-boundary', plane: claim.plane, cycle: claim.cycle }) === cycleKey(recipe)
    ? claim.value
    : null;
}
export function sectionKindValue(recipe: Pick<SectionBoundaryProposal, 'question' | 'cycle'>, claim: Claim): SectionKindValue | null {
  return recipe.question.kind === 'section-kind' &&
    claim.kind === 'section-kind' &&
    claim.plane === recipe.question.plane &&
    factKey({ kind: 'section-boundary', plane: claim.plane, cycle: claim.cycle }) === cycleKey(recipe)
    ? claim.value
    : null;
}
