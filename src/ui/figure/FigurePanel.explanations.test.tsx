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
import { createInitialState, type Action, type AppState } from '../../app/store';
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
});

async function renderFaceInspector(
  state: AppState,
  taughtAction?: string,
  kind: 'face' | 'point' | 'edge' = 'face',
  dispatched: Action[] = [],
): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const resolved = resolveScene(state.scene);
  const geometry = computeFigure(state.scene, resolved);
  const face = geometry.faces[0];
  await act(async () => {
    root!.render(
      <FigurePanel
        state={state}
        taughtAction={taughtAction}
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
        selections={[
          kind === 'point'
            ? { kind: 'point', id: state.scene.points[0].id }
            : kind === 'edge'
              ? { kind: 'edge', pointIds: [face.ids[0], face.ids[1]], key: [face.ids[0], face.ids[1]].sort().join('|') }
              : { kind: 'face', ids: [...face.ids] },
        ]}
        onSelect={() => undefined}
        onHover={() => undefined}
        route="overview"
        onRoute={() => undefined}
        dispatch={(action) => dispatched.push(action)}
      />,
    );
  });
  const inspector = container.querySelector<HTMLElement>('[data-figure-route="inspector"]');
  expect(inspector).not.toBeNull();
  return inspector!;
}

describe('a face inspector', () => {
  it('keeps the sentence about the object behind the "?" of its header, and what an action does behind the "?" of its group', async () => {
    const inspector = await renderFaceInspector(createInitialState());
    const note = 'Выбранная грань подсвечена на всех видимых чертежах.';
    const action = 'Повернуть фигуру, как её рисуют в учебнике';
    expect(inspector.textContent).not.toContain(note);
    expect(inspector.textContent).not.toContain(action);

    // The header's own "?", named after the object, holds only the sentence about the object.
    const header = inspector.querySelector<HTMLButtonElement>('.context-panel__head .explain-toggle');
    expect(header).not.toBeNull();
    expect(header!.getAttribute('aria-label')).toMatch(/^Пояснение: Грань /);
    expect(header!.getAttribute('aria-expanded')).toBe('false');
    await act(async () => header!.click());
    expect(header!.getAttribute('aria-expanded')).toBe('true');
    expect(inspector.textContent).toContain(note);
    expect(inspector.textContent).not.toContain(action);
    await act(async () => header!.click());
    expect(inspector.textContent).not.toContain(note);

    // Each section of the actions has its own: «Показать» lists «<label> — <what it does>».
    const show = inspector.querySelector<HTMLElement>('[data-action-group="view"]');
    expect(show, 'the face has a «Показать» section').not.toBeNull();
    expect(show!.querySelector('.action-group__title')?.textContent).toBe('Показать');
    const toggle = show!.querySelector<HTMLButtonElement>('.explain-toggle');
    expect(toggle).not.toBeNull();
    expect(toggle!.getAttribute('aria-expanded')).toBe('false');
    await act(async () => toggle!.click());
    expect(toggle!.getAttribute('aria-expanded')).toBe('true');
    const line = [...show!.querySelectorAll('li')].find((item) => item.textContent?.includes(action));
    expect(line?.textContent).toContain('Сделать эту грань передней —');
    await act(async () => toggle!.click());
    expect(inspector.textContent).not.toContain(action);
  });

  it('opens the mathematical group requested by the guided lesson', async () => {
    const inspector = await renderFaceInspector(createInitialState(), 'reflect-plane');
    const group = inspector.querySelector('[data-action-group="points"]')!.closest('.panel-disclosure')!;
    expect(group.querySelector('button')!.getAttribute('aria-expanded')).toBe('true');
    expect(group.querySelector('[data-practice-target="reflect-plane"]')).not.toBeNull();
  });

  it('keeps mathematical groups before a closed appearance summary', async () => {
    const inspector = await renderFaceInspector(createInitialState());
    const order = [...inspector.querySelectorAll('[data-action-group]')].map((node) => node.getAttribute('data-action-group'));
    expect(order[0]).toBe('construct');
    expect(order.indexOf('view')).toBeGreaterThan(order.indexOf('points'));
    for (const toggle of inspector.querySelectorAll('.action-list .panel-disclosure > button')) {
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
    }
    const appearance = inspector.querySelector('.object-appearance');
    expect(appearance?.getAttribute('aria-label')).toBe('Оформление и видимость');
    expect(appearance?.querySelector('h4')).toBeNull();
    expect(inspector.querySelector('[data-action-group="construct"] h4')).toBeNull();
    expect(appearance?.querySelector('.segment-colors')).not.toBeNull();
    expect(appearance?.querySelector('.object-appearance__toggle')?.getAttribute('aria-expanded')).toBe('false');
    expect(appearance?.querySelector('.segment-colors')?.closest('[hidden]')).not.toBeNull();
    expect(appearance?.querySelector('.object-appearance__swatch')).not.toBeNull();
    expect(appearance?.querySelector('.object-appearance__summary')?.textContent).toContain('обычный');
    expect(appearance?.querySelector('.segment-color[aria-pressed="true"]')).not.toBeNull();
  });

  it('keeps point editing before the directly available three-point section without duplicating the action', async () => {
    const inspector = await renderFaceInspector(createInitialState(), undefined, 'point');
    const section = inspector.querySelector('[data-practice-target="section-points"]');
    expect(section).not.toBeNull();
    expect(section?.closest('[data-action-group]')?.getAttribute('data-action-group')).toBe('construct');
    expect(section?.closest('.panel-disclosure')).toBeNull();
    expect(inspector.querySelectorAll('[data-practice-target="section-points"]')).toHaveLength(1);
    const name = inspector.querySelector('input');
    expect(name!.compareDocumentPosition(section!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opens edge appearance and invokes the shared thickness command', async () => {
    const dispatched: Action[] = [];
    const inspector = await renderFaceInspector(createInitialState(), undefined, 'edge', dispatched);
    const appearance = inspector.querySelector('.object-appearance');
    await act(async () => appearance!.querySelector<HTMLButtonElement>('.object-appearance__toggle')!.click());
    expect(appearance?.querySelector('.segment-colors')).not.toBeNull();
    const thickness = appearance?.querySelector<HTMLButtonElement>('[data-practice-target="bold"]');
    expect(thickness).not.toBeNull();
    expect(thickness?.closest('[hidden]')).toBeNull();
    const palette = appearance!.querySelector('.segment-colors')!;
    const continuation = appearance!.querySelector('[data-practice-target="extend"]')!;
    expect(palette.compareDocumentPosition(thickness!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(thickness!.compareDocumentPosition(continuation) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The direction of a vector is a construction on the line: it stands in the group of lines, not under the appearance.
    expect(appearance!.querySelector('.vector-choice')).toBeNull();
    const lines = [...inspector.querySelectorAll('.panel-disclosure')].find((node) => node.textContent?.startsWith('Прямые и отрезки'));
    expect(lines?.querySelector('.vector-choice')).not.toBeNull();
    await act(async () => thickness!.click());
    expect(dispatched).toContainEqual(expect.objectContaining({ type: 'toggle-edge-bold' }));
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
