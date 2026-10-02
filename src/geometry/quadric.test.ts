import { describe, expect, it } from 'vitest';
import {
  hiddenOnOwnSurface,
  occludedBySolid,
  silhouetteCuts,
  solidCircles,
  solidSilhouette,
  solidSpan,
  sphereEquator,
  type Solid,
} from './quadric';
import { add, cross, length, reject, scale, sub, unit, type Eye, type Vec } from './vec';

const sphere: Solid = { kind: 'sphere', center: [0, 0, 0], radius: 2 };
const cylinder: Solid = { kind: 'cylinder', base: [0, 0, 0], top: [0, 0, 4], radius: 2 };
const cone: Solid = { kind: 'cone', base: [0, 0, 0], apex: [0, 0, 4], radius: 2 };

const pointEye = (at: Vec): Eye => ({ kind: 'point', at });
const parallelEye = (direction: Vec): Eye => ({ kind: 'parallel', direction });

function at(from: Vec, direction: Vec, t: number): Vec {
  return add(from, scale(direction, t));
}

describe('where a line meets a round solid', () => {
  it('a ray through the centre of a sphere enters and leaves at the radius', () => {
    const span = solidSpan(sphere, [-10, 0, 0], [1, 0, 0]);
    expect(span).not.toBeNull();
    expect(span?.[0]).toBeCloseTo(8);
    expect(span?.[1]).toBeCloseTo(12);
  });

  it('a ray across the axis of a cylinder enters and leaves at the radius', () => {
    const span = solidSpan(cylinder, [-10, 0, 2], [1, 0, 0]);
    expect(span?.[0]).toBeCloseTo(8);
    expect(span?.[1]).toBeCloseTo(12);
  });

  it('a ray across the axis of a cone enters and leaves at the width of that height', () => {
    // Halfway up the cone the circle has half the radius of the base.
    const span = solidSpan(cone, [-10, 0, 2], [1, 0, 0]);
    expect(span?.[0]).toBeCloseTo(9);
    expect(span?.[1]).toBeCloseTo(11);
  });

  it('a ray that passes beside a solid meets nothing', () => {
    expect(solidSpan(sphere, [-10, 3, 0], [1, 0, 0])).toBeNull();
    expect(solidSpan(cylinder, [-10, 3, 2], [1, 0, 0])).toBeNull();
    expect(solidSpan(cone, [-10, 3, 2], [1, 0, 0])).toBeNull();
    // Beside the finite body, though the infinite surfaces would be met.
    expect(solidSpan(cylinder, [-10, 0, 9], [1, 0, 0])).toBeNull();
  });

  it('a ray along the axis of a cylinder is stopped by its caps', () => {
    const span = solidSpan(cylinder, [1, 0, -5], [0, 0, 1]);
    expect(span?.[0]).toBeCloseTo(5);
    expect(span?.[1]).toBeCloseTo(9);
  });

  it('the mirror nappe beyond the apex of a cone is never hit', () => {
    // At z = 6 the surface continued past the apex would have radius 1, and a ray straight
    // through it must still miss: only the nappe carrying the base is the solid.
    expect(solidSpan(cone, [-10, 0, 6], [1, 0, 0])).toBeNull();
    // Starting on the axis above the apex, where the mirror nappe surrounds the ray.
    expect(solidSpan(cone, [0, 0, 10], [1, 0, 0])).toBeNull();
    // The same ray one step lower, inside the real nappe, does hit.
    expect(solidSpan(cone, [-10, 0, 3], [1, 0, 0])).not.toBeNull();
    // The axis itself is stopped by the base and by the apex, never beyond them.
    const along = solidSpan(cone, [0, 0, -6], [0, 0, 1]);
    expect(along?.[0]).toBeCloseTo(6);
    expect(along?.[1]).toBeCloseTo(10);
  });

  it('a ray that misses the cone but crosses its base plane outside the circle meets nothing', () => {
    expect(solidSpan(cone, [3, 0, -5], [0, 0, 1])).toBeNull();
  });
});

