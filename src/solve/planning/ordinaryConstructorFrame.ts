/** Ordinary families share a worksheet source frame; each proposed world and extracted root keeps its narrower allowance. */
import { continuationInventoryLimits } from '../claim/checkedFragments';
import { freezeConstructorCatalogue } from '../claim/constructorCatalogue';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { searchLimits } from '../claim/replay';
import type { ProofSnapshot } from '../claim/types';

const inventory = continuationInventoryLimits(searchLimits());
export const ORDINARY_CONSTRUCTOR_FRAME = Object.freeze({
  auxiliaries: inventory.auxiliaries,
  depth: inventory.depth,
  enumeration: inventory.facts,
});

export function ordinaryConstructorFrame(snapshot: ProofSnapshot): ProofSnapshot | null {
  if (snapshot.section) throw Error('Section constructor ownership requires its original compiler');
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
