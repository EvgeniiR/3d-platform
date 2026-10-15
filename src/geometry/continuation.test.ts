import { describe, expect, it } from 'vitest';
import type { Vec } from '../model/onFace';
import { continuationSpans, standingReach } from './continuation';

/** A grid of lines, so the rule is not read off one lucky direction. */
const LINES: [Vec, Vec][] = [
  [
    [0, 0, 0],
    [1, 0, 0],
  ],
  [
    [0, 0, 0],
    [4, 0, 5],
  ],
  [
    [-2, 3, 1],
    [1, -1, 4],
  ],
  [
    [2, 2, 2],
    [2, 2, 7],
  ],
];
const along = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** The same place, pushed off the line by a share of its length. */
const aside = (a: Vec, b: Vec, t: number, off: number): Vec => {
  const at = along(a, b, t);
  const leg: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  // Any direction across the line will do: the cross product with a vector it is not
  // parallel to, whichever of the two that is.
  const other: Vec = Math.abs(leg[0]) < Math.abs(leg[2]) ? [1, 0, 0] : [0, 0, 1];
  const across: Vec = [leg[1] * other[2] - leg[2] * other[1], leg[2] * other[0] - leg[0] * other[2], leg[0] * other[1] - leg[1] * other[0]];
  const norm = Math.hypot(...across) || 1;
  const step = (off * Math.hypot(leg[0], leg[1], leg[2])) / norm;
  return [at[0] + across[0] * step, at[1] + across[1] * step, at[2] + across[2] * step];
};

describe('how far a continued line has to run', () => {
  it('asks for nothing when everything stands between the ends', () => {
    for (const [a, b] of LINES) {
      const inside = [0, 0.25, 0.5, 0.75, 1].map((t) => along(a, b, t));
      expect(standingReach(a, b, inside), `${a}→${b}`).toBe(0);
    }
  });

  it('reaches the farthest point standing past either end, and a little further', () => {
    for (const [a, b] of LINES) {
      for (const t of [-1.5, -0.3, 1.2, 2, 3.4]) {
        const share = standingReach(a, b, [along(a, b, t)]);
        const wanted = t > 1 ? t - 1 : -t;
        expect(share, `${a}→${b} at ${t}`).toBeGreaterThan(wanted);
        expect(share, `${a}→${b} at ${t}`).toBeLessThan(wanted + 0.2);
      }
      // The farthest one decides, whichever end it stands past and in whatever order.
      const points = [along(a, b, 1.2), along(a, b, -2.5), along(a, b, 0.5)];
      expect(standingReach(a, b, points)).toBeCloseTo(standingReach(a, b, [along(a, b, -2.5)]), 12);
    }
  });

  it('ignores what merely passes near the line', () => {
    for (const [a, b] of LINES) {
      for (const off of [1e-3, 0.05, 1]) {
        expect(standingReach(a, b, [aside(a, b, 2, off)]), `${a}→${b} off ${off}`).toBe(0);
      }
      // A point on the line survives the rounding of an ordinary computation.
      expect(standingReach(a, b, [aside(a, b, 2, 1e-9)])).toBeGreaterThan(0);
    }
  });

  it('has nothing to continue when the ends are one place', () => {
    expect(standingReach([1, 2, 3], [1, 2, 3], [[9, 9, 9]])).toBe(0);
  });
});

describe('how far a continued line runs inside the frame', () => {
  const frame = { centre: [2, 2, 2] as Vec, radius: 4 };
  const distance = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  /** Segments inside the frame sphere in a grid of positions and directions, short and long. */
  const segments: [Vec, Vec][] = [];
  for (const start of [
    [2, 2, 2],
    [0, 0, 0],
    [4, 0, 2],
    [1, 3, 0.5],
  ] as Vec[]) {
    for (const leg of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 1, 0],
      [1, -1, 1],
      [-2, 1, 3],
      [0.3, 0.2, 0.1],
    ] as Vec[]) {
      for (const scale of [0.5, 1, 2]) {
        segments.push([start, [start[0] + leg[0] * scale, start[1] + leg[1] * scale, start[2] + leg[2] * scale]]);
      }
    }
  }

  it('stops at the frame, however much it was asked to run', () => {
    for (const [a, b] of segments) {
      if (distance(a, frame.centre) > frame.radius || distance(b, frame.centre) > frame.radius) continue;
      const [before, after] = continuationSpans(a, b, [], 100, frame);
      const length = distance(a, b);
      const unit = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length];
      const tail: Vec = [a[0] - unit[0] * before, a[1] - unit[1] * before, a[2] - unit[2] * before];
      const head: Vec = [b[0] + unit[0] * after, b[1] + unit[1] * after, b[2] + unit[2] * after];
      expect(distance(tail, frame.centre), `${a}→${b} past its start`).toBeLessThanOrEqual(frame.radius + 1e-9);
      expect(distance(head, frame.centre), `${a}→${b} past its end`).toBeLessThanOrEqual(frame.radius + 1e-9);
      // And it does reach the frame: the clip is the only thing that stopped it.
      expect(distance(tail, frame.centre), `${a}→${b} stopped short at its start`).toBeGreaterThan(frame.radius - 1e-6);
      expect(distance(head, frame.centre), `${a}→${b} stopped short at its end`).toBeGreaterThan(frame.radius - 1e-6);
    }
  });

  it('runs as far as it was asked when the frame is farther than that', () => {
    for (const [a, b] of segments) {
      if (distance(a, frame.centre) > 1 || distance(b, frame.centre) > 1.5) continue;
      expect(continuationSpans(a, b, [], 0.7, frame)).toEqual([0.7, 0.7]);
    }
  });

  it('still reaches a point standing on it outside the frame', () => {
    for (const [a, b] of segments) {
      if (distance(a, frame.centre) > frame.radius || distance(b, frame.centre) > frame.radius) continue;
      const far: Vec = along(a, b, 9);
      const [, after] = continuationSpans(a, b, [far], 1, frame);
      expect(after, `${a}→${b}`).toBeGreaterThanOrEqual(8 * distance(a, b));
    }
  });
});