describe('what a round solid hides', () => {
  it('a point behind a sphere is hidden and the same point in front of it is not', () => {
    const eye = pointEye([0, 0, 20]);
    expect(occludedBySolid(sphere, eye, [0, 0, -6])).toBe(true);
    expect(occludedBySolid(sphere, eye, [0, 0, 6])).toBe(false);
    // Beside the sphere the path is clear at any depth.
    expect(occludedBySolid(sphere, eye, [5, 0, -6])).toBe(false);
  });

  it('the same holds for a parallel eye', () => {
    const eye = parallelEye([0, 0, -1]);
    expect(occludedBySolid(sphere, eye, [0, 0, -6])).toBe(true);
    expect(occludedBySolid(sphere, eye, [0, 0, 6])).toBe(false);
    expect(occludedBySolid(sphere, eye, [5, 0, -6])).toBe(false);
  });

  it('a point on the near surface is not hidden by the solid it sits on', () => {
    const eye = pointEye([20, 0, 2]);
    expect(occludedBySolid(sphere, eye, [2, 0, 0])).toBe(false);
    expect(occludedBySolid(cylinder, eye, [2, 0, 2])).toBe(false);
    expect(occludedBySolid(cone, eye, [1, 0, 2])).toBe(false);

    const straight = parallelEye([-1, 0, 0]);
    expect(occludedBySolid(sphere, straight, [2, 0, 0])).toBe(false);
    expect(occludedBySolid(cylinder, straight, [2, 0, 2])).toBe(false);
    expect(occludedBySolid(cone, straight, [1, 0, 2])).toBe(false);
  });

  it('a point on the far surface is hidden', () => {
    const eye = pointEye([20, 0, 2]);
    expect(occludedBySolid(sphere, eye, [-2, 0, 0])).toBe(true);
    expect(occludedBySolid(cylinder, eye, [-2, 0, 2])).toBe(true);
    expect(occludedBySolid(cone, eye, [-1, 0, 2])).toBe(true);
  });

  it('the solid behind the eye hides nothing', () => {
    expect(occludedBySolid(sphere, pointEye([0, 0, 20]), [0, 0, 30])).toBe(false);
  });
});

