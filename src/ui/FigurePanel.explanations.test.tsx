// @vitest-environment happy-dom

/**
 * What an object's inspector says about its actions, and when.
 *
 * An action's hint is either the reason it is unavailable — always on screen — or a
 * description of what it does, which waits behind the "?" in the inspector's header. The
 * actions themselves are drawn as one quiet list, not as a column of outlined buttons.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, type Action, type AppState } from '../app/store';
import { resolveBodies } from '../model/bodies';
import { resolveCircles } from '../model/circles';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import { resolvePolyhedra } from '../model/polyhedra';
import { resolveScene } from '../model/scene';
import { resolveSections } from '../model/sections';
import { FigurePanel } from './FigurePanel';

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.replaceChildren();
});

async function renderFaceInspector(state: AppState): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const resolved = resolveScene(state.scene);
  const geometry = computeFigure(state.scene, resolved);
  const face = geometry.faces[0];
  const dispatched: Action[] = [];
  await act(async () => {
    root!.render(
      <FigurePanel
        state={state}
        resolved={resolved}
        circles={resolveCircles(state.scene, resolved)}
        polyhedra={resolvePolyhedra(state.scene, resolved)}
        sections={resolveSections(state.scene, resolved, geometry.faces)}
        bodies={resolveBodies(state.scene, resolved)}
        figureAnalysis={geometry.analysis}
        faces={geometry.faces}
        projectionBase={null}
        sceneShown
        edges={topologyEdgeKeys(geometry.faces)}
        selections={[{ kind: 'face', ids: [...face.ids] }]}
        onSelect={() => undefined}
        onHover={() => undefined}
        route="overview"
        onRoute={() => undefined}
        brand={null}
        dispatch={(action) => dispatched.push(action)}
      />,
    );
  });
  const inspector = container.querySelector<HTMLElement>('[data-figure-route="inspector"]');
  expect(inspector).not.toBeNull();
  return inspector!;
}

describe('a face inspector', () => {
  it('keeps what an action does behind one "?" in its header and opens it by a press', async () => {
    const inspector = await renderFaceInspector(createInitialState());
    const note = 'Выбранная грань подсвечена на всех видимых чертежах.';
    const action = 'Повернуть фигуру, как её рисуют в учебнике';
    expect(inspector.textContent).not.toContain(note);
    expect(inspector.textContent).not.toContain(action);

    // One toggle for the whole inspector, in its header, named after the object.
    const toggles = inspector.querySelectorAll<HTMLButtonElement>('.explain-toggle');
    expect(toggles).toHaveLength(1);
    const toggle = toggles[0];
    expect(toggle.closest('.context-panel__head')).not.toBeNull();
    expect(toggle.getAttribute('aria-label')).toMatch(/^Пояснение: Грань /);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(inspector.textContent).toContain(note);
    expect(inspector.textContent).toContain(action);

    await act(async () => toggle.click());
    expect(inspector.textContent).not.toContain(note);
    expect(inspector.textContent).not.toContain(action);
  });

  it('draws the actions as one quiet list: ghost rows, no outlined button per action', async () => {
    const inspector = await renderFaceInspector(createInitialState());
    const list = inspector.querySelector('.action-list');
    expect(list).not.toBeNull();
    const rows = [...list!.querySelectorAll<HTMLButtonElement>('.object-action-entry > .btn')];
    expect(rows.length).toBeGreaterThan(2);
    for (const row of rows) {
      // A row that carries no emphasis of its own is a ghost button; the object's one leading
      // action may be the primary, and nothing in the list is an ordinary outlined button.
      expect(row.className, row.textContent ?? '').not.toContain('btn--default');
    }
    expect(list!.querySelectorAll('.btn--primary').length).toBeLessThanOrEqual(1);
  });
});
