/** Source-independent carriers of the four possible tetrahedron bases. */
import { planeId } from '../claim/identity';
import type { Tetra, Triple } from '../claim/types';
/** Each opposite face names its own carrier; this declares no new geometric object or source fact. */
export function tetrahedronBasePlanes(tetra: Tetra) {
  return Object.fromEntries(
    tetra.map((apex) => {
      const triple = tetra.filter((point) => point !== apex) as unknown as Triple;
      return [planeId(triple), { triple }];
    }),
  );
}