describe('the outline of a round solid', () => {
  it('a cylinder owns two circles, a cone one, a sphere none', () => {
    expect(solidCircles(cylinder)).toHaveLength(2);
    expect(solidCircles(cone)).toHaveLength(1);
    expect(solidCircles(sphere)).toHaveLength(0);
  });

  it('a sphere is also drawn with its equator: a great circle in the horizontal plane', () => {
    const side = pointEye([0, -20, 0]);
    const equator = sphereEquator({ kind: 'sphere', center: [1, 2, 3], radius: 2 }, side);
    expect(equator).toEqual({ center: [1, 2, 3], normal: [0, 0, 1], radius: 2 });
    // This is a way of drawing a sphere, not a cylinder's circle: the other solids have none.
    expect(sphereEquator(cylinder, side)).toBeNull();
    expect(sphereEquator(cone, side)).toBeNull();
  });

  it('the equator is not drawn when looking along its axis', () => {
    // From above, from below and almost from above the equator's projection lands on the outline:
    // there is nothing to draw, and the dashes of its far half would lie over the solid outline.
    expect(sphereEquator(sphere, pointEye([0, 0, 20]))).toBeNull();
    expect(sphereEquator(sphere, pointEye([0, 0, -20]))).toBeNull();
    expect(sphereEquator(sphere, pointEye([0, -0.5, 20]))).toBeNull();
    expect(sphereEquator(sphere, parallelEye([0, 0, -1]))).toBeNull();
    // An ordinary oblique view does draw the equator.
    expect(sphereEquator(sphere, pointEye([12, 12, 12]))).not.toBeNull();
    expect(sphereEquator(sphere, parallelEye([0, -1, 0]))).not.toBeNull();
  });

  it('half of the equator goes behind the sphere, and that half is drawn dashed', () => {
    const eye = pointEye([0, -20, 0]);
    const equator = sphereEquator(sphere, eye);
    if (!equator) throw new Error('the equator is drawn in a side view');
    // The near point of the equator is visible, the opposite one is hidden by the sphere itself.
    expect(hiddenOnOwnSurface(sphere, eye, [0, -equator.radius, 0])).toBe(false);
    expect(hiddenOnOwnSurface(sphere, eye, [0, equator.radius, 0])).toBe(true);
    // From the eye point we see not half of the sphere but a smaller cap: a point 90° away
    // from the viewing direction is already behind the silhouette. When viewed from far away
    // (parallel), the boundary falls exactly at 90°, and there the point belongs to the outline — it is solid.
    expect(hiddenOnOwnSurface(sphere, parallelEye([0, 1, 0]), [equator.radius, 0, 0])).toBe(false);
  });

  it('the silhouette of a sphere is a great circle for a parallel eye', () => {
    const outline = solidSilhouette(sphere, parallelEye([1, 2, 3]));
    expect(outline.segments).toHaveLength(0);
    expect(outline.circles).toHaveLength(1);
    expect(outline.circles[0].radius).toBeCloseTo(sphere.radius);
    expect(outline.circles[0].center).toEqual([0, 0, 0]);
  });

  it('the silhouette of a sphere shrinks for a near eye and grows back as it recedes', () => {
    const near = solidSilhouette(sphere, pointEye([4, 0, 0])).circles[0];
    const far = solidSilhouette(sphere, pointEye([40, 0, 0])).circles[0];

    expect(near.radius).toBeLessThan(sphere.radius);
    expect(near.radius).toBeCloseTo((2 * Math.sqrt(16 - 4)) / 4);
    expect(far.radius).toBeGreaterThan(near.radius);
    expect(far.radius).toBeLessThan(sphere.radius);
    // The circle also creeps toward the eye as the eye comes closer.
    expect(near.center[0]).toBeCloseTo(1);
    expect(far.center[0]).toBeCloseTo(0.1);
  });

  it('an eye inside or on a sphere has no silhouette', () => {
    expect(solidSilhouette(sphere, pointEye([1, 0, 0])).circles).toHaveLength(0);
    expect(solidSilhouette(sphere, pointEye([2, 0, 0])).circles).toHaveLength(0);
  });

  it('the silhouette generatrices of a cylinder run along its axis at the radius from it', () => {
    const axis: Vec = [0, 0, 1];
    for (const eye of [pointEye([10, 3, 7]), parallelEye([-1, -0.3, -0.2])]) {
      const outline = solidSilhouette(cylinder, eye);
      expect(outline.segments).toHaveLength(2);
      for (const [start, end] of outline.segments) {
        const along = unit(sub(end, start));
        expect(along).not.toBeNull();
        expect(length(cross(along as Vec, axis))).toBeCloseTo(0);
        expect(length(reject(sub(start, cylinder.base), axis))).toBeCloseTo(cylinder.radius);
        expect(length(reject(sub(end, cylinder.base), axis))).toBeCloseTo(cylinder.radius);
      }
    }
  });

  it('a distant eye sees the cylinder silhouette across the line of sight', () => {
    // From far along +x the two touching rulings stand at y = ±r, x ≈ 0.
    const outline = solidSilhouette(cylinder, pointEye([1000, 0, 2]));
    const feet = outline.segments.map(([start]) => start);
    expect(feet.map((foot) => foot[0])).toEqual(feet.map(() => expect.closeTo(0, 2)));
    expect(feet.map((foot) => Math.abs(foot[1])).sort()).toEqual([
      expect.closeTo(2, 2),
      expect.closeTo(2, 2),
    ]);
  });

  it('the silhouette generatrices of a cone end at its apex and start on its base circle', () => {
    const outline = solidSilhouette(cone, pointEye([10, 0, 1]));
    expect(outline.segments).toHaveLength(2);
    for (const [start, end] of outline.segments) {
      expect(end).toEqual(cone.apex);
      expect(start[2]).toBeCloseTo(0);
      expect(Math.hypot(start[0], start[1])).toBeCloseTo(cone.radius);
    }
  });

  it('an eye on the axis of a cone or looking down it sees no generatrix', () => {
    // Straight from above, from below and along the axis the outline is the base circle
    // alone, and the module says so instead of returning NaN.
    expect(solidSilhouette(cone, pointEye([0, 0, 20])).segments).toHaveLength(0);
    expect(solidSilhouette(cone, pointEye([0, 0, -20])).segments).toHaveLength(0);
    expect(solidSilhouette(cone, parallelEye([0, 0, -1])).segments).toHaveLength(0);
    expect(solidSilhouette(cylinder, parallelEye([0, 0, 1])).segments).toHaveLength(0);
    // An eye inside the cylinder has no outline either.
    expect(solidSilhouette(cylinder, pointEye([0.5, 0, 2])).segments).toHaveLength(0);
  });
});

