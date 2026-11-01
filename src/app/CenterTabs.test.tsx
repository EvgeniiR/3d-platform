// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { createInitialState, type CenterView } from './store';
import { CenterTabs } from './CenterTabs';
import type { SceneController } from '../ui/ScenePanel';

describe('direct figure framing', () => {
  it('fits the visible 3D scene once in solo and paired drawings, and offers no camera action on flat-only drawings', async () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const fitView = vi.fn();
    try {
      for (const [centerView, withFigure] of [
        ['figure', true],
        ['net', true],
        ['projection', true],
        ['sketch', true],
        ['net', false],
        ['projection', false],
        ['sketch', false],
      ] as [CenterView, boolean][]) {
        const state = createInitialState();
        await act(async () =>
          root.render(
            <CenterTabs
              headerRef={{ current: null }}
              state={{ ...state, presentation: { ...state.presentation, centerView } }}
              dispatch={() => undefined}
              practice={false}
              withFigure={withFigure}
              sceneNotesEditing={false}
              onToggleNotes={() => undefined}
              dashedAvailable
              closeViewMenu={false}
              controller={{ current: { fitView } as unknown as SceneController }}
              onPreset={() => undefined}
            />,
          ),
        );
        const fits = [...host.querySelectorAll<HTMLButtonElement>('button')].filter((button) => button.textContent === 'Вписать фигуру');
        expect(fits).toHaveLength(withFigure ? 1 : 0);
        if (withFigure) {
          fitView.mockClear();
          await act(async () => fits[0].click());
          expect(fitView).toHaveBeenCalledOnce();
        }
      }
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });
});
