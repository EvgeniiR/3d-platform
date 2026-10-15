import { describe, expect, it } from 'vitest';
import { WOBBLE_MAX, cloudPath, smoothClosedPathD, smoothClosedPoints, wobble } from './sketchCloud';

/**
 * The plane cloud is checked over a grid of drags rather than one lucky rectangle: both
 * defects this file exists to prevent lived in the *shape* of the gesture — a wide flat
 * drag produced a cloud the full height of the canvas, and the outline's unevenness was
 * large enough to cut hollows and throw spikes. A single square drag shows neither.
 */

const WIDTHS = [0.5, 1, 3, 8, 20, 60];
const HEIGHTS = [0.5, 1, 3, 8, 20, 60];
const CENTRES: [number, number][] = [
  [0, 0],
  [7, -4],
  [-13, 21],
];

function bounds(path: readonly (readonly [number, number])[]) {
  const xs = path.map((p) => p[0]);
  const ys = path.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

describe('plane cloud outline', () => {
  it('stays inside the rectangle the teacher dragged, at every aspect ratio', () => {
    for (const [cx, cy] of CENTRES) {
      for (const w of WIDTHS) {
        for (const h of HEIGHTS) {
          const start: [number, number] = [cx - w / 2, cy - h / 2];
          const end: [number, number] = [cx + w / 2, cy + h / 2];
          const { minX, maxX, minY, maxY } = bounds(cloudPath(start, end));
          // A degenerate side is widened to the minimum half-extent, so the rectangle is
          // only binding once the drag is larger than that floor.
          const halfW = Math.max(w / 2, 1);
          const halfH = Math.max(h / 2, 1);
          expect(maxX - cx).toBeLessThanOrEqual(halfW + 1e-9);
          expect(cx - minX).toBeLessThanOrEqual(halfW + 1e-9);
          expect(maxY - cy).toBeLessThanOrEqual(halfH + 1e-9);
          expect(cy - minY).toBeLessThanOrEqual(halfH + 1e-9);
        }
      }
    }
  });

  it('keeps a wide flat drag wide and flat instead of deriving one side from the other', () => {
    // The defect that reached a manual look: the minor half-axis was a fixed fraction of
    // the drag's *length*, so a plane drawn the way a textbook draws it — wide and low —
    // came out as tall as it was wide.
    for (const [cx, cy] of CENTRES) {
      for (const w of [10, 24, 50]) {
        for (const h of [2, 4, 6]) {
          const { minX, maxX, minY, maxY } = bounds(cloudPath([cx - w / 2, cy - h / 2], [cx + w / 2, cy + h / 2]));
          const drawn = (maxX - minX) / (maxY - minY);
          const asked = w / h;
          // The outline samples 14 points, so it does not touch every extreme exactly;
          // the shape must still be recognisably as flat as the gesture asked for.
          expect(drawn).toBeGreaterThan(asked * 0.6);
        }
      }
    }
  });

  it('is a gently wavy oval, never a blot', () => {
    // Every radius stays within a reasonable band of the mean: enough to read as drawn by
    // hand — this replaced an amplitude so small the cloud read as a clean ellipse — but
    // not so much that it cuts a hollow into the outline or throws out a spike.
    for (let i = 0; i <= 200; i += 1) {
      const t = (i / 200) * Math.PI * 2;
      expect(wobble(t)).toBeGreaterThan(0.7);
      expect(wobble(t)).toBeLessThanOrEqual(WOBBLE_MAX + 1e-12);
    }
    expect(WOBBLE_MAX).toBeLessThan(1.35);
  });

  it('never doubles back on itself: the radius keeps a single mean per revolution, not a wildly gyrating one', () => {
    // A stronger property than the bound above: consecutive samples must not swing from
    // one side of the band to the other in a single small step, which is what a "spike" or
    // "hollow" actually looks like on the drawn curve.
    const samples = 400;
    let maxStep = 0;
    for (let i = 0; i < samples; i += 1) {
      const t0 = (i / samples) * Math.PI * 2;
      const t1 = ((i + 1) / samples) * Math.PI * 2;
      maxStep = Math.max(maxStep, Math.abs(wobble(t1) - wobble(t0)));
    }
    expect(maxStep).toBeLessThan(0.03);
  });

  it('is the same cloud every time — a reopened lesson must not redraw itself', () => {
    const once = cloudPath([-5, -2], [5, 2]);
    const again = cloudPath([-5, -2], [5, 2]);
    expect(again).toEqual(once);
  });

  it('never rotates with the direction of the drag', () => {
    // Both diagonals of the same rectangle describe the same cloud: a plane lies flat on
    // every diagram of the reference, and rotating a diagonal drag carried the outline
    // far outside what was traced.
    const downhill = cloudPath([-6, -3], [6, 3]);
    const uphill = cloudPath([-6, 3], [6, -3]);
    expect(bounds(uphill)).toEqual(bounds(downhill));
  });

  it('smooths the outline into a closed curve, and refuses a degenerate one', () => {
    const raw = cloudPath([0, 0], [10, 4]);
    const d = smoothClosedPathD(raw);
    expect(d.startsWith('M ')).toBe(true);
    expect(d.endsWith(' Z')).toBe(true);
    expect(d).toContain(' L ');
    expect(smoothClosedPoints(raw).length).toBeGreaterThan(raw.length * 4);
    expect(
      smoothClosedPathD([
        [0, 0],
        [1, 1],
      ]),
    ).toBe('');
  });
});
