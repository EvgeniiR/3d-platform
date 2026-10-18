import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radEq } from '../math/rad';
import { v3int, vAdd, vLenSq, vScale, vSub } from '../math/vec3';
import { squareBipyramidEdges, squareBipyramidFaces, squarePolarFrame, supportingSquareFans } from './squareBipyramid';

describe('exact square-bipyramid criterion', () => {
  it('certifies opposite polar fans, complete incidence and regularity across scales and translations', () => {
    for (const scale of ['1/3', '1', '2', '7', 'sqrt(2)'])
      for (const offset of [v3int(0, 0, 0), v3int(5, -7, 11)]) {
        const move = (x: number, y: number, z: number) => vAdd(offset, vScale(v3int(x, y, z), parseExact(scale)));
        const eq = [move(1, 0, 0), move(0, 1, 0), move(-1, 0, 0), move(0, -1, 0)],
          poles = [move(0, 0, 1), move(0, 0, -1)];
        expect(squarePolarFrame(eq, poles, offset)).toBe(true);
        expect(supportingSquareFans(eq, poles)).toBe(true);
        const edges = squareBipyramidEdges(eq, poles),
          faces = squareBipyramidFaces(eq, poles);
        expect(edges).toHaveLength(12);
        expect(faces).toHaveLength(8);
        for (const vertex of [...eq, ...poles]) expect(edges.filter((edge) => edge.includes(vertex))).toHaveLength(4);
        for (const [a, b] of edges) {
          expect(faces.filter((face) => face.includes(a) && face.includes(b))).toHaveLength(2);
          expect(radEq(vLenSq(vSub(a, b)), vLenSq(vSub(...edges[0])))).toBe(true);
        }
      }
  });
  it('rejects same-side apices, missing interior intersections, crossed equators and coincident vertices', () => {
    const eq = [v3int(1, 0, 0), v3int(0, 1, 0), v3int(-1, 0, 0), v3int(0, -1, 0)],
      O = v3int(0, 0, 0);
    for (const poles of [
      [v3int(0, 0, 1), v3int(0, 0, 2)],
      [v3int(3, 0, 1), v3int(3, 0, -1)],
      [v3int(0, 0, 0), v3int(0, 0, -1)],
    ])
      expect(squarePolarFrame(eq, poles, O)).toBe(false);
    expect(squarePolarFrame([eq[0], eq[2], eq[1], eq[3]], [v3int(0, 0, 1), v3int(0, 0, -1)], O)).toBe(false);
    expect(supportingSquareFans(eq, [eq[0], v3int(0, 0, -1)])).toBe(false);
    // A stretched octahedron has the same topology but unequal equator and polar edges.
    const poles = [v3int(0, 0, 2), v3int(0, 0, -2)];
    expect(squarePolarFrame(eq, poles, O)).toBe(true);
    expect(supportingSquareFans(eq, poles)).toBe(true);
    expect(radEq(vLenSq(vSub(eq[0], eq[1])), vLenSq(vSub(eq[0], poles[0])))).toBe(false);
  });
});
