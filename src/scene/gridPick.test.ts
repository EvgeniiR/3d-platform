import { describe, expect, it } from 'vitest';
import { gridHit as hit } from './gridPick';

/** A square grid of this half-side, or a rectangle of two. */
const gridHit = (ray: Parameters<typeof hit>[0], half: number, halfY = half) => hit(ray, { x: half, y: halfY });

/** The ray from an eye through a point of the plane z = 0. */
const through = (eye: [number, number, number], x: number, y: number) => ({
  origin: eye,
  direction: [x - eye[0], y - eye[1], -eye[2]] as [number, number, number],
});

describe('a ray against the grid', () => {
  it('meets the plane z = 0 where it was aimed, in every quadrant and from every side of it', () => {
    const half = 8;
    for (const eye of [
      [0, -10, 8],
      [7, 7, 5],
      [-6, 4, 12],
      [3, 3, 40],
    ] as [number, number, number][]) {
      for (let x = -7.5; x <= 7.5; x += 1.5) {
        for (let y = -7.5; y <= 7.5; y += 1.5) {
          const at = gridHit(through(eye, x, y), half);
          expect(at, `${eye} → ${x}, ${y}`).not.toBeNull();
          expect(at![0]).toBeCloseTo(x, 9);
          expect(at![1]).toBeCloseTo(y, 9);
          expect(at![2]).toBe(0);
        }
      }
    }
  });

  it('refuses a hit beyond the drawn extent, however slightly', () => {
    const eye: [number, number, number] = [0, -10, 8];
    expect(gridHit(through(eye, 8.01, 0), 8)).toBeNull();
    expect(gridHit(through(eye, -8.01, 0), 8)).toBeNull();
    expect(gridHit(through(eye, 0, 8.01), 8)).toBeNull();
    expect(gridHit(through(eye, 0, -8.01), 8)).toBeNull();
    expect(gridHit(through(eye, 8, 8), 8)).not.toBeNull();
  });

  it('refuses a near-horizontal ray, which meets the plane far away, and a ray going away from it', () => {
    for (const slope of [1e-3, 1e-5, 1e-7, 1e-9, 0, -1e-9]) {
      expect(gridHit({ origin: [0, 0, 1], direction: [1, 0.5, -slope] }, 8), `slope ${slope}`).toBeNull();
    }
    expect(gridHit({ origin: [0, -10, 8], direction: [0, 1, 1] }, 8)).toBeNull();
    expect(gridHit({ origin: [0, 0, 5], direction: [0, 0, 0] }, 8)).toBeNull();
    expect(gridHit({ origin: [Number.NaN, 0, 5], direction: [0, 0, -1] }, 8)).toBeNull();
  });

  it('is a rectangle: a long figure has a long grid and a hit past its short side is refused', () => {
    const eye: [number, number, number] = [0, -10, 8];
    expect(gridHit(through(eye, 15, 0), 16, 4)).not.toBeNull();
    expect(gridHit(through(eye, 0, 4.01), 16, 4)).toBeNull();
    expect(gridHit(through(eye, 16.01, 0), 16, 4)).toBeNull();
  });

  it('never returns a point outside the square, over a sweep of rays', () => {
    for (let a = 0; a < 360; a += 7) {
      for (let tilt = -89; tilt <= 89; tilt += 4) {
        const flat = Math.cos((tilt * Math.PI) / 180);
        const direction: [number, number, number] = [
          flat * Math.cos((a * Math.PI) / 180),
          flat * Math.sin((a * Math.PI) / 180),
          Math.sin((tilt * Math.PI) / 180),
        ];
        const at = gridHit({ origin: [1, -2, 6], direction }, 5);
        if (at) {
          expect(Math.abs(at[0])).toBeLessThanOrEqual(5);
          expect(Math.abs(at[1])).toBeLessThanOrEqual(5);
        }
      }
    }
  });
});
