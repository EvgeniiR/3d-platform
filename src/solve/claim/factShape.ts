/** Shared semantic discovery keys; metric values are supplied only by checked evidence. */
import { RAD_ZERO, RAD_ONE, radNeg, radDiv, radIsZero } from '../../math/rad';
import { canonicalLine, compare, factKey, stableKey } from './identity';
import type { Claim, ClaimPattern } from './types';

export function factShape(claim: Claim | ClaimPattern): string {
  switch (claim.kind) {
    case 'directed-scale': {
      // Discovery identifies the exact vector relation independently of the endpoint spelling.
      // Actual claims keep their authored directions; theorem selectors and replay check them.
      const first = canonicalLine(claim.first),
        second = canonicalLine(claim.second);
      const reversed = (first[0] !== claim.first[0]) !== (second[0] !== claim.second[0]);
      const scale = reversed ? radNeg(claim.scale) : claim.scale;
      if (compare(stableKey(first), stableKey(second)) > 0 && !radIsZero(scale)) {
        const inverse = radDiv(RAD_ONE, scale);
        if (inverse) return factKey({ ...claim, first: second, second: first, scale: inverse });
      }
      return factKey({ ...claim, first, second, scale });
    }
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
