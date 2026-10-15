// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type AppState } from '../../app/store';
import { emptySketch } from '../../model/sketch';
import type { Sketch } from '../../model/types';
import { SketchInspector } from './SketchInspector';

const sketch: Sketch = {
  ...emptySketch(),
  points: [{ id: 'point', name: 'A', x: 0, y: 0 }],
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('SketchInspector numeric edit sessions', () => {
  it('keeps label-offset Undo visits separate after the inspector really remounts', async () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const base = createInitialState();
    let current: AppState = { ...base, scene: { ...base.scene, sketch } };
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);

    const renderSelection = async (selected: boolean): Promise<void> => {
      await act(async () => {
        root.render(
          <SketchInspector
            sketch={current.scene.sketch}
            selection={selected ? { kind: 'point', id: 'point' } : null}
            onSelect={() => undefined}
            brand={null}
            dispatch={(action) => {
              current = reducer(current, action);
            }}
          />,
        );
      });
    };
    const editX = async (value: string): Promise<void> => {
      const input = document.querySelector<HTMLInputElement>('[aria-label="Смещение X"]');
      expect(input).not.toBeNull();
      await act(async () => {
        input!.focus();
        const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (!nativeSetter) throw new Error('input value setter unavailable');
        nativeSetter.call(input, value);
        input!.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
      });
      await act(async () => input!.blur());
    };

    try {
      await renderSelection(true);
      await editX('1');
      await renderSelection(false);
      await renderSelection(true);
      await editX('2');

      expect(current.scene.sketch.points[0].labelPlacement?.offset).toEqual([2, 0]);
      expect(current.history.past).toHaveLength(2);
      const undone = reducer(current, { type: 'undo' });
      expect(undone.scene.sketch.points[0].labelPlacement?.offset).toEqual([1, 0]);
    } finally {
      await act(async () => root.unmount());
      Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
    }
  });
});
