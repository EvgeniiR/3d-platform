import { describe, expect, it } from 'vitest';
import { liesOnPlane, planeWindow } from './planeWindow';
import { add, cross, dot, scale, sub, type Vec } from './vec';

/** Every direction on a coarse sphere, poles and the coordinate axes included. */
function normals(): Vec[] {
  const out: Vec[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 1, 1],
    [-2, 1, 0],
  ];
  for (let polar = 1; polar < 6; polar += 1) {
    for (let azimuth = 0; azimuth < 12; azimuth += 1) {
      const t = (polar * Math.PI) / 6;
      const f = (azimuth * Math.PI) / 6;
      out.push([Math.sin(t) * Math.cos(f), Math.sin(t) * Math.sin(f), Math.cos(t)]);
    }
  }
  return out;
}

const norm = (v: Vec): number => Math.sqrt(dot(v, v));

/** Two unit vectors that span the plane with this normal. */
function spanOf(normal: Vec): [Vec, Vec] {
  const aside: Vec = Math.abs(normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = cross(normal, aside);
  const v = cross(normal, u);
  return [scale(u, 1 / norm(u)), scale(v, 1 / norm(v))];
}

describe('the window of a plane in space (D-003)', () => {
  it('lies in the plane it is drawn for, over a sweep of normals', () => {
    for (const normal of normals()) {
      const corners = planeWindow([1, -2, 3], normal, []);
      expect(corners).toHaveLength(4);
      for (const corner of corners) expect(liesOnPlane(corner, [1, -2, 3], normal), JSON.stringify(normal)).toBe(true);
    }
  });

  it('covers every point standing on the plane, over a sweep of normals and positions', () => {
    for (const normal of normals()) {
      const through: Vec = [0.5, 1, -1];
      const [u, v] = spanOf(normal);
      const spots: Vec[] = [
        [0, 0],
        [3, 0],
        [0, -4],
        [-2.5, 2],
        [6, 5],
      ].map(([s, t]) => add(through, add(scale(u, s), scale(v, t))));
      const corners = planeWindow(through, normal, spots);
      // The window is a parallelogram: write each spot in its two sides and require both shares inside [0; 1].
      const side1 = sub(corners[1], corners[0]);
      const side2 = sub(corners[3], corners[0]);
      for (const spot of spots) {
        const from = sub(spot, corners[0]);
        const det = dot(side1, side1) * dot(side2, side2) - dot(side1, side2) ** 2;
        const s = (dot(from, side1) * dot(side2, side2) - dot(from, side2) * dot(side1, side2)) / det;
        const t = (dot(from, side2) * dot(side1, side1) - dot(from, side1) * dot(side1, side2)) / det;
        expect(s, JSON.stringify(normal)).toBeGreaterThan(0);
        expect(s, JSON.stringify(normal)).toBeLessThan(1);
        expect(t, JSON.stringify(normal)).toBeGreaterThan(0);
        expect(t, JSON.stringify(normal)).toBeLessThan(1);
      }
    }
  });

  it('draws every plane of one scene at one size, over a sweep of normals', () => {
    const scene: Vec[] = [
      [0, 0, 0],
      [2, 3, 4],
      [4, 0, 0],
      [-1, 5, 2],
    ];
    const side = norm(sub(planeWindow([0, 0, 0], [0, 0, 1], scene)[1], planeWindow([0, 0, 0], [0, 0, 1], scene)[0]));
    expect(side).toBeGreaterThan(6);
    for (const normal of normals()) {
      for (const through of scene) {
        const corners = planeWindow(through, normal, scene);
        expect(norm(sub(corners[1], corners[0])), JSON.stringify(normal)).toBeCloseTo(side, 9);
        expect(norm(sub(corners[3], corners[0])), JSON.stringify(normal)).toBeCloseTo(side, 9);
      }
    }
  });

  it('is never a sliver: both sides keep a least length even for one point', () => {
    for (const normal of normals()) {
      const corners = planeWindow([0, 0, 0], normal, []);
      expect(norm(sub(corners[1], corners[0]))).toBeGreaterThanOrEqual(3 - 1e-9);
      expect(norm(sub(corners[3], corners[0]))).toBeGreaterThanOrEqual(3 - 1e-9);
    }
  });

  it('keeps one side horizontal where the plane is not horizontal', () => {
    for (const normal of normals()) {
      if (Math.abs(normal[0]) + Math.abs(normal[1]) < 1e-9) continue;
      const corners = planeWindow([0, 0, 0], normal, []);
      expect(Math.abs(sub(corners[1], corners[0])[2])).toBeLessThan(1e-9);
    }
  });

  it('takes a point off the plane for off the plane', () => {
    expect(liesOnPlane([0, 0, 1], [0, 0, 0], [0, 0, 5])).toBe(false);
    expect(liesOnPlane([4, -3, 0], [0, 0, 0], [0, 0, 5])).toBe(true);
  });

  it('is as wide for a figure of any size as for a cube of 4, in proportion, and keeps the least side for the small scenes of a lesson', () => {
    const sideOf = (reach: number): number => {
      const corners = planeWindow(
        [0, 0, 0],
        [0, 0, 1],
        [
          [reach, 0, 0],
          [-reach, 0, 0],
        ],
      );
      return norm(sub(corners[1], corners[0])) / 2;
    };
    expect(sideOf(1)).toBeCloseTo(3, 9);
    expect(sideOf(2)).toBeCloseTo(3, 9);
    for (const reach of [0.05, 0.1, 0.5]) expect(sideOf(reach), `reach ${reach}`).toBeCloseTo(3 * reach, 9);
    for (const reach of [10, 1000, 1e5]) expect(sideOf(reach), `reach ${reach}`).toBeCloseTo(reach * 1.25, 6);
    expect(norm(sub(planeWindow([0, 0, 0], [0, 0, 1], [])[1], planeWindow([0, 0, 0], [0, 0, 1], [])[0])) / 2).toBeCloseTo(3, 9);
  });
});
