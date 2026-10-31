/**
 * Exact-model screening of relational demands. The snapshot is a model of the admitted givens, so a relation
 * that is false in it is unprovable: dropping the demand loses no proof and grants no authority. The screen
 * only decides which demands are worth opening; evidence still comes from checked theorem applications that
 * independent replay re-checks (D-091, D-100). It holds for every source whose snapshot satisfies all admitted
 * givens, rigid or not. A demand that mentions an object the snapshot does not define yet is never screened.
 */
import { holds, resolvePlane, resolvePoint, claimPoints } from '../claim/truth';
import { factKey } from '../claim/identity';
import type { Claim, ClaimPattern, ProofSnapshot } from '../claim/types';

/** Value-free relations whose pattern is the whole claim, so `holds` decides exactly what a proof would conclude. */
const SCREENED = new Set<ClaimPattern['kind']>([
  'in-plane',
  'not-in-plane',
  'on-line',
  'line-in-plane',
  'line-perp-plane',
  'line-plane-parallel',
  'planes-parallel',
  'planes-perpendicular',
  'parallel-directions',
  'orthogonal-directions',
  'not-parallel-directions',
  'not-orthogonal-directions',
  'equal-length',
  'unequal-length',
  'length-less',
  'equal-directed-segments',
  'directed-scale',
  'direction-in-plane',
  'parallel-plane-directions',
  'noncollinear',
  'foot-plane',
  'foot-line',
  'division',
  'equal-plane-distances',
  'square',
  'centre',
  'regular-polygon',
  'polygon-centre',
  'triangle-centroid',
  'parallelogram-centre',
]);

function planesOf(pattern: ClaimPattern): readonly string[] {
  switch (pattern.kind) {
    case 'in-plane':
    case 'not-in-plane':
    case 'line-in-plane':
    case 'line-perp-plane':
    case 'line-plane-parallel':
    case 'direction-in-plane':
    case 'foot-plane':
    case 'equal-plane-distances':
      return [pattern.plane];
    case 'planes-parallel':
    case 'planes-perpendicular':
    case 'parallel-plane-directions':
      return [pattern.first, pattern.second];
    default:
      return [];
  }
}

/** Per snapshot and demand shape: the verdict is reused by every consumer of the same immutable snapshot. */
const verdicts = new WeakMap<ProofSnapshot, Map<string, boolean>>();

/** True when the demand is defined in the snapshot's model and false there. */
function evaluate(snapshot: ProofSnapshot, pattern: ClaimPattern): boolean {
  try {
    if (!claimPoints(snapshot, pattern).every((point) => resolvePoint(snapshot, point))) return false;
    if (!planesOf(pattern).every((plane) => resolvePlane(snapshot, plane))) return false;
  } catch {
    return false;
  }
  return !holds(snapshot, pattern as Claim);
}

export interface ModelScreen {
  /** Whether the demand is ground in the snapshot and false in its exact model. */
  refutes(pattern: ClaimPattern): boolean;
}

/**
 * `charge` is called once per fresh evaluation (cached verdicts are free) and returns false when the caller's
 * allowance is spent; an unaffordable evaluation screens nothing.
 */
export function modelScreen(snapshot: ProofSnapshot, charge: () => boolean = () => true): ModelScreen {
  return {
    refutes(pattern) {
      if (!SCREENED.has(pattern.kind)) return false;
      let table = verdicts.get(snapshot);
      if (!table) verdicts.set(snapshot, (table = new Map()));
      const key = factKey(pattern as Claim);
      const known = table.get(key);
      if (known !== undefined) return known;
      if (!charge()) return false;
      const verdict = evaluate(snapshot, pattern);
      table.set(key, verdict);
      return verdict;
    },
  };
}
