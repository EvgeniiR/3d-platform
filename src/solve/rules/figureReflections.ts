import type { Cycle, FigureSource, PointId, Triple } from '../claim/types';

export interface PyramidDiameterMirror {
  readonly plane: Triple;
  readonly base: Cycle;
  readonly images: ReadonlyMap<PointId, PointId>;
  readonly lateralImages: ReadonlyMap<PointId, { readonly vertex: PointId; readonly carrier: Triple }>;
}

const mirrors = new WeakMap<FigureSource, readonly PyramidDiameterMirror[]>();

/** Each base diameter and the apex determine a mirror of a regular pyramid. The roles are derived from the native cycle. */
export function pyramidDiameterMirrors(figure: FigureSource | null | undefined): readonly PyramidDiameterMirror[] {
  if (figure?.kind !== 'regular-pyramid' || figure.base.length % 2) return [];
  const existing = mirrors.get(figure);
  if (existing) return existing;
  const { apex, base } = figure;
  const count = base.length;
  const roles = Array.from({ length: count / 2 }, (_, axis): PyramidDiameterMirror => {
    const images = new Map<PointId, PointId>([[apex, apex]]);
    const lateralImages = new Map<PointId, { vertex: PointId; carrier: Triple }>();
    base.forEach((vertex, at) => {
      const image = (2 * axis + count - at) % count;
      images.set(vertex, base[image]);
      if (image !== at) {
        const [first, second] = at < image ? [vertex, base[image]] : [base[image], vertex];
        lateralImages.set(vertex, { vertex: base[image], carrier: [apex, first, second] });
      }
    });
    return { plane: [apex, base[axis], base[axis + count / 2]], base, images, lateralImages };
  });
  mirrors.set(figure, roles);
  return roles;
}
