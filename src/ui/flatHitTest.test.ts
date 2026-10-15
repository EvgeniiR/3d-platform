import { describe, expect, it } from 'vitest';
import type { Pt2 } from '../geometry/vec';
import {
  areaContaining,
  arcStrokes,
  findSegmentBetween,
  lineSelectionOf,
  nearestLineTarget,
  nearestMark,
  nearestSegmentHit,
  nearestStroke,
  panBox,
  toSvg,
  zoomBox,
  type ToScreen,
} from './flatHitTest';

/**
 * Pointing at a flat drawing, swept over a grid of pointer positions rather than a lucky one.
 *
 * The screen is an affine picture of the drawing — scaled, shifted and flipped like the SVG
 * canvas — so every distance has a closed form to compare with: a pointer's distance to an
 * axis-aligned segment is its offset across, or its distance to the nearer end beyond it.
 */

const SCALE = 20;
const ORIGIN: Pt2 = [100, 400];
/** The drawing's point (x, y), y up, on a screen whose y grows downwards. */
const toScreen: ToScreen = ([x, y]) => [ORIGIN[0] + x * SCALE, ORIGIN[1] - y * SCALE];

/** Pointers on a grid that covers the drawing and a margin around it, in drawing units. */
function* pointers(from: number, to: number, step: number): Generator<{ pointer: Pt2; flat: Pt2 }> {
  for (let x = from; x <= to + 1e-9; x += step) {
    for (let y = from; y <= to + 1e-9; y += step) {
      const flat: Pt2 = [x, y];
      yield { pointer: toScreen(flat) as Pt2, flat };
    }
  }
}

const REACH = 14;

describe('nearestMark', () => {
  const marks = [
    { pointId: 'A', at: [2, 2] as Pt2 },
    { pointId: 'B', at: [6, 2] as Pt2 },
    { pointId: 'C', at: [4, 7] as Pt2 },
  ];

  it('names the closest mark within reach, and nothing beyond it', () => {
    let hits = 0;
    let misses = 0;
    for (const { pointer, flat } of pointers(-1, 9, 0.25)) {
      const distances = marks.map((mark) => ({
        id: mark.pointId,
        d: Math.hypot((mark.at[0] - flat[0]) * SCALE, (mark.at[1] - flat[1]) * SCALE),
      }));
      const best = distances.reduce((one, other) => (other.d < one.d ? other : one));
      const found = nearestMark(marks, pointer, REACH, toScreen);
      if (best.d <= REACH) {
        expect(found?.id).toBe(best.id);
        expect(found?.distance).toBeCloseTo(best.d, 9);
        hits += 1;
      } else {
        expect(found).toBeNull();
        misses += 1;
      }
    }
    expect(hits).toBeGreaterThan(20);
    expect(misses).toBeGreaterThan(20);
  });

  it('gives a tie to the mark listed first', () => {
    const twin = [
      { pointId: 'first', at: [3, 3] as Pt2 },
      { pointId: 'second', at: [3, 3] as Pt2 },
    ];
    expect(nearestMark(twin, toScreen([3, 3]) as Pt2, REACH, toScreen)?.id).toBe('first');
  });

  it('skips a mark the canvas cannot place', () => {
    const none: ToScreen = () => null;
    expect(nearestMark(marks, toScreen([2, 2]) as Pt2, REACH, none)).toBeNull();
  });
});

