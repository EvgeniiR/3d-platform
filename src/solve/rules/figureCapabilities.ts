/** Semantic recipe hints; mathematical consumers still require replayed property evidence. */
import { radEq } from '../../math/rad';
import type { Claim, FigureSource, GeneralFigureSource, ParallelogramBaseSource, PointId, ProofSnapshot } from '../claim/types';

export function hasGeneralBase(figure: FigureSource | null | undefined): figure is GeneralFigureSource | ParallelogramBaseSource {
  return figure?.kind === 'general-prism' || figure?.kind === 'general-pyramid' || figure?.kind === 'parallelogram-base';
}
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

export function hasNativeTetrahedronHeight(figure: FigureSource | undefined): boolean {
  return figure?.kind === 'regular-tetrahedron';
}

/** The base containing the point and its corresponding opposite ring, in the same vertex order. */
export function hexagonalPrismBases(figure: FigureSource | undefined, point: PointId) {
  if (figure?.kind !== 'regular-prism' || figure.bottom.length !== 6) return;
  if (figure.bottom.includes(point)) return [figure.bottom, figure.top] as const;
  if (figure.top.includes(point)) return [figure.top, figure.bottom] as const;
}
