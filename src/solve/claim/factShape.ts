/** Shared semantic discovery keys; metric values are supplied only by checked evidence. */
import { RAD_ZERO } from '../../math/rad';
import { factKey } from './identity';
import type { Claim, ClaimPattern } from './types';

export function factShape(claim: Claim | ClaimPattern): string {
  switch (claim.kind) {
    case 'polygon-partition':
      return factKey(claim);
    case 'solid-surface-area':
      return factKey({ ...claim, terms: [] });
    case 'angle':
      return factKey({ ...claim, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
    case 'length-sq':
    case 'length-ratio-sq':
    case 'distance-sq':
    case 'distance-to-line-sq':
    case 'distance-between-lines-sq':
    case 'triangle-area-sq':
    case 'polygon-area-sq':
    case 'section-area-sq':
    case 'tetra-volume-sq':
    case 'solid-volume-sq':
    case 'polyhedron-volume-sq':
    case 'volume-ratio':
      return factKey({ ...claim, value: RAD_ZERO });
    default:
      return factKey(claim);
  }
}
