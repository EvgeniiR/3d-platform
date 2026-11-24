import { describe, expect, it } from 'vitest';
import { add, centroid, cross, dist, dot, length, scale, sub, type Vec } from '../../../geometry/vec';
import {
  BASE_HALF,
  CELLS,
  FRUSTUM_FACES,
  HALF_VOLUME,
  HEIGHT,
  LAYER_COUNTS,
  PRISM,
  PRISM_FACES,
  PRISM_HEIGHT,
  QUARTER_VOLUME,
  SHEAR_LIMIT,
  SQUARE,
  firstPairPyramid,
  prismCell,
  pyramid,
  pyramidBand,
  shares,
  sideFoot,
  squarePyramid,
} from './model';

function tetraVolume(a: Vec, b: Vec, c: Vec, d: Vec) {
  return Math.abs(dot(sub(a, d), cross(sub(b, d), sub(c, d)))) / 6;
}

function polygonArea(poly: readonly Vec[]) {
  let twiceArea = 0;
  for (let i = 1; i + 1 < poly.length; i++) twiceArea += length(cross(sub(poly[i], poly[0]), sub(poly[i + 1], poly[0])));
  return twiceArea / 2;
}

/** Tile the actual lower cell with tetrahedra from its interior to its boundary. */
function cellVolume(vertices: readonly Vec[], faces: readonly (readonly number[])[] = FRUSTUM_FACES) {
  const inside = centroid(vertices);
  let volume = 0;
  for (const face of faces) {
    for (let i = 1; i + 1 < face.length; i++) {
      volume += tetraVolume(inside, vertices[face[0]], vertices[face[i]], vertices[face[i + 1]]);
    }
  }
  return volume;
}

describe('the moving parallel section', () => {
  it('measures height from the apex and matches both actual solids throughout the two-dimensional control range', () => {
    const baseArea = polygonArea(SQUARE);
    let largestError = 0;
    for (let shiftStep = -25; shiftStep <= 25; shiftStep++) {
      const shift = (SHEAR_LIMIT * shiftStep) / 25;
      for (const k of [...Array.from({ length: 81 }, (_, i) => i / 80), HALF_VOLUME, QUARTER_VOLUME]) {
        const { apex, foot, section } = pyramid(k, shift);
        const whole = tetraVolume(apex, SQUARE[0], SQUARE[1], SQUARE[2]) + tetraVolume(apex, SQUARE[2], SQUARE[3], SQUARE[0]);
        const upper = tetraVolume(apex, section[0], section[1], section[2]) + tetraVolume(apex, section[2], section[3], section[0]);
        const lower = cellVolume([...SQUARE, ...section]);
        const reported = shares(k);
        largestError = Math.max(
          largestError,
          Math.abs(dist(apex, foot) - HEIGHT),
          Math.abs(foot[0] - shift),
          Math.abs(foot[2]),
          Math.abs(upper / whole - reported.upper),
          Math.abs(lower / whole - reported.lower),
          Math.abs(upper + lower - whole),
          Math.abs(polygonArea(section) / baseArea - reported.area),
          Math.abs((apex[2] - section[0][2]) / HEIGHT - reported.height),
        );
        section.forEach((point, i) => {
          const ray = sub(point, apex);
          largestError = Math.max(largestError, length(cross(ray, sub(SQUARE[i], apex))), Math.abs(point[2] - section[0][2]));
        });
      }
    }
    expect(largestError).toBeLessThan(1e-10);
    expect(SHEAR_LIMIT).toBeGreaterThan(BASE_HALF);
  });
});

