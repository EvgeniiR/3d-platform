import { describe, expect, it } from 'vitest';
import { emptySketch } from '../../model/sketch';
import {
  lineCaptionAnchor,
  sketchBlobLabelAnchor,
  sketchDisplayBounds,
  sketchPlacedTextAnchor,
  sketchPlacedTextBounds,
  sketchRectsIntersect,
  sketchTextBounds,
  sketchTextTargetContains,
  sketchVisibleLineSegments,
} from './sketchGeometry';
import { angleMark } from './sketchAngle';

describe('shared placed-text geometry', () => {
  it('uses model-space offsets and the same conservative glyph rectangle', () => {
    expect(sketchPlacedTextAnchor([2, 3], { offset: [-4, 5] })).toEqual([-2, 8]);
    expect(sketchPlacedTextBounds([2, 3], 'ABC', 0.6, 'middle', { offset: [-4, 5] })).toEqual(
      sketchTextBounds([-2, 8], 'ABC', 0.6, 'middle'),
    );
    expect(sketchPlacedTextBounds([2, 3], 'ABC', 0.6, 'middle', { hidden: true })).toBeNull();
  });

  it('includes the actual offset in fit and excludes hidden point names', () => {
    const moved = sketchDisplayBounds({
      ...emptySketch(),
      points: [{ id: 'a', name: 'A long name', x: 0, y: 0, labelPlacement: { offset: [100, 50] } }],
    })!;
    expect(moved.maxX).toBeGreaterThan(100);
    expect(moved.maxY).toBeGreaterThan(49);

    const hidden = sketchDisplayBounds({
      ...emptySketch(),
      points: [{ id: 'a', name: 'A long name', x: 0, y: 0, labelPlacement: { offset: [100, 50], hidden: true } }],
    })!;
    expect(hidden.maxX).toBeLessThan(1);
    expect(hidden.maxY).toBeLessThan(1);
  });

  it('keeps the far edge of wide point, line, angle and plane labels in one hit/marquee/fit contract', () => {
    const wide = 'WWWWWWWWШШШШШШШШ';
    const sketch = {
      ...emptySketch(),
      points: [
        { id: 'v', name: wide, x: -12, y: 0, labelPlacement: { offset: [-3, 5] as [number, number] } },
        { id: 'a', name: 'A', x: 0, y: 0 },
        { id: 'b', name: 'B', x: 0, y: 8 },
      ],
      lines: [
        {
          id: 'line',
          a: 'v',
          b: 'a',
          dashed: false,
          equalMarks: 0 as const,
          parallelMarks: 0 as const,
          caption: wide,
          labelPlacement: { offset: [2, -4] as [number, number] },
        },
      ],
      blobs: [
        {
          id: 'blob',
          label: wide,
          path: [
            [8, -2],
            [16, -2],
            [16, 4],
            [8, 4],
          ] as [number, number][],
          labelPlacement: { offset: [4, 6] as [number, number] },
        },
      ],
      angles: [
        {
          id: 'angle',
          vertex: 'a',
          a: 'v',
          b: 'b',
          label: wide,
          square: false,
          arcs: 1 as const,
          labelPlacement: { offset: [-2, 7] as [number, number] },
        },
      ],
    };
    const visibleLines = sketchVisibleLineSegments(sketch);
    const mark = angleMark([0, 0], [-12, 0], [0, 8], 0.6 * 1.1, { arcs: 1, square: false })!;
    const owners = [
      sketchPlacedTextBounds([-12 + 0.18, 0 + 0.18], wide, 0.6, 'start', sketch.points[0].labelPlacement),
      sketchPlacedTextBounds(lineCaptionAnchor([-12, 0], [0, 0]), wide, 0.6 * 0.9, 'middle', sketch.lines[0].labelPlacement),
      sketchPlacedTextBounds(mark.labelAt, wide, 0.6 * 0.9, 'middle', sketch.angles[0].labelPlacement),
      sketchPlacedTextBounds(
        sketchBlobLabelAnchor(sketch.blobs[0].path, visibleLines, 0.6 * 0.9),
        wide,
        0.6 * 1.5,
        'middle',
        sketch.blobs[0].labelPlacement,
      ),
    ].filter((bounds): bounds is NonNullable<typeof bounds> => bounds !== null);
    expect(owners).toHaveLength(4);
    const display = sketchDisplayBounds(sketch)!;
    for (const bounds of owners) {
      const farEdge: [number, number] = [bounds.maxX, (bounds.minY + bounds.maxY) / 2];
      expect(sketchTextTargetContains(farEdge, bounds, 0)).toBe(true);
      expect(
        sketchRectsIntersect(bounds, {
          minX: bounds.maxX - 0.005,
          minY: farEdge[1] - 0.005,
          maxX: bounds.maxX + 0.005,
          maxY: farEdge[1] + 0.005,
        }),
      ).toBe(true);
      expect(bounds.minX).toBeGreaterThanOrEqual(display.minX);
      expect(bounds.maxX).toBeLessThanOrEqual(display.maxX);
      expect(bounds.minY).toBeGreaterThanOrEqual(display.minY);
      expect(bounds.maxY).toBeLessThanOrEqual(display.maxY);
    }
  });
});
