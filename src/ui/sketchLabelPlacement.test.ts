import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import {
  sketchDisplayBounds,
  sketchPlacedTextAnchor,
  sketchPlacedTextBounds,
  sketchTextBounds,
} from './sketchGeometry';

describe('shared placed-text geometry', () => {
  it('uses model-space offsets and the same conservative glyph rectangle', () => {
    expect(sketchPlacedTextAnchor([2, 3], { offset: [-4, 5] })).toEqual([-2, 8]);
    expect(sketchPlacedTextBounds([2, 3], 'ABC', 0.6, 'middle', { offset: [-4, 5] }))
      .toEqual(sketchTextBounds([-2, 8], 'ABC', 0.6, 'middle'));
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
});
