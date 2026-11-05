import { describe, expect, it } from 'vitest';
import { MARKER_HALF, measureOffsets, placeLabels, type Box, type LabelRequest, type LabelResult } from './labelPlacement';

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

  it('stands a chip with coordinates beside its marker instead of on it, and keeps the coordinates', () => {
    const base = { left: 400, top: 300, width: 78, height: 30 };
    const dot = { left: 431, top: 307, width: 16, height: 16 };
    const [result] = placeLabels(
      CANVAS,
      1,
      [{ kind: 'point', id: 'a', base, beside: true, compactBase: () => ({ ...base, width: 20 }) }],
      [dot],
    );
    expect(result.compact).toBe(false);
    const box = { ...base, left: base.left + result.offset[0], top: base.top + result.offset[1] };
    const clear =
      box.left >= dot.left + dot.width ||
      box.left + box.width <= dot.left ||
      box.top >= dot.top + dot.height ||
      box.top + box.height <= dot.top;
    expect(clear).toBe(true);
  });
});

/**
 * The box of a point and its projections on the frame — nine points, each with a chip of its name and
 * coordinates — seen from every side: the layout a teacher gets with the coordinates shown. The camera is
 * orthographic, turned round the vertical axis and tilted, so the chips crowd and open up in turn.
 */
describe('chips with coordinates round a box seen from every side', () => {
  const SPAN = 4;
  const corners = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z): [number, number, number] => [x * 2, y * 3, z * SPAN])));
  const CHIP = { width: 96, height: 40 };
  const COMPACT = { width: 26, height: 20 };

  function layout(azimuth: number, elevation: number, step: number, scale: number) {
    const a = (azimuth * Math.PI) / 180;
    const e = (elevation * Math.PI) / 180;
    const project = ([x, y, z]: [number, number, number]): [number, number] => {
      const px = x * Math.cos(a) - y * Math.sin(a);
      const depth = x * Math.sin(a) + y * Math.cos(a);
      return [CANVAS.width / 2 + (px - 1) * scale, CANVAS.height / 2 - (z - 2) * scale * Math.cos(e) + depth * scale * Math.sin(e)];
    };
    const markers = corners.map(project);
    const requests: LabelRequest[] = markers.map(([x, y], index) => ({
      kind: 'point',
      id: `p${index}`,
      // The chip sits where the label is anchored: close to its marker, centred a little off it.
      base: { left: x - CHIP.width / 2 + 4, top: y - CHIP.height / 2 - 4, ...CHIP },
      beside: true,
      marker: [x, y],
      compactBase: () => ({ left: x - COMPACT.width / 2 + 4, top: y - COMPACT.height / 2 - 4, ...COMPACT }),
    }));
    const half = MARKER_HALF * step;
    const dots = markers.map(([x, y]): Box => ({ left: x - half, top: y - half, width: 2 * half, height: 2 * half }));
    // A plane letter at a corner of the window, near the first marker's neighbourhood.
    const letter: LabelRequest = {
      kind: 'anchored',
      id: 'plane',
      base: { left: markers[0][0] + 6, top: markers[0][1] - 10, width: 34, height: 22 },
    };
    const small = markers.map(([x, y]): Box => ({ left: x - 8 * step, top: y - 8 * step, width: 16 * step, height: 16 * step }));
    const results = placeLabels(CANVAS, step, [...requests, letter], dots, small);
    return { markers, requests, results, dots, small };
  }

  const overlap = (a: Box, b: Box): boolean =>
    a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

  it('never covers its own marker, names the marker it stands apart from with a line, and keeps the letter of a plane off every marker', () => {
    let apart = 0;
    let compacted = 0;
    for (const step of [1, 1.6]) {
      for (const scale of [40, 70]) {
        for (let azimuth = 0; azimuth < 360; azimuth += 15) {
          for (const elevation of [8, 30, 55, 80]) {
            const { markers, requests, results, dots, small } = layout(azimuth, elevation, step, scale);
            const where = `azimuth ${azimuth}, elevation ${elevation}, step ${step}, scale ${scale}`;
            requests.forEach((request, index) => {
              if (request.kind !== 'point') return;
              const result = results[index];
              const base = result.compact && request.compactBase ? request.compactBase() : request.base;
              const box = placed(base, result);
              // A chip is never on its own marker.
              expect(overlap(box, dots[index]), `chip ${index} on its marker, ${where}`).toBe(false);
              // Standing away from it, it carries the line back; standing beside it, it needs none.
              const gapX = Math.max(box.left - dots[index].left - dots[index].width, dots[index].left - box.left - box.width, 0);
              const gapY = Math.max(box.top - dots[index].top - dots[index].height, dots[index].top - box.top - box.height, 0);
              const gap = Math.hypot(gapX, gapY);
              if (gap > 7 * step + 1e-6) {
                apart += 1;
                expect(result.leader, `chip ${index} stands ${Math.round(gap)} px off with no line, ${where}`).not.toBeNull();
              }
              if (result.compact) compacted += 1;
              expect(markers[index]).toBeDefined();
            });
            // The letter of a plane yields to the points, unless the whole canvas around it is full.
            const letter = placed({ left: markers[0][0] + 6, top: markers[0][1] - 10, width: 34, height: 22 }, results[requests.length]);
            const covered = small.filter((marker) => overlap(letter, marker)).length;
            expect(covered, `the plane letter sits on ${covered} markers, ${where}`).toBe(0);
          }
        }
      }
    }
    // The sweep reaches both the crowded views (a row dropped, a line drawn) and the open ones.
    expect(compacted + apart).toBeGreaterThan(0);
  });

  it('puts every chip clear of every marker that is not its own when the room allows it', () => {
    let crowded = 0;
    for (let azimuth = 0; azimuth < 360; azimuth += 15) {
      const { requests, results, dots } = layout(azimuth, 30, 1, 70);
      requests.forEach((request, index) => {
        if (request.kind !== 'point' || results[index].compact) return;
        const box = placed(request.base, results[index]);
        if (dots.some((dot, other) => other !== index && overlap(box, dot))) crowded += 1;
      });
    }
    expect(crowded).toBe(0);
  });
});

