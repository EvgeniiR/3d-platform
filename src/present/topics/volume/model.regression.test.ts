import { describe, expect, it } from 'vitest';
import { add, centroid, cross, dist, dot, length, scale, sub, type Vec } from '../../../geometry/vec';
import {
  BASE_HALF,
  CELLS,
  FRUSTUM_FACES,
  HALF_VOLUME,
  HEIGHT,
  PRISM,
  PRISM_HEIGHT,
  SHEAR_LIMIT,
  SQUARE,
  prismCell,
  pyramid,
  shares,
  sideFoot,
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
function frustumVolume(vertices: readonly Vec[]) {
  const inside = centroid(vertices);
  let volume = 0;
  for (const face of FRUSTUM_FACES) {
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
      for (const k of [...Array.from({ length: 81 }, (_, i) => i / 80), HALF_VOLUME]) {
        const { apex, foot, section } = pyramid(k, shift);
        const whole = tetraVolume(apex, SQUARE[0], SQUARE[1], SQUARE[2]) + tetraVolume(apex, SQUARE[2], SQUARE[3], SQUARE[0]);
        const upper = tetraVolume(apex, section[0], section[1], section[2]) + tetraVolume(apex, section[2], section[3], section[0]);
        const lower = frustumVolume([...SQUARE, ...section]);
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
