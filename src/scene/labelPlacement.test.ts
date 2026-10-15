import { describe, expect, it } from 'vitest';
import { measureOffsets, placeLabels, type Box, type LabelRequest, type LabelResult } from './labelPlacement';

const CANVAS: Box = { left: 0, top: 0, width: 800, height: 600 };

/** A small deterministic generator, so a failing layout can be rerun. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const placed = (box: Box, result: LabelResult): Box => ({
  ...box,
  left: box.left + result.offset[0],
  top: box.top + result.offset[1],
});

describe('placing labels on the canvas', () => {
  it('keeps every chip on the canvas and clear of the others, over scattered layouts at each drawing size', () => {
    for (const step of [1, 1.4, 2]) {
      const next = random(7 + step * 10);
      for (let layout = 0; layout < 40; layout += 1) {
        const count = 3 + Math.floor(next() * 14);
        const requests: LabelRequest[] = [];
        for (let i = 0; i < count; i += 1) {
          const width = (14 + next() * 40) * step;
          const height = 18 * step;
          const base: Box = { left: 20 + next() * 700, top: 20 + next() * 500, width, height };
          requests.push({ kind: 'point', id: `p${i}`, base });
        }
        const results = placeLabels(CANVAS, step, requests);
        expect(results).toHaveLength(count);
        const boxes = results.map((result, i) => placed((requests[i] as { base: Box }).base, result));
        for (const [i, box] of boxes.entries()) {
          for (let j = i + 1; j < boxes.length; j += 1) {
            const other = boxes[j];
            const apart =
              box.left >= other.left + other.width ||
              other.left >= box.left + box.width ||
              box.top >= other.top + other.height ||
              other.top >= box.top + box.height;
            expect(apart, `layout ${layout}, step ${step}: ${requests[i].id} and ${requests[j].id}`).toBe(true);
          }
        }
        // Every chip that has room stands inside the canvas margin.
        const inside = boxes.filter(
          (box) => box.left >= 4 && box.top >= 4 && box.left + box.width <= CANVAS.width - 4 && box.top + box.height <= CANVAS.height - 4,
        );
        expect(inside.length).toBeGreaterThanOrEqual(count - 1);
      }
    }
  });

  it('is deterministic and prefers the offset a label had last time while it still fits', () => {
    const base: Box = { left: 300, top: 200, width: 30, height: 18 };
    const first = placeLabels(CANVAS, 1, [{ kind: 'point', id: 'a', base }]);
    const again = placeLabels(CANVAS, 1, [{ kind: 'point', id: 'a', base, previous: [-33, 4] }]);
    expect(placeLabels(CANVAS, 1, [{ kind: 'point', id: 'a', base }])).toEqual(first);
    expect(again[0].offset).toEqual([-33, 4]);
  });

  it('drops the coordinate row, only that, when the full chip has no room', () => {
    const full: Box = { left: 10, top: 10, width: 790, height: 18 };
    const compact: Box = { left: 10, top: 10, width: 20, height: 18 };
    const [result] = placeLabels(CANVAS, 1, [{ kind: 'point', id: 'a', base: full, compactBase: () => compact }]);
    expect(result.compact).toBe(true);
    const box = placed(compact, result);
    expect(box.left).toBeGreaterThanOrEqual(4);
    expect(box.left + box.width).toBeLessThanOrEqual(CANVAS.width - 4);
  });

  it('gives a line back to the marker only once a label has gone far from it', () => {
    const wall: LabelRequest[] = [];
    // A dense cluster forces some chips far from where they began.
    for (let i = 0; i < 14; i += 1) wall.push({ kind: 'point', id: `p${i}`, base: { left: 380, top: 290, width: 40, height: 18 } });
    const results = placeLabels(CANVAS, 1, wall);
    for (const result of results) {
      const distance = Math.hypot(result.offset[0], result.offset[1]);
      expect(result.leader !== null, `${result.id} at ${distance}`).toBe(distance > 28);
    }
    expect(results.some((result) => result.leader !== null)).toBe(true);
  });

  it('never loses an anchored label and may drop an axis letter that has no room', () => {
    const crowd: LabelRequest[] = [];
    for (let i = 0; i < 12; i += 1) crowd.push({ kind: 'anchored', id: `c${i}`, base: { left: 380, top: 290, width: 60, height: 20 } });
    crowd.push({ kind: 'axis', id: 'x', base: { left: 380, top: 290, width: 12, height: 18 } });
    const results = placeLabels(CANVAS, 1, crowd);
    expect(results.filter((result) => result.id.startsWith('c')).every((result) => !result.hidden)).toBe(true);
    for (const result of results) {
      if (result.hidden) expect(result.id).toBe('x');
    }
  });

  it('lets earlier requests take their places first', () => {
    const base: Box = { left: 380, top: 290, width: 40, height: 18 };
    const [vertex, aux] = placeLabels(CANVAS, 1, [
      { kind: 'point', id: 'vertex', base },
      { kind: 'point', id: 'aux', base },
    ]);
    expect(vertex.offset).not.toEqual(aux.offset);
    // The first one has its best candidate: a small step away from the middle of the canvas.
    expect(Math.hypot(...vertex.offset)).toBeLessThan(Math.hypot(...aux.offset));
  });
});

describe('the offsets of a length label', () => {
  const canvas = { width: 800, height: 600 };

  it("lie across the line, outwards first, and clear it by the label's own extent", () => {
    // A horizontal line in the upper half: across is vertical, outwards is up.
    const offsets = measureOffsets(canvas, [300, 100], [500, 100], { width: 40, height: 18 }, 1);
    expect(offsets).toHaveLength(4);
    const [first, second] = offsets;
    expect(first[0]).toBeCloseTo(0, 9);
    expect(first[1]).toBeLessThan(0);
    expect(second[1]).toBeGreaterThan(0);
    // Half the chip's height and a margin: the chip's edge clears the line.
    expect(Math.abs(first[1])).toBeCloseTo(9 + 5, 9);
  });

  it('step aside by most of the width across a vertical line', () => {
    const [first] = measureOffsets(canvas, [700, 100], [700, 300], { width: 40, height: 18 }, 1);
    expect(Math.abs(first[0])).toBeCloseTo(20 + 5, 9);
    expect(first[0]).toBeGreaterThan(0);
  });

  it('has no across for a line pointing at the viewer, nor for an unmeasured canvas', () => {
    expect(measureOffsets(canvas, [100, 100], [100.2, 100.2], { width: 40, height: 18 }, 1)).toEqual([]);
    expect(measureOffsets({ width: 0, height: 0 }, [0, 0], [10, 10], { width: 40, height: 18 }, 1)).toEqual([]);
  });

  it('grow with the drawing size', () => {
    const small = measureOffsets(canvas, [300, 100], [500, 100], { width: 40, height: 18 }, 1);
    const large = measureOffsets(canvas, [300, 100], [500, 100], { width: 40, height: 18 }, 2);
    expect(Math.abs(large[0][1])).toBeGreaterThan(Math.abs(small[0][1]));
  });
});