describe('the numbers on the ticks of an axis', () => {
  const tick = (id: string, left: number, top: number): LabelRequest => ({ kind: 'tick', id, base: { left, top, width: 14, height: 14 } });

  it('stand where their ticks put them, or are not written: they never step aside', () => {
    const next = random(11);
    for (let layout = 0; layout < 60; layout += 1) {
      const requests: LabelRequest[] = [];
      for (let i = 0; i < 4 + Math.floor(next() * 8); i += 1) {
        requests.push({ kind: 'point', id: `p${i}`, base: { left: 40 + next() * 700, top: 40 + next() * 500, width: 24, height: 18 } });
      }
      for (let i = 0; i < 10; i += 1) requests.push(tick(`t${i}`, 60 + i * 30 + next() * 8, 300 + next() * 10));
      const results = placeLabels(CANVAS, 1, requests);
      const boxes = new Map(requests.map((request) => [request.id, request.base]));
      for (const result of results) {
        if (!result.id.startsWith('t')) continue;
        if (result.hidden) continue;
        expect(result.offset).toEqual([0, 0]);
        const mine = placed(boxes.get(result.id)!, result);
        for (const other of results) {
          if (other.id === result.id || other.hidden) continue;
          const theirs = placed(boxes.get(other.id)!, other);
          const overlap =
            mine.left < theirs.left + theirs.width &&
            theirs.left < mine.left + mine.width &&
            mine.top < theirs.top + theirs.height &&
            theirs.top < mine.top + mine.height;
          expect(overlap, `${result.id} over ${other.id}`).toBe(false);
        }
      }
    }
  });

  it('yield to a point name on their place and to the marker of a point, and stay when nothing is in the way', () => {
    const free = placeLabels(CANVAS, 1, [tick('t', 100, 300)]);
    expect(free[0].hidden).toBe(false);
    const named = placeLabels(CANVAS, 1, [
      { kind: 'point', id: 'p', base: { left: 98, top: 298, width: 20, height: 18 } },
      tick('t', 100, 300),
    ]);
    expect(named.find((result) => result.id === 't')!.hidden).toBe(true);
    const marked = placeLabels(CANVAS, 1, [tick('t', 100, 300)], [], [{ left: 98, top: 298, width: 18, height: 18 }]);
    expect(marked[0].hidden).toBe(true);
    // A tick off the canvas is not written either.
    expect(placeLabels(CANVAS, 1, [tick('t', 795, 300)])[0].hidden).toBe(true);
  });
});
