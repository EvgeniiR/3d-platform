import { describe, expect, it } from 'vitest';
import { placeAt } from '../../../geometry/unfold';
import { dist, type Pt2 } from '../../../geometry/vec';
import {
  CEILING,
  FIVE,
  FOUR,
  MIRROR,
  SIX,
  FIRST_TIE,
  SECOND_TIE,
  SPIDER,
  cubeLeg,
  develop,
  families,
  fly,
  foldedRoute,
  hinged,
  snapHeight,
  stripFor,
  winningFaceCounts,
  type Chain,
  type Strip,
} from './model';

const chains: Chain[] = [];
for (let first = 0; first < 4; first++)
  for (let count = 1; count <= 4; count++) {
    chains.push({ first, count, turn: 1 });
    if (count > 1) chains.push({ first, count, turn: -1 });
  }

/** Clip the full ruler segment against each closed rectangle independently of the authored seam list. */
function reachesEveryFace(strip: Strip, a: Pt2, b: Pt2): boolean {
  let previousExit = 0;
  for (const face of strip.net.faces) {
    let entry = 0,
      exit = 1;
    for (const axis of [0, 1] as const) {
      const coords = face.flat.map((p) => p[axis]);
      const low = Math.min(...coords),
        high = Math.max(...coords),
        delta = b[axis] - a[axis];
      if (Math.abs(delta) < 1e-12) {
        if (a[axis] < low || a[axis] > high) return false;
        continue;
      }
      const t0 = (low - a[axis]) / delta,
        t1 = (high - a[axis]) / delta;
      entry = Math.max(entry, Math.min(t0, t1));
      exit = Math.min(exit, Math.max(t0, t1));
    }
    if (entry > exit + 1e-9 || Math.abs(entry - previousExit) > 1e-9) return false;
    previousExit = exit;
  }
  return Math.abs(1 - previousExit) < 1e-9;
}

describe('paths on folded and unfolded room faces', () => {
  it('attaches the two classic lengths to the original walls and the same four edge crossings', () => {
    const three = develop(stripFor(CEILING), 1),
      five = develop(stripFor(FIVE), 1);
    expect(three.length2).toBe(42 ** 2);
    expect(five.points).toEqual([
      [-1, 6],
      [0, 6.75],
      [7, 12],
      [23, 24],
      [30, 29.25],
      [31, 30],
    ]);
    expect(five.length2).toBe(40 ** 2);
    const { route } = foldedRoute(five, 0);
    const fixed = [SPIDER, [0, 6.75, 12], [7, 12, 12], [23, 12, 0], [30, 6.75, 0], fly(1)] as const;
    expect(Math.max(...fixed.map((p, i) => dist(p, route[i])))).toBeLessThan(1e-9);
    expect(develop(stripFor(FOUR), 1).length2).toBe(1658);
    expect(develop(stripFor(MIRROR), 1).length2).toBe(five.length2);
  });

  it('keeps all rectangular faces rigid, every marked seam joined, and the complete path length unchanged throughout the fold', () => {
    let error = 0;
    for (const strip of [CEILING, FOUR, FIVE, MIRROR, SIX].map(stripFor))
      for (const height of [1, 2, 4, 6]) {
        const dev = develop(strip, height);
        if (!dev.valid) continue;
        for (let k = 0; k <= 30; k++) {
          const { panels, route, placements } = foldedRoute(dev, k / 30);
          let total = 0;
          for (const [i, face] of strip.net.faces.entries()) {
            for (let p = 0; p < 4; p++)
              for (let q = p + 1; q < 4; q++) {
                const wanted = Math.hypot(face.flat[p][0] - face.flat[q][0], face.flat[p][1] - face.flat[q][1]);
                error = Math.max(error, Math.abs(dist(panels[i][p], panels[i][q]) - wanted));
              }
            const stop = dev.points[i + 1],
              incoming = placeAt(placements[i], stop);
            if (i < placements.length - 1) error = Math.max(error, dist(incoming, placeAt(placements[i + 1], stop)));
            total += dist(route[i], route[i + 1]);
          }
          error = Math.max(error, Math.abs(total - Math.sqrt(dev.length2)));
        }
      }
    expect(error).toBeLessThan(1e-8);
  });

  it('rejects a straight segment that leaves the paper, including all six-face strips in the original room', () => {
    for (const chain of chains) {
      const strip = stripFor(chain);
      for (let n = 0; n <= 100; n++) {
        const result = develop(strip, 1 + n / 20);
        expect(result.valid).toBe(reachesEveryFace(strip, result.points[0], result.points.at(-1)!));
      }
    }
    expect(families(1)[3]).toBeUndefined();
    expect(families(6)[3]?.length2).toBe(2665);
  });

  it('selects the true family at every fly height and distinguishes the two exact ties from nearby rounded readings', () => {
    for (const h of [
      FIRST_TIE,
      SECOND_TIE,
      FIRST_TIE - 1e-7,
      FIRST_TIE + 1e-7,
      SECOND_TIE - 1e-7,
      SECOND_TIE + 1e-7,
      ...Array.from({ length: 251 }, (_, i) => 1 + i / 50),
    ]) {
      const values = families(h)
        .slice(0, 3)
        .map((f) => f!.length2);
      const want = [(43 - h) ** 2, 37 ** 2 + (18 - h) ** 2, (31 + h) ** 2 + 24 ** 2];
      expect(Math.max(...values.map((sq, i) => Math.abs(sq - want[i])))).toBeLessThan(1e-8);
      const best = h === FIRST_TIE ? [4, 5] : h === SECOND_TIE ? [3, 4] : h < FIRST_TIE ? [5] : h < SECOND_TIE ? [4] : [3];
      expect(winningFaceCounts(h)).toEqual(best);
      for (const count of best) {
        const near = develop(stripFor({ first: 0, turn: count === 3 ? 1 : -1, count: count - 2 }), h);
        expect(near.valid).toBe(true);
        expect(near.length2).toBeCloseTo(want[count - 3], 9);
      }
    }
    expect(winningFaceCounts(FIRST_TIE - Number.EPSILON)).toEqual([5]);
    expect(winningFaceCounts(FIRST_TIE + Number.EPSILON)).toEqual([4]);
    expect(winningFaceCounts(SECOND_TIE - 2 * Number.EPSILON)).toEqual([4]);
    expect(winningFaceCounts(SECOND_TIE + 2 * Number.EPSILON)).toEqual([3]);
    expect(snapHeight(-10)).toBe(1);
    expect(snapHeight(12)).toBe(6);
    expect(snapHeight(FIRST_TIE + 0.015)).toBe(FIRST_TIE);
    expect(snapHeight(SECOND_TIE - 0.02)).toBe(SECOND_TIE);
  });

  it('keeps the thread length on two square faces and makes it shortest at the intersection with the edge', () => {
    for (let n = 0; n <= 60; n++) {
      const seam = n / 10;
      expect(cubeLeg(seam)).toBeGreaterThanOrEqual(3 * Math.sqrt(5) - 1e-10);
      for (let k = 0; k <= 10; k++) {
        const t = k / 10,
          c = hinged(0, seam, t);
        expect(dist(hinged(-3, 1.5, t), c) + dist(hinged(3, 4.5, t), c)).toBeCloseTo(cubeLeg(seam), 9);
      }
    }
    expect(cubeLeg(3)).toBeCloseTo(3 * Math.sqrt(5), 10);
  });
});
