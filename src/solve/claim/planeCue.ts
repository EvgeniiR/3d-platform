import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { displayName } from '../../math/format';
import type { Cue, CueColor } from '../types';
import { planeTriple } from './planes';
import { resolvePlane } from './truth';
import type { NamingContext, ProofSnapshot } from './types';

/** Relative direction witnesses label the carrier but never become its drawn outline. */
export function semanticPlaneCue(
  snapshot: ProofSnapshot,
  naming: NamingContext,
  id: string,
  color: CueColor = 'aux',
): Extract<Cue, { kind: 'plane' }> {
  const ref = naming.planeRef(id),
    def = readPlaneRef(ref),
    carrier = resolvePlane(snapshot, id);
  if (typeof def === 'string' || !carrier) throw new Error('Invalid semantic plane cue');
  const point = (id: string) => displayName(naming.point(id).name);
  const label = formatPlane(def, { point, line: (a, b) => point(a) + point(b), plane: (ids) => ids.map(point).join('') }, 'field');
  // Only the through-points branch supplies a literal established polygon; relative forms
  // require a separately certified boundary before an assembly may draw an outline.
  const triple = planeTriple(snapshot, id);
  const outline = triple ? ref.refs.map((id) => naming.point(id).position) : undefined;
  return { kind: 'plane', plane: carrier, label, color, ...(outline ? { outline } : {}) };
}