describe('where visibility along a segment can change', () => {
  const cases: { name: string; solid: Solid; eye: Eye; from: Vec; to: Vec }[] = [
    { name: 'sphere, point eye', solid: sphere, eye: pointEye([0, 0, 20]), from: [-7, -4, -5], to: [7, 5, -4] },
    { name: 'sphere, parallel eye', solid: sphere, eye: parallelEye([0.2, 0.3, -1]), from: [-8, -3, -6], to: [8, 4, -5] },
    { name: 'sphere, segment through it', solid: sphere, eye: pointEye([12, 9, 6]), from: [-6, -1, 1], to: [6, 1, 3] },
    { name: 'cylinder, point eye aside', solid: cylinder, eye: pointEye([14, 3, 6]), from: [-9, -6, 1], to: [7, 6, 3] },
    { name: 'cylinder, point eye above', solid: cylinder, eye: pointEye([1, 0, 18]), from: [-9, -1, -3], to: [9, 2, -2] },
    { name: 'cylinder, parallel eye', solid: cylinder, eye: parallelEye([-1, -0.4, -0.3]), from: [8, -7, 1], to: [-6, 7, 3] },
    { name: 'cone, point eye aside', solid: cone, eye: pointEye([13, 2, 5]), from: [-8, -6, 1], to: [6, 7, 2] },
    { name: 'cone, eye on the axis', solid: cone, eye: pointEye([0, 0, 16]), from: [-9, -2, -2], to: [9, 3, -1] },
    { name: 'cone, parallel eye from below', solid: cone, eye: parallelEye([0.3, 0.2, 1]), from: [-8, -5, 7], to: [8, 6, 8] },
    { name: 'cone, parallel eye across', solid: cone, eye: parallelEye([-1, 0, 0]), from: [-2, -8, 1], to: [-2, 8, 3] },
  ];

  it('every cut stays strictly inside the segment and the list is sorted', () => {
    for (const item of cases) {
      const cuts = silhouetteCuts(item.solid, item.eye, item.from, sub(item.to, item.from));
      for (const cut of cuts) {
        expect(Number.isFinite(cut)).toBe(true);
        expect(cut).toBeGreaterThan(0);
        expect(cut).toBeLessThan(1);
      }
      expect([...cuts].sort((a, b) => a - b)).toEqual(cuts);
    }
  });

  it('visibility is constant between consecutive cuts', () => {
    // This is what makes a superset of cuts correct: the caller asks one midpoint per
    // interval, so every interval has to answer the same everywhere inside it.
    let seenVisible = false;
    let seenHidden = false;

    for (const item of cases) {
      const direction = sub(item.to, item.from);
      const bounds = [0, ...silhouetteCuts(item.solid, item.eye, item.from, direction), 1];
      for (let index = 0; index + 1 < bounds.length; index += 1) {
        const start = bounds[index];
        const end = bounds[index + 1];
        // An interval thinner than drawing accuracy carries no span for the caller.
        if (end - start < 1e-6) continue;
        const answers = new Set<boolean>();
        for (let step = 0; step <= 24; step += 1) {
          const t = start + (end - start) * (0.01 + (0.98 * step) / 24);
          answers.add(occludedBySolid(item.solid, item.eye, at(item.from, direction, t)));
        }
        expect(answers.size, `${item.name}: mixed visibility on (${start}, ${end})`).toBe(1);
        if (answers.has(true)) seenHidden = true;
        if (answers.has(false)) seenVisible = true;
      }
    }

    // The cases must actually exercise both answers, or the property above is empty.
    expect(seenHidden).toBe(true);
    expect(seenVisible).toBe(true);
  });

  it('a degenerate segment yields no cuts', () => {
    expect(silhouetteCuts(sphere, pointEye([0, 0, 20]), [1, 1, 1], [0, 0, 0])).toEqual([]);
  });

  it('the surface crossings themselves are among the cuts', () => {
    const from: Vec = [-10, 0, 0];
    const direction: Vec = [20, 0, 0];
    const cuts = silhouetteCuts(sphere, pointEye([0, 20, 0]), from, direction);
    const span = solidSpan(sphere, from, direction) as [number, number];
    for (const value of span) {
      expect(cuts.some((cut) => Math.abs(cut - value) < 1e-9)).toBe(true);
    }
  });
});

describe('degenerate solids', () => {
  it('a solid without size meets nothing and hides nothing', () => {
    const flat: Solid = { kind: 'cylinder', base: [0, 0, 0], top: [0, 0, 0], radius: 2 };
    const thin: Solid = { kind: 'cone', base: [0, 0, 0], apex: [0, 0, 4], radius: 0 };
    expect(solidSpan(flat, [-10, 0, 0], [1, 0, 0])).toBeNull();
    expect(solidSpan(thin, [-10, 0, 2], [1, 0, 0])).toBeNull();
    expect(occludedBySolid(flat, pointEye([0, 0, 20]), [0, 0, -5])).toBe(false);
    expect(solidCircles(flat)).toHaveLength(0);
    expect(solidSilhouette(thin, pointEye([10, 0, 0])).segments).toHaveLength(0);
  });

  it('a point sitting on the eye is not hidden', () => {
    expect(occludedBySolid(sphere, pointEye([5, 0, 0]), [5, 0, 0])).toBe(false);
    expect(occludedBySolid(sphere, parallelEye([0, 0, 0]), [5, 0, 0])).toBe(false);
  });
});