describe('the prism bounds for a pyramid', () => {
  it('contains each band between its two prism sections even when the altitude falls outside the base', () => {
    for (let i = -24; i <= 24; i++) {
      const shift = (SHEAR_LIMIT * i) / 24;
      for (const n of LAYER_COUNTS) {
        for (let j = 0; j < n; j++) {
          const lower = pyramidBand(squarePyramid(shift), j, n, false);
          const upper = pyramidBand(squarePyramid(shift), j, n, true);
          for (let step = 0; step <= 12; step++) {
            const t = step / 12;
            const { section } = pyramid((j + t) / n, shift);
            for (let vertex = 0; vertex < 4; vertex++) {
              const cornerAt = ([bottom, top]: readonly Vec[]) => add(scale(top, 1 - t), scale(bottom, t));
              const inner = cornerAt([lower[vertex], lower[vertex + 4]]);
              const outer = cornerAt([upper[vertex], upper[vertex + 4]]);
              const ray = section[vertex];
              for (let axis = 0; axis < 2; axis++) {
                const sign = Math.sign(SQUARE[vertex][axis]);
                if ((ray[axis] - inner[axis]) * sign < -1e-12 || (outer[axis] - ray[axis]) * sign < -1e-12) {
                  throw new Error(`Band ${j}/${n} failed at shift ${shift}, level ${t}, corner ${vertex}`);
                }
              }
              if (Math.abs(ray[2] - inner[2]) > 1e-12 || Math.abs(ray[2] - outer[2]) > 1e-12) {
                throw new Error('The compared points must lie in one horizontal plane');
              }
            }
          }
        }
      }
    }
  });

  it('gives the same bounds under shear, gaps Sh/n, and cubic ratios under similarity', () => {
    const moments = (n: number, shift: number, factor: number) =>
      [false, true].map((outside) =>
        Array.from({ length: n }, (_, i) => cellVolume(pyramidBand(squarePyramid(shift, factor), i, n, outside))).reduce(
          (sum, volume) => sum + volume,
          0,
        ),
      );
    const wholeBase = polygonArea(SQUARE);
    for (const n of LAYER_COUNTS) {
      const [lower, upper] = moments(n, 0, 1);
      expect(upper - lower).toBeCloseTo((wholeBase * HEIGHT) / n, 12);
      for (let i = -12; i <= 12; i++) {
        const shear = (SHEAR_LIMIT * i) / 12;
        const { apex } = pyramid(1, shear);
        const pyramidVolume = tetraVolume(apex, SQUARE[0], SQUARE[1], SQUARE[2]) + tetraVolume(apex, SQUARE[2], SQUARE[3], SQUARE[0]);
        expect(lower).toBeLessThan(pyramidVolume);
        expect(upper).toBeGreaterThan(pyramidVolume);
        for (const k of [0.17, 0.5, QUARTER_VOLUME, 0.75, HALF_VOLUME, 1]) {
          const [smallLower, smallUpper] = moments(n, shear, k);
          expect(smallLower / lower).toBeCloseTo(k ** 3, 12);
          expect(smallUpper / upper).toBeCloseTo(k ** 3, 12);
        }
      }
    }
  });
});

describe('prism bounds for tetrahedra I and II', () => {
  const bodies = [firstPairPyramid(0), firstPairPyramid(1)];
  const original = [
    [PRISM[1], PRISM[2], PRISM[5], PRISM[0]],
    [PRISM[1], PRISM[5], PRISM[4], PRISM[0]],
  ];

  it('reorients both solids without changing their edges, shared altitude or common supporting plane', () => {
    const signedVolume = ([p, q, r, tip]: readonly Vec[]) => dot(sub(tip, p), cross(sub(q, p), sub(r, p))) / 6;
    for (const [i, { base, apex }] of bodies.entries()) {
      const after = [...base, apex];
      original[i].forEach((p, j) =>
        original[i].forEach((q, k) => {
          expect(dist(p, q)).toBeCloseTo(dist(after[j], after[k]), 12);
        }),
      );
      expect(signedVolume(after)).toBeCloseTo(signedVolume(original[i]), 12);
      expect(base.every((p) => p[2] === 0)).toBe(true);
    }
    expect(bodies[0].apex).toEqual(bodies[1].apex);
    expect(bodies[0].base[0]).toEqual(bodies[1].base[0]);
    expect(bodies[0].base[2]).toEqual(bodies[1].base[1]);
    expect(polygonArea(bodies[0].base)).toBeCloseTo(polygonArea(bodies[1].base), 12);
    const [b, c, , a] = original[0];
    expect(bodies[0].apex[2]).toBeCloseTo(dist(a, sideFoot(a, b, c)), 12);
  });

  it('bounds each solid with matching estimates and the gap S₁h₁/n at every offered resolution', () => {
    const inTriangle = (p: Vec, triangle: readonly Vec[]) => {
      const total = polygonArea(triangle);
      if (total < 1e-14) return dist(p, triangle[0]) < 1e-11;
      const pieces = triangle.reduce((sum, q, i) => sum + polygonArea([q, triangle[(i + 1) % 3], p]), 0);
      return Math.abs(pieces - total) < 1e-11;
    };
    for (const n of LAYER_COUNTS) {
      const estimates = bodies.map((body) => {
        const { base, apex } = body;
        const area = polygonArea(base);
        const actual = tetraVolume(base[0], base[1], base[2], apex);
        let inside = 0;
        let outside = 0;
        for (let i = 0; i < n; i++) {
          const inner = pyramidBand(body, i, n, false);
          const outer = pyramidBand(body, i, n, true);
          inside += cellVolume(inner, PRISM_FACES);
          outside += cellVolume(outer, PRISM_FACES);
          for (let j = 0; j <= 12; j++) {
            const u = j / 12;
            const sectionAt = (vertices: readonly Vec[]) =>
              vertices.slice(0, 3).map((p, corner) => add(scale(vertices[corner + 3], 1 - u), scale(p, u)));
            const t = (i + u) / n;
            const cut = base.map((p) => add(scale(apex, 1 - t), scale(p, t)));
            expect(sectionAt(inner).every((point) => inTriangle(point, cut))).toBe(true);
            expect(cut.every((point) => inTriangle(point, sectionAt(outer)))).toBe(true);
          }
        }
        expect(inside).toBeLessThan(actual);
        expect(outside).toBeGreaterThan(actual);
        expect(outside - inside).toBeCloseTo((area * apex[2]) / n, 12);
        return [inside, outside];
      });
      expect(estimates[0][0]).toBeCloseTo(estimates[1][0], 12);
      expect(estimates[0][1]).toBeCloseTo(estimates[1][1], 12);
    }
  });
});

