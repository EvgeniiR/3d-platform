/**
 * The plane through three equal-share points of the rays of one vertex is parallel to the plane through the ray ends:
 * each chord of the points is parallel to the matching chord of the ends (the converse of Thales), and two such pairs of
 * intersecting chords give the parallel-planes criterion. Every step is a theorem request; positions only select witnesses.
 */
import type { HomotheticCarrier } from '../planning/planeCarrier';
import { type TraceBoundaryBuilder, nc } from './traceBoundaryBuilder';
import type { LineRef, Triple } from '../claim/types';

/**
 * Proves that the carrier plane and the plane through its ray ends have the same directions. The builder's question plane must be the
 * carrier plane. Returns the reference plane, or null when the chords cannot be requested.
 */
export function proveHomotheticDirections(g: TraceBoundaryBuilder, carrier: HomotheticCarrier): string | null {
  if (g.question.plane !== carrier.plane) return null;
  const [r0, r1, r2] = carrier.rays;
  try {
    const reference = g.carry(carrier.reference);
    for (const [first, second] of [
      [r0, r1],
      [r0, r2],
    ] as const) {
      const triangle: Triple = [carrier.apex, first.image, second.image];
      g.noncollinearTriangle(triangle);
      g.s.add(
        {
          kind: 'section.thales-converse',
          apex: carrier.apex,
          first: [first.image, second.image],
          second: [first.through, second.through],
        },
        [nc(triangle), g.share(first.through, carrier.apex, first.image), g.share(second.through, carrier.apex, second.image)],
      );
    }
    const chords = (a: typeof r0, b: typeof r0, key: 'through' | 'image'): LineRef => [a[key], b[key]];
    g.parallelPlanes(
      carrier.plane,
      reference,
      [chords(r0, r1, 'through'), chords(r0, r2, 'through')],
      [chords(r0, r1, 'image'), chords(r0, r2, 'image')],
    );
    return reference;
  } catch {
    return null;
  }
}
