import { describe, expect, it } from 'vitest';
import { v3int, vApprox, type V3 } from '../math/vec3';
import { bisectorFoot, commonPerpendicular, triangleCentre } from './triangleCentres';

/**
 * The centres of a triangle, the foot of a bisector and the common perpendicular, swept over a grid of
 * triangles and lines against a numeric computation that shares no formula with the exact one: the
 * defining properties are checked on the numbers themselves (equal distances, perpendicularity, a
 * ratio of sides), so a wrong coefficient shows on the first triangle it is wrong for.
 */

type N = [number, number, number];
const sub = (a: N, b: N): N => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: N, b: N): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: N, b: N): N => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: N): number => Math.sqrt(dot(a, a));
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * (1 + Math.abs(a) + Math.abs(b));

/** Lattice triangles, with degenerate ones kept: the exact answer to those is a refusal. */
function triangles(): [N, N, N][] {
  const found: [N, N, N][] = [];
  const steps = [-3, 0, 2, 5];
  const corners: N[] = [];
  for (const x of steps) for (const y of steps) for (const z of [-1, 1, 4]) corners.push([x, y, z]);
  for (let i = 0; i < corners.length; i += 2) {
    for (let j = i + 1; j < corners.length; j += 3) {
      for (let k = j + 1; k < corners.length; k += 5) found.push([corners[i], corners[j], corners[k]]);
    }
  }
  return found;
}

const exact = (p: N): V3 => v3int(p[0], p[1], p[2]);
const numeric = (v: V3): N => vApprox(v);

