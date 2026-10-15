import { describe, expect, it } from 'vitest';
import { pickRadiusPx } from '../../input/gesture';
import {
  addSketchAngle,
  addSketchArea,
  addSketchBlob,
  addSketchCircle,
  addSketchLabel,
  addSketchLine,
  addSketchPoint,
  addSketchStroke,
  emptySketch,
} from '../../model/sketch';
import type { Sketch } from '../../model/types';
import {
  angleAt,
  areaAt,
  blobAt,
  circleAt,
  labelAt,
  lineAt,
  objectAt,
  objectsInRect,
  pointAt,
  prepareSketch,
  strokeAt,
  transformHandleAt,
} from './sketchHits';
import { sketchPlacedTextInkBounds, sketchRectDistance, SKETCH_UNIT } from './sketchGeometry';
import { circleHandleGeometry } from './sketchTransform';
import type { Pt2, SketchPointer, SketchView } from './sketchView';

/**
 * A page shown at `scale` screen pixels per sketch unit, its origin at the screen point
 * (`left`, `top`) and its y axis up, like the SVG after `toSvg`: the mapping the panel supplies,
 * written out so that every decision below is made without a DOM.
 */
function pageView(scale = 20, left = 100, top = 400): SketchView {
  return {
    unitsPerPixel: 1 / scale,
    toModel: ({ clientX, clientY }) => [(clientX - left) / scale, (top - clientY) / scale],
    toScreen: ([x, y]) => [left + x * scale, top - y * scale],
  };
}

const mouse = (view: SketchView, at: Pt2, pointerType = 'mouse'): SketchPointer => {
  const [clientX, clientY] = view.toScreen(at) as Pt2;
  return { clientX, clientY, pointerType };
};

/** The pointer `pixels` screen pixels to the right of a sketch point. */
const beside = (view: SketchView, at: Pt2, pixels: number, pointerType = 'mouse'): SketchPointer => {
  const pointer = mouse(view, at, pointerType);
  return { ...pointer, clientX: pointer.clientX + pixels };
};

function build(): { sketch: Sketch; ids: Record<string, string> } {
  let sketch = emptySketch();
  const ids: Record<string, string> = {};
  const point = (key: string, x: number, y: number): void => {
    const added = addSketchPoint(sketch, x, y);
    sketch = added.sketch;
    ids[key] = added.id;
  };
  point('o', 0, 0);
  point('a', 8, 0);
  point('b', 0, 8);
  const line = addSketchLine(sketch, ids.o, ids.a);
  if (!line) throw new Error('line');
  sketch = line.sketch;
  ids.line = line.id;
  return { sketch, ids };
}

