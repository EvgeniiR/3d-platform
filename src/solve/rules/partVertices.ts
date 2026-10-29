/** Ordered body-role correspondence shared by theorem checks, discovery and display. */
import type { PartRole, ProofSnapshot, Square, Tetra, Triple } from '../claim/types';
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