describe('the centres of a triangle against their defining properties', () => {
  const grid = triangles();

  it('sweeps a grid that holds both proper and collinear triangles', () => {
    expect(grid.length).toBeGreaterThan(150);
    expect(grid.some(([a, b, c]) => length(cross(sub(b, a), sub(c, a))) < 1e-12)).toBe(true);
  });

  it('refuses three collinear points in words and never answers with a point', () => {
    for (const [a, b, c] of grid) {
      if (length(cross(sub(b, a), sub(c, a))) > 1e-12) continue;
      for (const centre of ['centroid', 'incentre', 'circumcentre', 'orthocentre'] as const) {
        const outcome = triangleCentre(centre, [exact(a), exact(b), exact(c)]);
        expect(outcome.ok, `${centre} of ${JSON.stringify([a, b, c])}`).toBe(false);
        if (!outcome.ok) expect(outcome.reason).not.toBe('');
      }
    }
  });

  it('places the centroid, circumcentre and orthocentre where their definitions say', () => {
    let checked = 0;
    for (const [a, b, c] of grid) {
      if (length(cross(sub(b, a), sub(c, a))) < 1e-12) continue;
      const corners: [V3, V3, V3] = [exact(a), exact(b), exact(c)];
      const centroid = triangleCentre('centroid', corners);
      const circum = triangleCentre('circumcentre', corners);
      const ortho = triangleCentre('orthocentre', corners);
      expect(centroid.ok && circum.ok && ortho.ok).toBe(true);
      if (!centroid.ok || !circum.ok || !ortho.ok) continue;
      const g = numeric(centroid.at);
      const o = numeric(circum.at);
      const h = numeric(ortho.at);
      for (let axis = 0; axis < 3; axis += 1) expect(near(g[axis], (a[axis] + b[axis] + c[axis]) / 3)).toBe(true);
      // Equidistant from the three vertices and in their plane.
      const radius = length(sub(o, a));
      expect(near(length(sub(o, b)), radius)).toBe(true);
      expect(near(length(sub(o, c)), radius)).toBe(true);
      expect(near(dot(sub(o, a), cross(sub(b, a), sub(c, a))), 0)).toBe(true);
      // Each altitude is perpendicular to the opposite side, and the point is in the plane.
      expect(near(dot(sub(h, a), sub(b, c)), 0)).toBe(true);
      expect(near(dot(sub(h, b), sub(a, c)), 0)).toBe(true);
      expect(near(dot(sub(h, c), sub(a, b)), 0)).toBe(true);
      expect(near(dot(sub(h, a), cross(sub(b, a), sub(c, a))), 0)).toBe(true);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('places the incentre at the point weighted by the opposite sides, or refuses it in words', () => {
    let placed = 0;
    for (const [a, b, c] of grid) {
      if (length(cross(sub(b, a), sub(c, a))) < 1e-12) continue;
      const outcome = triangleCentre('incentre', [exact(a), exact(b), exact(c)]);
      if (!outcome.ok) {
        expect(outcome.reason).not.toBe('');
        continue;
      }
      const la = length(sub(b, c));
      const lb = length(sub(a, c));
      const lc = length(sub(a, b));
      const i = numeric(outcome.at);
      for (let axis = 0; axis < 3; axis += 1) {
        expect(near(i[axis], (la * a[axis] + lb * b[axis] + lc * c[axis]) / (la + lb + lc)), `axis ${axis}`).toBe(true);
      }
      placed += 1;
    }
    // Most lattice triangles have sides the numbers hold; a refusal is the exception, not the rule.
    expect(placed).toBeGreaterThan(60);
  });
});

describe('the foot of a bisector', () => {
  it('divides the opposite side as the adjacent sides do, over a grid of angles', () => {
    let placed = 0;
    for (const [vertex, a, b] of triangles()) {
      const collinear = length(cross(sub(a, vertex), sub(b, vertex))) < 1e-12;
      const outcome = bisectorFoot(exact(vertex), exact(a), exact(b));
      if (collinear) {
        expect(outcome.ok).toBe(false);
        continue;
      }
      if (!outcome.ok) {
        expect(outcome.reason).not.toBe('');
        continue;
      }
      const foot = numeric(outcome.at);
      // On the side ab, between its ends, and its distances to the ends are as the sides at the vertex.
      expect(length(cross(sub(foot, a), sub(b, a))) < 1e-8).toBe(true);
      expect(near(length(sub(foot, a)) + length(sub(foot, b)), length(sub(a, b)))).toBe(true);
      expect(near(length(sub(foot, a)) * length(sub(b, vertex)), length(sub(foot, b)) * length(sub(a, vertex)))).toBe(true);
      placed += 1;
    }
    expect(placed).toBeGreaterThan(100);
  });
});

describe('the common perpendicular of two lines', () => {
  const lines: [N, N][] = [];
  for (const x of [-2, 0, 3])
    for (const y of [-1, 2])
      for (const z of [0, 2])
        lines.push([
          [x, y, z],
          [x + 1 + (y > 0 ? 1 : 0), y - 2, z + 3 - x],
        ]);
  lines.push(
    [
      [0, 0, 0],
      [1, 0, 0],
    ],
    [
      [0, 1, 0],
      [1, 1, 0],
    ],
    [
      [0, 0, 1],
      [0, 1, 1],
    ],
    [
      [0, 0, 0],
      [0, 0, 0],
    ],
  );

  it('stands perpendicular to both lines at points of them, and names parallel, meeting or empty lines in words', () => {
    let skew = 0;
    for (const [p, pEnd] of lines) {
      for (const [q, qEnd] of lines) {
        const u = sub(pEnd, p);
        const v = sub(qEnd, q);
        const outcome = commonPerpendicular(exact(p), exact(u), exact(q), exact(v));
        const parallel = length(cross(u, v)) < 1e-12;
        const meeting = !parallel && Math.abs(dot(cross(u, v), sub(p, q))) < 1e-9;
        if (length(u) === 0 || length(v) === 0 || parallel || meeting) {
          expect(outcome.ok, `${JSON.stringify([p, u, q, v])}`).toBe(false);
          continue;
        }
        expect(outcome.ok).toBe(true);
        if (!outcome.ok) continue;
        const first = numeric(outcome.first);
        const second = numeric(outcome.second);
        const gap = sub(first, second);
        expect(near(dot(gap, u), 0)).toBe(true);
        expect(near(dot(gap, v), 0)).toBe(true);
        // The feet lie on their own lines.
        expect(length(cross(sub(first, p), u)) < 1e-8).toBe(true);
        expect(length(cross(sub(second, q), v)) < 1e-8).toBe(true);
        // The swapped question names the same two feet the other way round.
        const swapped = commonPerpendicular(exact(q), exact(v), exact(p), exact(u));
        expect(swapped.ok && near(numeric(swapped.first)[0], second[0])).toBe(true);
        skew += 1;
      }
    }
    expect(skew).toBeGreaterThan(40);
  });
});