describe('hit testing on the sketch page', () => {
  const view = pageView();

  it('takes a point within the pick radius of its pointer kind and no farther', () => {
    const { sketch, ids } = build();
    const prepared = prepareSketch(sketch);
    for (const pointerType of ['mouse', 'touch']) {
      const radius = pickRadiusPx(pointerType);
      // Away from the name box (up and left of the dot), along the open side.
      const away = (pixels: number): SketchPointer => {
        const pointer = mouse(view, [0, 8], pointerType);
        return { ...pointer, clientY: pointer.clientY - pixels };
      };
      for (let pixels = 0; pixels <= radius; pixels += 2)
        expect(pointAt(prepared, view, away(pixels))?.id, `${pointerType} ${pixels}`).toBe(ids.b);
      expect(pointAt(prepared, view, away(radius + 40))).toBeNull();
    }
  });

  it('takes the point whose name the pointer is on, over a nearer dot', () => {
    let sketch = emptySketch();
    const first = addSketchPoint(sketch, 0, 0);
    const second = addSketchPoint(first.sketch, 1, 1);
    sketch = second.sketch;
    const prepared = prepareSketch(sketch);
    // The second point's name stands up and to the right of it, at (1.3, 1.3) and beyond.
    const pointer = mouse(view, [1.9, 1.5]);
    expect(pointAt(prepared, view, pointer)?.id).toBe(second.id);
  });

  it('finds a line by its stroke across a sweep of positions along and across it', () => {
    const { sketch, ids } = build();
    const prepared = prepareSketch(sketch);
    const radius = pickRadiusPx('mouse');
    for (let along = 1; along <= 7; along += 1) {
      for (let across = -radius + 1; across < radius; across += 3) {
        const pointer = mouse(view, [along, 0]);
        expect(lineAt(prepared, view, { ...pointer, clientY: pointer.clientY + across })?.id, `${along}/${across}`).toBe(ids.line);
      }
      const far = mouse(view, [along, 0]);
      expect(lineAt(prepared, view, { ...far, clientY: far.clientY + radius + 6 })).toBeNull();
    }
  });

  it('selects a short line by its middle: a name wins only where the pointer is on its ink, a dot within its radius', () => {
    // A short line in every direction (the names sit up and to the right of their points, so the
    // letters cover the line in some directions and not in others), on a mouse and on a finger
    // (whose padding of a name is twice as wide), at two zooms.
    let line = 0;
    let letter = 0;
    let dot = 0;
    for (const pointerType of ['mouse', 'touch']) {
      for (const scale of [20, 40]) {
        const zoomed = pageView(scale, 300, 500);
        const radius = pickRadiusPx(pointerType);
        for (let degrees = 0; degrees < 360; degrees += 15) {
          const direction: Pt2 = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
          const length = 1.5 + (degrees % 45) / 15;
          const ends: Pt2[] = [
            [0, 0],
            [direction[0] * length, direction[1] * length],
          ];
          let sketch = emptySketch();
          const first = addSketchPoint(sketch, ends[0][0], ends[0][1]);
          const second = addSketchPoint(first.sketch, ends[1][0], ends[1][1]);
          const added = addSketchLine(second.sketch, first.id, second.id);
          if (!added) throw new Error('line');
          sketch = added.sketch;
          const prepared = prepareSketch(sketch);
          const names = sketch.points.map((point) =>
            sketchPlacedTextInkBounds(
              [point.x + SKETCH_UNIT * 0.3, point.y + SKETCH_UNIT * 0.3],
              point.name,
              SKETCH_UNIT,
              'start',
              undefined,
            )!,
          );
          for (let step = 0; step <= 40; step += 1) {
            const at: Pt2 = [ends[0][0] + ((ends[1][0] - ends[0][0]) * step) / 40, ends[0][1] + ((ends[1][1] - ends[0][1]) * step) / 40];
            const pointer = mouse(zoomed, at, pointerType);
            const pixelsToEnd = ends.map((end) => Math.hypot((at[0] - end[0]) * scale, (at[1] - end[1]) * scale));
            // Exactly on the rim of a dot's radius the answer is a matter of rounding.
            if (pixelsToEnd.some((pixels) => Math.abs(pixels - radius) < 0.5)) continue;
            const onLetter = names.some((box) => sketchRectDistance(at, box) === 0);
            const where = `${pointerType} ${scale}px/unit ${degrees}° step ${step}`;
            const picked = objectAt(prepared, zoomed, pointer);
            if (onLetter) {
              letter += 1;
              expect(picked?.kind, where).toBe('point');
            } else if (pixelsToEnd.some((pixels) => pixels <= radius)) {
              dot += 1;
              expect(picked?.kind, where).toBe('point');
            } else {
              line += 1;
              expect(picked, where).toEqual({ kind: 'line', id: added.id });
            }
          }
        }
      }
    }
    expect(line).toBeGreaterThan(500);
    expect(letter).toBeGreaterThan(100);
    expect(dot).toBeGreaterThan(100);
  });

  it('finds a ray beyond its second end, but not a segment', () => {
    const { sketch, ids } = build();
    expect(lineAt(prepareSketch(sketch), view, mouse(view, [10, 0]))).toBeNull();
    const withRay = addSketchLine(sketch, ids.o, ids.a, 'ray');
    if (!withRay) throw new Error('ray');
    expect(lineAt(prepareSketch(withRay.sketch), view, mouse(view, [10, 0]))?.id).toBe(withRay.id);
  });

  it('takes a circle by its outline, not its inside', () => {
    const base = addSketchCircle(emptySketch(), 0, 0, 6, 4);
    if (!base) throw new Error('circle');
    const prepared = prepareSketch(base.sketch);
    expect(circleAt(prepared, view, mouse(view, [6, 0]))?.id).toBe(base.id);
    expect(circleAt(prepared, view, mouse(view, [0, 4]))?.id).toBe(base.id);
    expect(circleAt(prepared, view, mouse(view, [0, 0]))).toBeNull();
    expect(circleAt(prepared, view, mouse(view, [6, 3]))).toBeNull();
  });

  it('takes a stroke along its path', () => {
    const base = addSketchStroke(emptySketch(), [
      [0, 0],
      [4, 0],
      [8, 3],
    ]);
    if (!base) throw new Error('stroke');
    const prepared = prepareSketch(base.sketch);
    expect(strokeAt(prepared, view, mouse(view, [2, 0]))?.id).toBe(base.id);
    expect(strokeAt(prepared, view, mouse(view, [2, 6]))).toBeNull();
  });

  it('takes the smallest cloud holding the spot, and a label by its text', () => {
    const big = addSketchBlob(emptySketch(), [
      [-10, -10],
      [10, -10],
      [10, 10],
      [-10, 10],
    ]);
    const small = addSketchBlob(big.sketch, [
      [-2, -2],
      [2, -2],
      [2, 2],
      [-2, 2],
    ]);
    const prepared = prepareSketch(small.sketch);
    expect(blobAt(prepared, view, [0, 0])?.id).toBe(small.id);
    expect(blobAt(prepared, view, [8, 8])?.id).toBe(big.id);
    expect(blobAt(prepared, view, [30, 30])).toBeNull();
    const withLabel = addSketchLabel(emptySketch(), 3, 3, 'text');
    expect(labelAt(prepareSketch(withLabel.sketch), view, mouse(view, [3.5, 3.1]))?.id).toBe(withLabel.id);
    expect(labelAt(prepareSketch(withLabel.sketch), view, mouse(view, [-6, -6]))).toBeNull();
  });

  it('takes an area by its inside, the last drawn first', () => {
    const { sketch, ids } = build();
    const area = addSketchArea(sketch, [ids.o, ids.a, ids.b]);
    if (!area) throw new Error('area');
    const prepared = prepareSketch(area.sketch);
    expect(areaAt(prepared, [1, 1])?.id).toBe(area.id);
    expect(areaAt(prepared, [7, 7])).toBeNull();
  });

  it('takes an angle mark by its arc, before the lines it stands on', () => {
    // Open towards the lower left, away from where the points' names are written.
    let sketch = emptySketch();
    const ids: string[] = [];
    for (const [x, y] of [
      [0, 0],
      [-8, 0],
      [0, -8],
    ]) {
      const added = addSketchPoint(sketch, x, y);
      sketch = added.sketch;
      ids.push(added.id);
    }
    sketch = addSketchLine(sketch, ids[0], ids[1])?.sketch ?? sketch;
    sketch = addSketchLine(sketch, ids[0], ids[2])?.sketch ?? sketch;
    const angle = addSketchAngle(sketch, ids[0], ids[1], ids[2]);
    if (!angle) throw new Error('angle');
    const prepared = prepareSketch(angle.sketch);
    // The mark is 1.1 units from the vertex, on the bisector.
    const onArc: Pt2 = [-1.1 * Math.SQRT1_2, -1.1 * Math.SQRT1_2];
    expect(angleAt(prepared, view, mouse(view, onArc))?.id).toBe(angle.id);
    expect(objectAt(prepared, view, mouse(view, onArc))).toEqual({ kind: 'angle', id: angle.id });
    expect(angleAt(prepared, view, mouse(view, [-5, -5]))).toBeNull();
  });

  it('answers with the priority point, angle, line, stroke, circle, text, area, cloud', () => {
    const { sketch, ids } = build();
    const prepared = prepareSketch(sketch);
    expect(objectAt(prepared, view, mouse(view, [0, 0]))).toEqual({ kind: 'point', id: ids.o });
    expect(objectAt(prepared, view, mouse(view, [4, 0]))).toEqual({ kind: 'line', id: ids.line });
    expect(objectAt(prepared, view, mouse(view, [4, 20]))).toBeNull();
  });

  it('does not depend on where the page sits: the same picture at another scale and offset gives the same answers', () => {
    const { sketch, ids } = build();
    const prepared = prepareSketch(sketch);
    for (const other of [pageView(10, 0, 100), pageView(37, 250, 900)]) {
      expect(objectAt(prepared, other, mouse(other, [0, 8]))).toEqual({ kind: 'point', id: ids.b });
      expect(objectAt(prepared, other, mouse(other, [4, 0]))).toEqual({ kind: 'line', id: ids.line });
      expect(pointAt(prepared, other, beside(other, [8, 0], 8 * other.unitsPerPixel + 400))).toBeNull();
    }
  });

  it('finds nothing while the page has no layout', () => {
    const { sketch } = build();
    const prepared = prepareSketch(sketch);
    const dark: SketchView = { unitsPerPixel: 0, toModel: () => null, toScreen: () => null };
    expect(objectAt(prepared, dark, { clientX: 0, clientY: 0, pointerType: 'mouse' })).toBeNull();
  });
});

