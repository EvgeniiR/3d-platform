/** Ordered, proved divisions retain the signed ratio of a common homothety. */
import { RAD_ONE, radEq, radIsZero, radSub, type Rad } from '../../math/rad';
import type { Claim, ProofSnapshot } from '../claim/types';
import { direction, findClaim } from './pilotIncidence';

type Division = Extract<Claim, { kind: 'division' }>;

export function homothetyRatios(
  snapshot: ProofSnapshot,
  apex: string,
  first: readonly string[],
  second: readonly string[],
  facts: readonly Claim[],
): { readonly divisions: readonly Division[]; readonly scale: Rad } | null {
  if (!first.length || first.length !== second.length) return null;
  const divisions: Division[] = [];
  for (let i = 0; i < first.length; i++) {
    if (!direction(snapshot, [apex, second[i]])) return null;
    const division = findClaim(
      facts,
      'division',
      (claim) => claim.point === first[i] && ((claim.a === apex && claim.b === second[i]) || (claim.a === second[i] && claim.b === apex)),
    );
    if (!division) return null;
    divisions.push(division);
  }
  const shares = divisions.map((claim) => (claim.a === apex ? claim.t : radSub(RAD_ONE, claim.t))),
    scale = shares[0];
  return radIsZero(scale) || radEq(scale, RAD_ONE) || shares.some((share) => !radEq(share, scale)) ? null : { divisions, scale };
}
