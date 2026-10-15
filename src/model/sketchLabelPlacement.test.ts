import { describe, expect, it } from 'vitest';
import { duplicateSketchObjects, emptySketch, moveSketchPoint, setSketchLabelPlacement, sketchLabelPlacement } from './sketch';
import type { Sketch } from './types';

function labelledSketch(): Sketch {
  return {
    ...emptySketch(),
    points: [
      { id: 'a', name: 'A', x: 0, y: 0, labelPlacement: { offset: [1, 2], hidden: true } },
      { id: 'b', name: 'B', x: 3, y: 0 },
      { id: 'c', name: 'C', x: 0, y: 3 },
    ],
    lines: [
      {
        id: 'line',
        a: 'a',
        b: 'b',
        dashed: false,
        equalMarks: 0,
        parallelMarks: 0,
        caption: 'a',
        labelPlacement: { offset: [-2, 0.5] },
      },
    ],
    blobs: [
      {
        id: 'blob',
        label: 'α',
        path: [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ],
        labelPlacement: { offset: [0.25, -0.75], hidden: true },
      },
    ],
    angles: [
      {
        id: 'angle',
        vertex: 'a',
        a: 'b',
        b: 'c',
        label: 'β',
        square: false,
        arcs: 1,
        labelPlacement: { offset: [4, 5] },
      },
    ],
  };
}

describe('anchored sketch label placement', () => {
  it('normalizes defaults, rejects non-finite offsets and is idempotent', () => {
    const initial = labelledSketch();
    const placed = setSketchLabelPlacement(initial, 'point', 'b', { offset: [2, -3], hidden: true });
    expect(sketchLabelPlacement(placed, 'point', 'b')).toEqual({ offset: [2, -3], hidden: true });
    expect(setSketchLabelPlacement(placed, 'point', 'b', { offset: [2, -3], hidden: true })).toBe(placed);
    expect(setSketchLabelPlacement(placed, 'point', 'b', { offset: [Number.NaN, 0] })).toBe(placed);

    const reset = setSketchLabelPlacement(placed, 'point', 'b', { offset: [0, 0] });
    expect(reset.points.find((point) => point.id === 'b')).not.toHaveProperty('labelPlacement');
    expect(setSketchLabelPlacement(reset, 'point', 'b', undefined)).toBe(reset);
    expect(setSketchLabelPlacement(reset, 'point', 'missing', { hidden: true })).toBe(reset);
  });

  it('keeps placement relative to an owner while the owner moves', () => {
    const initial = labelledSketch();
    const moved = moveSketchPoint(initial, 'a', 8, 9);
    expect(moved.points.find((point) => point.id === 'a')?.labelPlacement).toEqual({ offset: [1, 2], hidden: true });
  });

  it.each([
    ['point', 'a'],
    ['line', 'line'],
    ['blob', 'blob'],
    ['angle', 'angle'],
  ] as const)('copies %s placement when the owner is duplicated', (kind, id) => {
    const initial = labelledSketch();
    const duplicated = duplicateSketchObjects(initial, [{ kind, id }]);
    expect(duplicated.refs).toHaveLength(1);
    const copy = duplicated.refs[0];
    expect(copy.kind).toBe(kind);
    expect(sketchLabelPlacement(duplicated.sketch, kind, copy.id)).toEqual(sketchLabelPlacement(initial, kind, id));
    if (kind === 'blob') {
      expect(duplicated.sketch.blobs.find((blob) => blob.id === copy.id)?.label).toBe('α');
    }
  });
});