describe('transform handles', () => {
  const view = pageView();

  it('offers the handles of the one selected circle and nothing for other selections', () => {
    const base = addSketchCircle(emptySketch(), 0, 0, 5, 3);
    if (!base) throw new Error('circle');
    const prepared = prepareSketch(base.sketch);
    const circle = base.sketch.circles[0];
    const gap = 2;
    const handles = circleHandleGeometry(circle, gap);
    const select = [{ kind: 'circle' as const, id: base.id }];
    expect(transformHandleAt(prepared, view, mouse(view, handles.rotate), select, gap)?.kind).toBe('circle-rotate');
    expect(transformHandleAt(prepared, view, mouse(view, handles.x), select, gap)?.kind).toBe('circle-x');
    expect(transformHandleAt(prepared, view, mouse(view, handles.y), select, gap)?.kind).toBe('circle-y');
    expect(transformHandleAt(prepared, view, mouse(view, [1, 1]), select, gap)).toBeNull();
    expect(transformHandleAt(prepared, view, mouse(view, handles.x), [], gap)).toBeNull();
    expect(transformHandleAt(prepared, view, mouse(view, handles.x), [...select, ...select], gap)).toBeNull();
  });
});

describe('marquee selection', () => {
  it('collects what the rectangle touches and leaves the rest', () => {
    const { sketch, ids } = build();
    const prepared = prepareSketch(sketch);
    const near = objectsInRect(prepared, [-1, -1], [4, 1]);
    expect(near).toContainEqual({ kind: 'point', id: ids.o });
    expect(near).toContainEqual({ kind: 'line', id: ids.line });
    expect(near).not.toContainEqual({ kind: 'point', id: ids.a });
    expect(objectsInRect(prepared, [20, 20], [25, 25])).toEqual([]);
  });

  it('is symmetric in the order of its two corners', () => {
    const { sketch } = build();
    const prepared = prepareSketch(sketch);
    expect(objectsInRect(prepared, [4, 1], [-1, -1])).toEqual(objectsInRect(prepared, [-1, -1], [4, 1]));
  });
});
