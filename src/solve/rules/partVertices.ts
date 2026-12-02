/** Ordered body-role correspondence shared by theorem checks, discovery and display. */
import { RAD_ONE, radSign, radSub, type Rad } from '../../math/rad';
import type { Claim, PartRole, ProofSnapshot, Square, Tetra, Triple } from '../claim/types';
/** Role correspondence is shared with preparation and presentation, preserving the bound order. */
export function volumePartVertices(tetra: Tetra, cut: Triple): Readonly<Record<PartRole, readonly string[]>> {
  return { whole: tetra, small: [tetra[0], ...cut], remainder: [...tetra.slice(1), ...cut] };
}
export const pyramidPartVertices = (apex: string, base: Square, cut: Square): Readonly<Record<PartRole, readonly string[]>> => ({
  whole: [apex, ...base],
  small: [apex, ...cut],
  remainder: [...base, ...cut],
});
/** Source-native parent roles locate supported partition carriers; theorem checks decide all cuts and quantities. */
export function partParentVertices(figure: ProofSnapshot['figure']): readonly string[] | null {
  if (figure?.kind === 'box') return [figure.bottom[0], figure.bottom[1], figure.bottom[3], figure.top[0]];
  if (figure?.kind === 'regular-pyramid' && figure.base.length === 4) return [figure.apex, ...figure.base];
  if (figure?.kind === 'regular-tetrahedron' || figure?.kind === 'six-edge-tetrahedron') return figure.vertices;
  if (figure?.kind === 'general-pyramid' && figure.base.kind === 'triangle') return [figure.apex, ...figure.base.cycle];
  return null;
}

/** Strict edge divisions, oriented from the common apex regardless of the source definition's order. */
export function cutEdgeShares(apex: string, base: readonly string[], cut: readonly string[], facts: readonly Claim[]) {
  if (!base.length || cut.length !== base.length) return null;
  const divisions: Extract<Claim, { kind: 'division' }>[] = [];
  const shares: Rad[] = [];
  for (const [i, point] of cut.entries()) {
    const division = facts.find(
      (c): c is Extract<Claim, { kind: 'division' }> =>
        c.kind === 'division' && c.point === point && ((c.a === apex && c.b === base[i]) || (c.b === apex && c.a === base[i])),
    );
    if (!division) return null;
    const share = division.a === apex ? division.t : radSub(RAD_ONE, division.t);
    if (radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0) return null;
    divisions.push(division);
    shares.push(share);
  }
  return { divisions, shares };
}
