/** The share of a point on a segment, read off the exact positions to name a premise that a proof still has to establish. */
import { RAD_ONE, radCmp, radDiv, radSign } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, ProofSnapshot } from '../claim/types';

/** The division of `point` strictly inside the segment `a`-`b`, or null when it lies elsewhere. */
export function positionedDivision(
  snapshot: ProofSnapshot,
  point: string,
  a: string,
  b: string,
): Extract<Claim, { kind: 'division' }> | null {
  if (!holds(snapshot, { kind: 'on-line', point, line: [a, b] })) return null;
  const start = resolvePoint(snapshot, a),
    end = resolvePoint(snapshot, b),
    position = resolvePoint(snapshot, point);
  if (!start || !end || !position) return null;
  const axis = vSub(end, start),
    t = radDiv(vDot(vSub(position, start), axis), vDot(axis, axis));
  return t && radSign(t) > 0 && radCmp(t, RAD_ONE) < 0 ? { kind: 'division', point, a, b, t } : null;
}