describe('the three physical pieces of the triangular prism', () => {
  const cells = CELLS.map((_, i) => prismCell(i, 0));
  const prismVolume = polygonArea(PRISM.slice(0, 3)) * PRISM_HEIGHT;
  const total = (v: readonly Vec[]) => tetraVolume(v[0], v[1], v[2], v[3]);

  it('covers every sampled interior point exactly once away from the dividing planes', () => {
    cells.forEach((cell) => expect(total(cell)).toBeCloseTo(prismVolume / 3, 12));
    // Nonmatching offsets avoid the diagonals of both cutting planes.
    let covered = 0;
    for (let u = 0.023; u < 1; u += 0.049)
      for (let v = 0.017; u + v < 1; v += 0.053) {
        const foot = add(PRISM[0], add(scale(sub(PRISM[1], PRISM[0]), u), scale(sub(PRISM[2], PRISM[0]), v)));
        for (let z = 0.0313; z < 1; z += 0.061) {
          const point = add(foot, [0, 0, PRISM_HEIGHT * z]);
          const count = cells.filter((cell) => {
            const tiles = cell.reduce((sum, _, index) => {
              const tet = [...cell];
              tet[index] = point;
              return sum + total(tet);
            }, 0);
            return Math.abs(tiles - total(cell)) < 1e-9;
          }).length;
          if (count !== 1) throw new Error(`Point (${u}, ${v}, ${z}) belongs to ${count} cells`);
          covered++;
        }
      }
    expect(covered).toBeGreaterThan(2000);
  });

  it('separates adjacent cells at both cuts without changing any edge or volume', () => {
    let error = 0;
    for (let i = 0; i <= 80; i++) {
      const spread = i / 80;
      const pieces = cells.map((cell, index) => {
        const moved = prismCell(index, spread);
        error = Math.max(error, Math.abs(total(moved) - total(cell)));
        cell.forEach((p, j) =>
          cell.forEach((q, k) => {
            error = Math.max(error, Math.abs(dist(p, q) - dist(moved[j], moved[k])));
          }),
        );
        return moved;
      });
      [1, 4].forEach((b, j) => {
        const normal = cross(sub(PRISM[b], PRISM[0]), sub(PRISM[5], PRISM[0]));
        const gap = Math.min(...pieces[j + 1].map((p) => dot(p, normal))) - Math.max(...pieces[j].map((p) => dot(p, normal)));
        if (i) expect(gap).toBeGreaterThan(0);
        else expect(gap).toBeCloseTo(0, 12);
      });
    }
    expect(error).toBeLessThan(1e-11);
  });

  it('compares equal bases in a single supporting plane using the same perpendicular in each pair', () => {
    for (const [apexIndex, wall, first] of [
      [0, [1, 2, 5, 4], 0],
      [5, [0, 1, 4, 3], 1],
    ] as const) {
      const [a, b, c, d] = wall.map((i) => PRISM[i]);
      const apex = PRISM[apexIndex];
      const foot = sideFoot(apex, a, b);
      const normal = cross(sub(b, a), sub(d, a));
      expect(dot(sub(foot, a), normal)).toBeCloseTo(0, 12);
      expect(dot(sub(apex, foot), sub(b, a))).toBeCloseTo(0, 12);
      expect(dot(sub(apex, foot), sub(d, a))).toBeCloseTo(0, 12);
      expect(polygonArea([a, b, c])).toBeCloseTo(polygonArea([a, c, d]), 12);
      expect(new Set(cells[first])).toEqual(new Set([a, b, c, apex]));
      expect(new Set(cells[first + 1])).toEqual(new Set([a, c, d, apex]));
    }
  });
});