describe('nearestLineTarget and nearestStroke', () => {
  /** A horizontal and a vertical segment that cross, and a far one. */
  const targets = [
    { a: 'P', b: 'Q', from: [0, 4] as Pt2, to: [8, 4] as Pt2 },
    { a: 'R', b: 'S', from: [4, 0] as Pt2, to: [4, 8] as Pt2 },
  ];

  const distanceToHorizontal = (flat: Pt2, y: number, x0: number, x1: number): number => {
    const dx = flat[0] < x0 ? x0 - flat[0] : flat[0] > x1 ? flat[0] - x1 : 0;
    return Math.hypot(dx, flat[1] - y) * SCALE;
  };
  const distanceToVertical = (flat: Pt2, x: number, y0: number, y1: number): number => {
    const dy = flat[1] < y0 ? y0 - flat[1] : flat[1] > y1 ? flat[1] - y1 : 0;
    return Math.hypot(dy, flat[0] - x) * SCALE;
  };

  it('names the nearest line by the distance across it, and nothing past the reach', () => {
    let named = 0;
    for (const { pointer, flat } of pointers(-1, 9, 0.2)) {
      const horizontal = distanceToHorizontal(flat, 4, 0, 8);
      const vertical = distanceToVertical(flat, 4, 0, 8);
      const found = nearestLineTarget(targets, pointer, REACH, toScreen);
      const best = Math.min(horizontal, vertical);
      if (best > REACH + 1e-6) {
        expect(found).toBeNull();
        continue;
      }
      if (best > REACH - 1e-6) continue; // on the edge of the reach: either answer is honest
      named += 1;
      expect(found).not.toBeNull();
      expect(found?.distance).toBeCloseTo(best, 6);
      // Where both are equally near (the diagonals) the float noise of the two distances decides.
      if (Math.abs(horizontal - vertical) > 1e-6) expect(found?.a).toBe(horizontal < vertical ? 'P' : 'R');
      else expect(['P', 'R']).toContain(found?.a);
    }
    expect(named).toBeGreaterThan(50);
  });

  it('measures a section stroke the same way and returns its id', () => {
    const strokes = [
      { id: 'sec-1', a: [0, 4] as Pt2, b: [8, 4] as Pt2 },
      { id: 'sec-2', a: [0, 6] as Pt2, b: [8, 6] as Pt2 },
    ];
    for (const { pointer, flat } of pointers(-1, 9, 0.25)) {
      const near = Math.min(distanceToHorizontal(flat, 4, 0, 8), distanceToHorizontal(flat, 6, 0, 8));
      if (Math.abs(near - REACH) < 1e-6) continue;
      const found = nearestStroke(strokes, pointer, REACH, toScreen);
      if (near > REACH) expect(found).toBeNull();
      else expect(found?.id).toBe(distanceToHorizontal(flat, 4, 0, 8) <= distanceToHorizontal(flat, 6, 0, 8) ? 'sec-1' : 'sec-2');
    }
  });

  it('gives an exact tie between two targets to the one listed first', () => {
    const twins = [
      { a: 'first', b: 'x', from: [0, 4] as Pt2, to: [8, 4] as Pt2 },
      { a: 'second', b: 'y', from: [0, 4] as Pt2, to: [8, 4] as Pt2 },
    ];
    expect(nearestLineTarget(twins, toScreen([3, 4]) as Pt2, REACH, toScreen)?.a).toBe('first');
  });

  it('ignores a line with an end the canvas cannot place', () => {
    const half: ToScreen = ([x, y]) => (x > 6 ? null : toScreen([x, y]));
    expect(nearestLineTarget(targets.slice(0, 1), toScreen([1, 4]) as Pt2, REACH, half)).toBeNull();
    expect(nearestLineTarget(targets.slice(0, 1), toScreen([1, 4]) as Pt2, REACH, toScreen)?.a).toBe('P');
  });
});

describe('areaContaining', () => {
  const square: Pt2[] = [
    [2, 2],
    [6, 2],
    [6, 6],
    [2, 6],
  ];
  const areas = [{ id: 'cut', corners: square }];

  it('is inside exactly where the drawing says so', () => {
    for (const { pointer, flat } of pointers(0.1, 8.1, 0.2)) {
      const inside = flat[0] > 2 && flat[0] < 6 && flat[1] > 2 && flat[1] < 6;
      // A grid point on a side is neither in nor out; the grid is offset to avoid them, so none is.
      expect(areaContaining(areas, pointer, toScreen)?.id ?? null).toBe(inside ? 'cut' : null);
    }
  });

  it('prefers the first of two overlapping areas and skips a degenerate or half-placed one', () => {
    const both = [
      {
        id: 'degenerate',
        corners: [
          [2, 2],
          [6, 2],
        ] as Pt2[],
      },
      { id: 'first', corners: square },
      { id: 'second', corners: square },
    ];
    expect(areaContaining(both, toScreen([4, 4]) as Pt2, toScreen)?.id).toBe('first');
    const lost: ToScreen = ([x, y]) => (x === 6 && y === 6 ? null : toScreen([x, y]));
    expect(areaContaining(both, toScreen([4, 4]) as Pt2, lost)).toBeNull();
  });
});

describe('nearestSegmentHit', () => {
  const candidate = {
    a: [0, 4] as Pt2,
    b: [10, 4] as Pt2,
    spaceA: [0, 0, 0] as [number, number, number],
    spaceB: [10, 0, 5] as [number, number, number],
  };

  it('carries the share along the drawn segment to space, clamped at the ends', () => {
    for (const { pointer, flat } of pointers(-2, 12, 0.5)) {
      const share = Math.max(0, Math.min(1, flat[0] / 10));
      const hit = nearestSegmentHit([candidate], pointer, toScreen);
      expect(hit).not.toBeNull();
      expect(hit?.at[0]).toBeCloseTo(10 * share, 6);
      expect(hit?.at[2]).toBeCloseTo(5 * share, 6);
      const along = flat[0] < 0 ? -flat[0] : flat[0] > 10 ? flat[0] - 10 : 0;
      expect(hit?.distance).toBeCloseTo(Math.hypot(along, flat[1] - 4) * SCALE, 6);
    }
  });

  it('picks the nearer of several places the drawing shows the line, and hands the candidate back', () => {
    const second = { ...candidate, a: [0, 8] as Pt2, b: [10, 8] as Pt2, face: 7 };
    const first = { ...candidate, face: 3 };
    expect(nearestSegmentHit([first, second], toScreen([5, 7.5]) as Pt2, toScreen)?.candidate.face).toBe(7);
    expect(nearestSegmentHit([first, second], toScreen([5, 4.5]) as Pt2, toScreen)?.candidate.face).toBe(3);
    expect(nearestSegmentHit([], toScreen([5, 5]) as Pt2, toScreen)).toBeNull();
  });
});

