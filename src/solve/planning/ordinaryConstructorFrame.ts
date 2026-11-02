/** The source definition inventory has a separate capacity from each extracted proof's auxiliary allowance. */
import { freezeConstructorCatalogue } from '../claim/constructorCatalogue';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { searchLimits } from '../claim/replay';
import type { ProofSnapshot } from '../claim/types';

const limits = searchLimits();
const introductions = Math.min(limits.facts, limits.applications);
export const ORDINARY_CONSTRUCTOR_FRAME = Object.freeze({
  auxiliaries: introductions,
  depth: limits.depth,
  enumeration: limits.facts,
});

export function ordinaryConstructorFrame(snapshot: ProofSnapshot): ProofSnapshot | null {
  if (snapshot.section) throw Error('Section constructors require their source corner authority');
  const auxiliaries = Object.fromEntries(Object.entries(snapshot.points).filter(([, point]) => point.origin === 'auxiliary'));
  // Validation starts from given points, so an existing auxiliary never conceals its definition ancestry.
  const source = {
    ...snapshot,
    points: Object.fromEntries(Object.entries(snapshot.points).filter(([, point]) => point.origin === 'given')),
  };
  const checked = freezeConstructorCatalogue(source, auxiliaries, [], ORDINARY_CONSTRUCTOR_FRAME);
  if (!checked.ok) return null;
  if (stableKey(checked.catalogue) === stableKey(snapshot.constructors)) return snapshot;
  const { id: _id, ...data } = snapshot;
  return freezeSnapshot({ ...data, constructors: checked.catalogue });
}
