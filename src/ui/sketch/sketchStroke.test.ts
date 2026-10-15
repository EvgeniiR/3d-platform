import { describe, expect, it } from 'vitest';
import { simplifyStroke, smoothOpenPathD, smoothOpenPoints, STROKE_TOLERANCE_PX } from './sketchStroke';

type Pt2 = [number, number];

/** The raw trail a pointer leaves along `a`→`b`: many samples, with a little hand tremor. */
function trail(a: Pt2, b: Pt2, samples: number, jitter = 0): Pt2[] {
  const points: Pt2[] = [];
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const wobble = jitter === 0 ? 0 : Math.sin(i * 1.7) * jitter;
    points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + wobble]);
  }
  return points;
}

function distanceToSegment(p: Pt2, a: Pt2, b: Pt2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/** How far the thinned stroke strays from the trail it replaced. */
function maxDeparture(raw: readonly Pt2[], kept: readonly Pt2[]): number {
  let worst = 0;
  for (const point of raw) {
    let nearest = Infinity;
    for (let i = 0; i < kept.length - 1; i += 1) {
      nearest = Math.min(nearest, distanceToSegment(point, kept[i], kept[i + 1]));
    }
    worst = Math.max(worst, nearest);
  }
  return worst;
}

describe('simplifyStroke', () => {
  it('collapses a straight drag to its two ends', () => {
    const kept = simplifyStroke(trail([0, 0], [6, 3], 300), 0.02);
    expect(kept).not.toBeNull();
    expect(kept).toHaveLength(2);
    expect(kept?.[0]).toEqual([0, 0]);
    expect(kept?.[1]).toEqual([6, 3]);
  });

  it('keeps every corner of a traced shape', () => {
    const corners: Pt2[] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ];
    const raw: Pt2[] = [];
    for (let i = 0; i < corners.length - 1; i += 1) raw.push(...trail(corners[i], corners[i + 1], 60));
    const kept = simplifyStroke(raw, 0.02);
    expect(kept).not.toBeNull();
    for (const corner of corners) {
      expect(kept?.some((point) => Math.hypot(point[0] - corner[0], point[1] - corner[1]) < 1e-6)).toBe(true);
    }
    expect(kept?.length).toBeLessThan(8);
  });

  it('never strays further from the traced trail than the tolerance it was given, at any zoom', () => {
    for (const unitsPerPixel of [0.002, 0.02, 0.2, 2]) {
      const raw = trail([0, 0], [40, 10], 400, unitsPerPixel * 6);
      const kept = simplifyStroke(raw, unitsPerPixel);
      expect(kept).not.toBeNull();
      if (!kept) continue;
      expect(maxDeparture(raw, kept)).toBeLessThanOrEqual(STROKE_TOLERANCE_PX * unitsPerPixel + 1e-9);
      // …and it does simplify: a 400-sample trail must not survive whole.
      expect(kept.length).toBeLessThan(raw.length);
    }
  });

  it('thins a wobble at a zoomed-out scale that it would keep zoomed in — the hand moved the same on the glass', () => {
    const raw = trail([0, 0], [20, 0], 200, 0.05);
    const zoomedIn = simplifyStroke(raw, 0.005);
    const zoomedOut = simplifyStroke(raw, 0.5);
    expect(zoomedIn?.length ?? 0).toBeGreaterThan(zoomedOut?.length ?? 0);
    expect(zoomedOut).toHaveLength(2);
  });

  it('drops a gesture that never went anywhere', () => {
    expect(simplifyStroke([], 0.02)).toBeNull();
    expect(simplifyStroke([[1, 1]], 0.02)).toBeNull();
    expect(
      simplifyStroke(
        [
          [1, 1],
          [1, 1.0000001],
        ],
        0.02,
      ),
    ).toBeNull();
  });

  it('drops a click carrying hand tremor, at every zoom and on either pointer', () => {
    // The spacing filter alone let this through: two samples a couple of pixels apart are
    // far enough not to be "the pointer standing still", and the stored stroke was then a
    // mark nobody can see and nobody meant. Swept across zoom because the threshold is a
    // screen distance and the trail is in the drawing's own units.
    for (const unitsPerPixel of [0.005, 0.02, 0.1, 0.5]) {
      for (const tremorPx of [0.8, 1.5, 3]) {
        const shake = trail([0, 0], [tremorPx * unitsPerPixel, 0], 4);
        expect(simplifyStroke(shake, unitsPerPixel), `${unitsPerPixel} × ${tremorPx}px`).toBeNull();
      }
      // A finger is allowed more tremor than a mouse, so the same trail can be a mark for
      // one pointer and a slip for the other. The panel passes the slop of the pointer in use.
      const board = trail([0, 0], [9 * unitsPerPixel, 0], 6);
      expect(simplifyStroke(board, unitsPerPixel, 5), `mouse ${unitsPerPixel}`).not.toBeNull();
      expect(simplifyStroke(board, unitsPerPixel, 14), `finger ${unitsPerPixel}`).toBeNull();
    }
  });

  it('keeps a freehand loop that ends where it began', () => {
    // The travel is measured along the trail, not from its start to its end: a hand-drawn
    // circle closes on itself, and a start-to-release test would throw it away.
    const circle: Pt2[] = [];
    for (let step = 0; step <= 40; step += 1) {
      const angle = (step / 40) * Math.PI * 2;
      circle.push([Math.cos(angle), Math.sin(angle)]);
    }
    const kept = simplifyStroke(circle, 0.02, 14);
    expect(kept).not.toBeNull();
    expect(kept!.length).toBeGreaterThan(4);
  });

  it('survives a nonsense scale rather than dividing by it', () => {
    expect(simplifyStroke(trail([0, 0], [5, 5], 20), 0)).not.toBeNull();
    expect(simplifyStroke(trail([0, 0], [5, 5], 20), Number.NaN)).not.toBeNull();
  });
});

describe('smoothOpenPathD', () => {
  it('starts at the first point and ends at the last', () => {
    const d = smoothOpenPathD([
      [0, 0],
      [1, 2],
      [3, 1],
      [4, 4],
    ]);
    expect(d.startsWith('M 0 0')).toBe(true);
    expect(d.endsWith('4 4')).toBe(true);
    expect(d.includes('Z')).toBe(false);
  });

  it('renders the same dense tessellation used by picking', () => {
    const raw: [number, number][] = [
      [0, 0],
      [1, 1],
      [2, 0],
      [3, 1],
    ];
    const visible = smoothOpenPoints(raw);
    expect(visible.length).toBeGreaterThan(raw.length * 4);
    expect((smoothOpenPathD(raw).match(/L /g) ?? []).length).toBe(visible.length - 1);
  });

  it('degenerates to a straight line for two points, and to nothing below that', () => {
    expect(
      smoothOpenPathD([
        [0, 0],
        [2, 2],
      ]),
    ).toBe('M 0 0 L 2 2');
    expect(smoothOpenPathD([[0, 0]])).toBe('');
    expect(smoothOpenPathD([])).toBe('');
  });
});
