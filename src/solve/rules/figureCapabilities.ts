/** Semantic recipe hints; mathematical consumers still require replayed property evidence. */
import { radEq } from '../../math/rad';
import type { Claim, FigureSource, ProofSnapshot } from '../claim/types';
export function figureCapabilities(figure: FigureSource): FigureSource;
export function figureCapabilities(figure: FigureSource | undefined | null): FigureSource | null;
export function figureCapabilities(figure: FigureSource | undefined | null): FigureSource | null {
  if (!figure) return null;
  if (figure.kind !== 'six-edge-tetrahedron') return figure;
  return figure.edges.every((edge) => radEq(edge, figure.edges[0]))
    ? { kind: 'regular-tetrahedron', vertices: figure.vertices, edge: figure.edges[0], mode: 'edge' }
    : figure;
}
export function tetrahedronRegularityPremises(snapshot: Pick<ProofSnapshot, 'figure'>): readonly Claim[] {
  return snapshot.figure?.kind === 'six-edge-tetrahedron' ? [{ kind: 'regular-tetrahedron', vertices: snapshot.figure.vertices }] : [];
}