describe('segments and arcs', () => {
  it('finds a segment whichever way round its ends are asked for', () => {
    const segments = [
      { aId: 'A', bId: 'B', n: 1 },
      { aId: 'C', bId: 'D', n: 2 },
    ];
    expect(findSegmentBetween(segments, 'B', 'A')?.n).toBe(1);
    expect(findSegmentBetween(segments, 'C', 'D')?.n).toBe(2);
    expect(findSegmentBetween(segments, 'A', 'C')).toBeUndefined();
  });

  it('cuts an arc into strokes that join end to end on the circle', () => {
    for (const [from, to] of [
      [0, Math.PI / 2],
      [-1, 2.5],
      [0.3, 0.3 + 2 * Math.PI],
    ]) {
      const strokes = arcStrokes('s', { center: [3, -2], radius: 5, from, to }, 24);
      expect(strokes).toHaveLength(24);
      expect(strokes[0].a[0]).toBeCloseTo(3 + 5 * Math.cos(from), 9);
      expect(strokes[23].b[1]).toBeCloseTo(-2 + 5 * Math.sin(to), 9);
      strokes.forEach((stroke, index) => {
        expect(stroke.id).toBe('s');
        expect(Math.hypot(stroke.a[0] - 3, stroke.a[1] + 2)).toBeCloseTo(5, 9);
        if (index > 0) expect(stroke.a).toEqual(strokes[index - 1].b);
      });
    }
  });

  it('names an edge by its sorted key and a segment by its own id', () => {
    expect(lineSelectionOf({ kind: 'edge', aId: 'B', bId: 'A' }, 'ignored')).toEqual({ kind: 'edge', key: 'A|B', pointIds: ['B', 'A'] });
    expect(lineSelectionOf({ kind: 'drawn', aId: 'A', bId: 'M' }, 'seg-1')).toEqual({ kind: 'segment', id: 'seg-1', pointIds: ['A', 'M'] });
  });

  it('flips the Y axis in one place', () => {
    expect(toSvg([3, 4])).toEqual([3, -4]);
  });
});

describe('the frame of the drawing', () => {
  const frame = { x: -3, y: -8, w: 20, h: 12 };

  it('keeps the point it is scaled about where it was, for every factor and anchor', () => {
    for (const factor of [0.25, 0.8, 1, 1.25, 4]) {
      for (const ax of [-3, 0, 7, 17]) {
        for (const ay of [-8, -2, 4]) {
          const next = zoomBox(frame, factor, [ax, ay]);
          expect(next.w).toBeCloseTo(frame.w * factor, 9);
          expect(next.h).toBeCloseTo(frame.h * factor, 9);
          // The anchor sits at the same fraction of the frame before and after.
          expect((ax - next.x) / next.w).toBeCloseTo((ax - frame.x) / frame.w, 9);
          expect((ay - next.y) / next.h).toBeCloseTo((ay - frame.y) / frame.h, 9);
        }
      }
    }
  });

  it('scales about the middle when no anchor is given, and undoes itself', () => {
    const next = zoomBox(frame, 2);
    expect(next.x + next.w / 2).toBeCloseTo(frame.x + frame.w / 2, 9);
    expect(next.y + next.h / 2).toBeCloseTo(frame.y + frame.h / 2, 9);
    const back = zoomBox(next, 0.5);
    for (const key of ['x', 'y', 'w', 'h'] as const) expect(back[key]).toBeCloseTo(frame[key], 9);
  });

  it('moves the drawing with the hand: a dragged pixel is a pixel of drawing', () => {
    const canvas = { width: 800, height: 600 };
    for (const dx of [-120, -1, 0, 37, 400]) {
      for (const dy of [-90, 0, 55]) {
        const next = panBox(frame, dx, dy, canvas);
        expect(next.w).toBe(frame.w);
        expect(next.h).toBe(frame.h);
        // The frame moves against the hand by the drag in drawing units.
        expect(frame.x - next.x).toBeCloseTo((dx * frame.w) / canvas.width, 9);
        expect(frame.y - next.y).toBeCloseTo((dy * frame.h) / canvas.height, 9);
      }
    }
  });
});
