// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../../app/store';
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

async function render(
  state: AppState,
  {
    dispatch = (_action: Action): void => undefined,
    route = 'overview' as 'overview' | 'editor',
    onRoute = (_route: string): void => undefined,
  } = {},
): Promise<void> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  container?.remove();
  container = document.createElement('div');
  container.className = 'column__scroll';
  document.body.append(container);
  root = createRoot(container);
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
        selections={[]}
        onSelect={() => undefined}
        onHover={() => undefined}
        route={route}
        onRoute={onRoute}
        dispatch={dispatch}
      />,
    ),
  );
}

const withTemplate = (id: string): AppState => reducer(createInitialState(), { type: 'set-template', id });
const card = (): HTMLElement | null => container!.querySelector<HTMLElement>('.coordinate-card');
const field = (label: string): HTMLInputElement => container!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;

async function type(input: HTMLInputElement, value: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const press = async (button: Element | null | undefined): Promise<void> => {
  await act(async () => {
    (button as HTMLButtonElement).click();
  });
};

describe('the first screen of the coordinate lesson', () => {
  it('shows the point card for the coordinate system, titled by the entry', async () => {
    await render(withTemplate('coordinate-system'));
    expect(card()).not.toBeNull();
    expect(container!.querySelector('.figure-summary h3')!.textContent).toBe('Система координат');
    expect(card()!.querySelector('.btn--primary')!.textContent).toBe('Отметить точку');
  });

  it.each(['empty', 'cube'])('does not show it for %s', async (id) => {
    await render(withTemplate(id));
    expect(card()).toBeNull();
  });

  it('adds a point by the typed coordinates, named by the next free letter, and has the store reveal it', async () => {
    const dispatched: Action[] = [];
    await render(withTemplate('coordinate-system'), { dispatch: (action) => dispatched.push(action) });
    expect(field('Имя точки').value).toBe('M');
    await type(field('x'), '3');
    await type(field('y'), '4');
    await type(field('z'), '5');
    await press(card()!.querySelector('.btn--primary'));
    expect(dispatched).toEqual([{ type: 'add-derived-point', def: { kind: 'coords', x: '3', y: '4', z: '5' }, name: 'M', reveal: true }]);
  });

  it('turns the press into a selected aux point of the scene', () => {
    const state = reducer(withTemplate('coordinate-system'), {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '3', y: '4', z: '5' },
      name: 'M',
      reveal: true,
    });
    expect(state.scene.points).toMatchObject([{ name: 'M', role: 'aux', def: { kind: 'coords', x: '3', y: '4', z: '5' } }]);
    expect(state.created).toEqual({ kind: 'point', id: state.scene.points[0].id });
  });

  it('refuses an empty or unreadable coordinate in words and dispatches nothing', async () => {
    const dispatched: Action[] = [];
    await render(withTemplate('coordinate-system'), { dispatch: (action) => dispatched.push(action) });
    await type(field('x'), '3');
    await type(field('z'), '2+');
    await press(card()!.querySelector('.btn--primary'));
    expect(dispatched).toEqual([]);
    expect(card()!.querySelectorAll('.field__error').length).toBe(2);
    expect(card()!.textContent).toContain('Введите число или выражение.');
  });

  it('leads the editor back to the overview after the entry is chosen there', async () => {
    const routes: string[] = [];
    const dispatched: Action[] = [];
    await render(createInitialState(), {
      route: 'editor',
      dispatch: (action) => dispatched.push(action),
      onRoute: (route) => routes.push(route),
    });
    const select = container!.querySelector<HTMLSelectElement>('select[aria-label="Заготовка фигуры"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(select, 'coordinate-system');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(dispatched).toContainEqual({ type: 'set-template', id: 'coordinate-system' });
    expect(routes).toEqual(['overview']);
  });
});

describe('«Показать координатные плоскости» on the overview', () => {
  const shown = (): HTMLElement | null => container!.querySelector<HTMLElement>('[data-testid="show-coordinate-planes"]');

  it('is on the overview of a scene without a polyhedron where the axes are drawn, as a full-size press', async () => {
    const dispatched: Action[] = [];
    await render(withTemplate('coordinate-system'), { dispatch: (action) => dispatched.push(action) });
    const button = shown()!.querySelector('button')!;
    expect(button.textContent).toBe('Показать координатные плоскости');
    expect(button.disabled).toBe(false);
    await press(button);
    expect(dispatched).toEqual([{ type: 'add-coordinate-planes' }]);
  });

  it('is not on the overview of a polyhedron, nor where the axes are hidden', async () => {
    await render(createInitialState());
    expect(shown()).toBeNull();
    await render(reducer(withTemplate('coordinate-system'), { type: 'set-flag', key: 'axes', value: false }));
    expect(shown()).toBeNull();
  });

  it('is disabled with its reason in words once all three planes stand', async () => {
    const built = reducer(withTemplate('coordinate-system'), { type: 'add-coordinate-planes' });
    await render(built);
    expect(shown()!.querySelector('button')!.disabled).toBe(true);
    expect(shown()!.textContent).toContain('Все три координатные плоскости уже построены.');
  });
});
