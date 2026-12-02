// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer, type AppState } from '../../app/store';
import type { SceneObjectSelections } from '../../app/selection';
import { resolveBodies } from '../../model/bodies';
import { resolveCircles } from '../../model/circles';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { resolvePolyhedra } from '../../model/polyhedra';
import { resolveScene } from '../../model/resolveScene';
import { resolveSections } from '../../model/sections';
import { FigurePanel } from './FigurePanel';

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

async function render(state: AppState, selections: SceneObjectSelections): Promise<void> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (!container) {
    container = document.createElement('div');
    container.className = 'column__scroll';
    document.body.append(container);
    root = createRoot(container);
  }
  const resolved = resolveScene(state.scene);
  const figure = computeFigure(state.scene, resolved);
  await act(async () =>
    root!.render(
      <FigurePanel
        state={state}
        resolved={resolved}
        circles={resolveCircles(state.scene, resolved)}
        polyhedra={resolvePolyhedra(state.scene, resolved)}
        sections={resolveSections(state.scene, resolved, figure.faces)}
        bodies={resolveBodies(state.scene, resolved)}
        figureAnalysis={figure.analysis}
        faces={figure.faces}
        projectionBase={null}
        sceneShown
        edges={topologyEdgeKeys(figure.faces)}
        selections={selections}
        onSelect={() => undefined}
        onHover={() => undefined}
        route="overview"
        onRoute={() => undefined}
        dispatch={() => undefined}
      />,
    ),
  );
}

it('uses one mathematical inspector title and one labelled way back to the figure overview', async () => {
  const state = createInitialState();
  await render(state, [{ kind: 'point', id: state.scene.points[0].id }]);
  expect(container!.querySelectorAll('.context-panel__head strong')).toHaveLength(1);
  expect(container!.querySelector('.figure-identity')).toBeNull();
  const back = [...container!.querySelectorAll<HTMLButtonElement>('.context-panel__head .btn')].find((b) =>
    b.textContent?.includes('Обзор фигуры'),
  );
  expect(back).toBeDefined();
  const choose = container!.querySelector<HTMLButtonElement>('.context-panel__head .popover__button')!;
  expect(choose.textContent).toContain('Другой объект');
  await act(async () => choose.click());
  expect(document.querySelector('.construction-navigator input[type="search"]')).not.toBeNull();
  expect(document.querySelectorAll('.construction-navigator .object-row').length).toBeGreaterThan(0);
});

describe('opening an object inspector from a scrolled catalog', () => {
  for (const multiple of [false, true]) {
    it(`${multiple ? 'multiple objects' : 'one object'} starts at the top, while edits preserve reading position`, async () => {
      const state = createInitialState();
      const [a, b, c] = state.scene.points;
      const selected: SceneObjectSelections = multiple
        ? [
            { kind: 'point', id: a.id },
            { kind: 'point', id: b.id },
          ]
        : [{ kind: 'point', id: a.id }];
      await render(state, []);
      container!.scrollTop = 220;
      const nativeFocus = HTMLElement.prototype.focus;
      const focus = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, options?: FocusOptions) {
        // Reset precedes focus: a sticky title being visible is not enough to reset its column.
        expect(container!.scrollTop).toBe(0);
        nativeFocus.call(this, options);
      });
      await render(state, selected);
      const heading = container!.querySelector<HTMLElement>('.context-panel__head strong')!;
      expect(container!.scrollTop).toBe(0);
      expect(document.activeElement).toBe(heading);
      expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });

      container!.scrollTop = 159;
      await render(reducer(state, { type: 'rename-point', id: a.id, name: 'K' }), selected);
      expect(container!.querySelector('.context-panel__head strong')).toBe(heading);
      expect(container!.scrollTop).toBe(159);
      expect(focus).toHaveBeenCalledTimes(1);

      await render(
        state,
        multiple
          ? [
              { kind: 'point', id: a.id },
              { kind: 'point', id: c.id },
            ]
          : [{ kind: 'point', id: b.id }],
      );
      expect(container!.querySelector('.context-panel__head strong')).not.toBe(heading);
      expect(container!.scrollTop).toBe(0);
      expect(focus).toHaveBeenCalledTimes(2);
    });
  }
});
