/** A claim with every exact value removed: the statement of what is asked, never what was found. */
import { RAD_ZERO } from '../../math/rad';
import { canonicalLine, compare, factKey, stableKey } from './identity';
import type { Claim } from './types';

/**
 * The claim an open goal states. Values, ratios and classifications that an answer would reveal take a fixed
 * placeholder, so two claims differing only in their value share one `valueFreeKey`. Relations that carry no value
 * (parallelism, perpendicularity, incidence, shape properties) are returned unchanged.
 */
export function valueFreeClaim(claim: Claim): Claim {
  switch (claim.kind) {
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
      return { ...claim, value: RAD_ZERO };
    case 'angle':
      return { ...claim, value: { cosSquared: RAD_ZERO, cosSign: 0 } };
    case 'solid-surface-area':
      return { ...claim, terms: [] };
    case 'section-kind':
      return { ...claim, value: 'polygon' };
    case 'polyhedron-kind':
      return { ...claim, value: 'regular-tetrahedron' };
    case 'line-position':
      return { kind: claim.kind, first: claim.first, second: claim.second, value: 'skew' };
    case 'division': {
      const [a, b] = compare(claim.a, claim.b) <= 0 ? [claim.a, claim.b] : [claim.b, claim.a];
      return { ...claim, a, b, t: RAD_ZERO };
    }
    case 'directed-scale': {
      const first = canonicalLine(claim.first),
        second = canonicalLine(claim.second);
      const ordered = compare(stableKey(first), stableKey(second)) <= 0;
      return { kind: claim.kind, first: ordered ? first : second, second: ordered ? second : first, scale: RAD_ZERO };
    }
    case 'parallel-triangles':
      return { ...claim, scale: RAD_ZERO };
    default:
      return claim;
  }
}
/** The identity of an open goal: the key of its value-free claim. */
export function valueFreeKey(claim: Claim): string {
  return factKey(valueFreeClaim(claim));
}
