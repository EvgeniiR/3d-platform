/**
 * The areas of the rectangular faces of a box, stated once from the figure's own facts: a selected prism or pyramid on a face of
 * the box measures its base from the face, and the product of the two sides of a face is a single original application. The
 * rows are checked like any other application and enter a proof only where a goal uses them.
 */
import { canonicalLine } from '../claim/identity';
import type { OrdinaryDiscoveryProducer } from '../claim/ordinaryFamilyTypes';
import { holds } from '../claim/truth';
import type { BackwardObligation, Claim, Square } from '../claim/types';

export const nativeFaceAreaProducer: OrdinaryDiscoveryProducer = {
  id: 'source.native-face-areas-v1',
  *acquire(view) {
    const figure = view.source.figure;
    if (figure?.kind !== 'box') return;
    const faces = [
      figure.bottom,
      figure.top,
      ...figure.bottom.map((a, i) => [a, figure.bottom[(i + 1) % 4], figure.top[(i + 1) % 4], figure.top[i]]),
    ];
    for (const face of faces) {
      if (!view.spend()) return;
      const cycle = face as Square;
      const shape = (['square', 'rectangle'] as const)
        .map((property): Claim => (property === 'square' ? { kind: 'square', cycle } : { kind: 'shape', cycle, property }))
        .find((claim) => holds(view.source, claim));
      if (!shape) continue;
      // A face of the box that is not a square is a rectangle by the definition of the box, without premises.
      if (shape.kind === 'shape')
        yield { kind: 'row', obligation: { binding: { kind: 'definition.native-rectangle', cycle }, premises: [], conditions: [] } };
      const obligation: BackwardObligation = {
        binding: { kind: 'section.area-rectangle', cycle },
        premises: [
          shape,
          { kind: 'length-sq', segment: canonicalLine([cycle[0], cycle[1]]) },
          { kind: 'length-sq', segment: canonicalLine([cycle[1], cycle[2]]) },
        ],
        conditions: [],
      };
      yield { kind: 'row', obligation };
    }
  },
};
