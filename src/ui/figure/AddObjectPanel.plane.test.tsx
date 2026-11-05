// @vitest-environment happy-dom
import { act, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type AppState } from '../../app/store';
import { resolveScene } from '../../model/resolveScene';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { resolveBodies } from '../../model/bodies';
import { resolveCircles } from '../../model/circles';
import { resolvePolyhedra } from '../../model/polyhedra';
import { resolveSections } from '../../model/sections';
import { SPACE_TARGET } from '../../model/types';
import { AddObjectPanel } from './AddObjectPanel';

/**
 * «Добавить построение» in a scene without a polyhedron or a body: nothing is cut there, so the route that
 * builds a section builds a plane in space, in plane words, through the planners of the actions on the drawing.
 */

let root: Root | null = null;
let host: HTMLElement | null = null;
let current: AppState;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
});

async function render(initial: AppState): Promise<void> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  function Panel() {
    const [state, dispatch] = useReducer(reducer, initial);
    current = state;
    const resolved = resolveScene(state.scene);
    const figure = computeFigure(state.scene, resolved);
    return (
      <AddObjectPanel
        state={state}
        dispatch={dispatch}
        resolved={resolved}
        faces={figure.faces}
        circles={resolveCircles(state.scene, resolved)}
        bodies={resolveBodies(state.scene, resolved)}
        polyhedra={resolvePolyhedra(state.scene, resolved)}
        sections={resolveSections(state.scene, resolved, figure.faces)}
        figureAnalysis={figure.analysis}
        edges={topologyEdgeKeys(figure.faces)}
        projectionBase={null}
        selections={[]}
        onSelect={() => undefined}
        onHover={() => undefined}
        route="add"
        onRoute={() => undefined}
      />
    );
  }
  await act(async () => root!.render(<Panel />));
}

function emptyWithPoints(): AppState {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'empty' });
  for (const [name, x, y, z] of [
    ['K', '0', '0', '0'],
    ['L', '4', '0', '0'],
    ['M', '0', '4', '0'],
  ]) {
    state = reducer(state, { type: 'add-derived-point', def: { kind: 'coords', x, y, z }, name });
  }
  return state;
}

const select = (label: string): HTMLSelectElement => host!.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
const optionTexts = (label: string): string[] => [...select(label).options].map((option) => option.textContent ?? '');
const button = (text: string): HTMLButtonElement | undefined => [...host!.querySelectorAll('button')].find((item) => item.textContent === text);

async function choose(label: string, value: string): Promise<void> {
  await act(async () => {
    const field = select(label);
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('the plane route of «Добавить построение» in a scene with nothing to cut', () => {
  it('offers «Плоскость» instead of «Сечение»', async () => {
    await render(emptyWithPoints());
    const choice = host!.querySelector('[data-add-choice="section"]')!;
    expect(choice.textContent).toContain('Плоскость');
    expect(choice.textContent).not.toContain('Сечение');
  });

  it('keeps «Сечение» where there is a polyhedron', async () => {
    await render(createInitialState());
    expect(host!.querySelector('[data-add-choice="section"]')!.textContent).toContain('Сечение');
  });

  it('speaks of the plane, shows no body and no way that cannot work, and builds a plane in space', async () => {
    const state = emptyWithPoints();
    await render(state);
    await act(async () => host!.querySelector<HTMLButtonElement>('[data-add-choice="section"]')!.click());
    expect(host!.textContent).not.toContain('Что сечём');
    expect(host!.textContent).not.toContain('секущ');
    // A plane parallel to a plane waits for a plane to be built.
    expect(optionTexts('Как задана плоскость')).toEqual(['Через три точки', 'Через 2 точки ∥ прямой', 'Через точку ∥ двум прямым']);
    expect(button('Построить плоскость')?.disabled).toBe(true);
    const ids = state.scene.points.map((point) => point.id);
    await choose('1-я точка плоскости', ids[0]);
    await choose('2-я точка плоскости', ids[1]);
    await choose('3-я точка плоскости', ids[2]);
    expect(host!.querySelector('[data-testid="section-refusal"]')).toBeNull();
    await act(async () => button('Построить плоскость')!.click());
    expect(current.scene.sections).toHaveLength(1);
    expect(current.scene.sections[0]).toMatchObject({ target: SPACE_TARGET, name: 'α' });
    // The same plane again is said so in words, not built twice.
    await choose('1-я точка плоскости', ids[0]);
    await choose('2-я точка плоскости', ids[1]);
    await choose('3-я точка плоскости', ids[2]);
    expect(host!.querySelector('[data-testid="section-refusal"]')?.textContent).toBe('Такая плоскость уже построена.');
    expect(button('Построить плоскость')?.disabled).toBe(true);
    // Now there is a plane to be parallel to.
    expect(optionTexts('Как задана плоскость')).toContain('Через точку ∥ плоскости');
  });

  it('builds the missing coordinate planes from the same form, and then says there is nothing left to build', async () => {
    await render(reducer(createInitialState(), { type: 'set-template', id: 'empty' }));
    await act(async () => host!.querySelector<HTMLButtonElement>('[data-add-choice="section"]')!.click());
    const show = (): HTMLButtonElement => button('Показать координатные плоскости')!;
    expect(show().disabled).toBe(false);
    await act(async () => show().click());
    expect(current.scene.sections.map((section) => section.form)).toEqual(['coordinate-xy', 'coordinate-yz', 'coordinate-zx']);
    expect(show().disabled).toBe(true);
    expect(host!.textContent).toContain('Все три координатные плоскости уже построены.');
  });

  it('is not offered where a polyhedron is the thing cut', async () => {
    await render(createInitialState());
    await act(async () => host!.querySelector<HTMLButtonElement>('[data-add-choice="section"]')!.click());
    expect(button('Показать координатные плоскости')).toBeUndefined();
  });
});
