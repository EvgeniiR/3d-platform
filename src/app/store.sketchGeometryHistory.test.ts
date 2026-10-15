import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import { createInitialState, reducer } from './store';

function stateWithGeometry() {
  const state = createInitialState();
  return {
    ...state,
    scene: {
      ...state.scene,
      sketch: {
        ...emptySketch(),
        circles: [{ id: 'circle', cx: 0, cy: 0, rx: 1, ry: 1, rotation: 0, style: 'solid' as const }],
        blobs: [
          {
            id: 'blob',
            label: 'α',
            path: [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ] as [number, number][],
          },
        ],
      },
    },
  };
}

describe('sketch numeric geometry undo sessions', () => {
  it('keeps circle fields and separate focus sessions in separate undo steps', () => {
    const initial = stateWithGeometry();
    const width = reducer(initial, {
      type: 'set-sketch-circle-geometry',
      id: 'circle',
      geometry: { cx: 0, cy: 0, rx: 2, ry: 1, rotation: 0 },
      editKey: 'width:1',
    });
    const height = reducer(width, {
      type: 'set-sketch-circle-geometry',
      id: 'circle',
      geometry: { cx: 0, cy: 0, rx: 2, ry: 3, rotation: 0 },
      editKey: 'height:1',
    });
    const widthSecondVisit = reducer(height, {
      type: 'set-sketch-circle-geometry',
      id: 'circle',
      geometry: { cx: 0, cy: 0, rx: 4, ry: 3, rotation: 0 },
      editKey: 'width:2',
    });

    expect(widthSecondVisit.history.past).toHaveLength(initial.history.past.length + 3);
    expect(reducer(widthSecondVisit, { type: 'undo' }).scene.sketch.circles[0]).toMatchObject({ rx: 2, ry: 3 });
  });

  it('keeps plane width and height in separate undo steps', () => {
    const initial = stateWithGeometry();
    const width = reducer(initial, {
      type: 'set-sketch-blob-geometry',
      id: 'blob',
      geometry: { width: 4, height: 2, rotation: 0 },
      editKey: 'width:1',
    });
    const height = reducer(width, {
      type: 'set-sketch-blob-geometry',
      id: 'blob',
      geometry: { width: 4, height: 6, rotation: 0 },
      editKey: 'height:1',
    });

    expect(height.history.past).toHaveLength(initial.history.past.length + 2);
    const undone = reducer(height, { type: 'undo' });
    const ys = undone.scene.sketch.blobs[0].path.map((point) => point[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(2);
  });
});
