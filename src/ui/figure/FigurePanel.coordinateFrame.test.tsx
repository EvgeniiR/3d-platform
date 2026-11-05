// @vitest-environment happy-dom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { SPACE_TARGET } from '../../model/types';
import { createInitialState, reducer, type Action, type AppState } from '../../app/store';
import type { SceneObjectSelection } from '../../app/selection';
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
  selection: SceneObjectSelection,
  dispatch: (action: Action) => void = () => undefined,
): Promise<void> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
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
        selections={[selection]}
        onSelect={() => undefined}
        onHover={() => undefined}
        route="overview"
        onRoute={() => undefined}
        dispatch={dispatch}
      />,
    ),
  );
}

const withAxes = (state: AppState, axes: boolean): AppState => ({
  ...state,
  presentation: { ...state.presentation, flags: { ...state.presentation.flags, axes } },
});

/** A figureless scene with M(3; -2; 5) and the point P = 2 on the axis Ox. */
function lesson(axes = true): { state: AppState; m: string; p: string } {
  const state = withAxes(
    reducer(
      reducer(reducer(createInitialState(), { type: 'set-template', id: 'empty' }), {
        type: 'add-derived-point',
        def: { kind: 'coords', x: '3', y: '-2', z: '5' },
        name: 'M',
      }),
      { type: 'add-derived-point', def: { kind: 'on-line', axis: 'x', t: '2' }, name: 'P' },
    ),
    axes,
  );
  const id = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
  return { state, m: id('M'), p: id('P') };
}

const coordinateGroup = (): HTMLElement | null => {
  const heading = [...container!.querySelectorAll<HTMLButtonElement>('.panel-disclosure > button')].find((button) =>
    button.textContent?.includes('Система координат'),
  );
  return heading?.closest<HTMLElement>('.panel-disclosure') ?? null;
};

describe('the coordinate frame in the inspector', () => {
  it('opens the group of projections by default in a scene without a figure whose axes are drawn', async () => {
    const { state, m } = lesson(true);
    await render(state, { kind: 'point', id: m });
    const group = coordinateGroup();
    expect(group).not.toBeNull();
    expect(group!.querySelector('button')!.getAttribute('aria-expanded')).toBe('true');
    // The box, the radius vector, the six projections, the three parallel planes (there is no polyhedron) and, with a second
    // point in the scene, the box on a diagonal to it.
    expect(group!.querySelectorAll('[data-action-group="coordinates"] button')).toHaveLength(12);
  });

  it('keeps the group closed on a cube and with the axes hidden, but still lists it', async () => {
    const cube = createInitialState();
    await render(withAxes(cube, true), { kind: 'point', id: cube.scene.points[0].id });
    expect(coordinateGroup()?.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
    act(() => root!.unmount());
    container!.remove();
    const { state, m } = lesson(false);
    await render(state, { kind: 'point', id: m });
    expect(coordinateGroup()?.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('edits the coordinate of a point on an axis in a field named for it', async () => {
    const { state, p } = lesson();
    const dispatched: Action[] = [];
    await render(state, { kind: 'point', id: p }, (action) => dispatched.push(action));
    const field = container!.querySelector<HTMLInputElement>('input[aria-label^="Абсцисса"]');
    expect(field).not.toBeNull();
    expect(field!.value).toBe('2');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(field, '5/2');
      field!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(dispatched).toContainEqual({ type: 'set-point-param', id: p, key: 't', value: '5/2' });
  });

  it('titles an axis, names its kind and says where its display is switched', async () => {
    const { state } = lesson();
    await render(state, { kind: 'axis', axis: 'x' });
    expect(container!.querySelector('.context-panel__head')!.textContent).toContain('Ось Ox');
    expect(container!.textContent).toContain('ось абсцисс');
    expect(container!.textContent).toContain('показ включается в меню «Вид»');
    // Nothing to hide or delete: the axis is part of the frame.
    expect(container!.querySelector('.action-removals')).toBeNull();
  });

  it('offers a drawn segment the choice between a solid and a dashed line', async () => {
    const { state, m } = lesson();
    const built = reducer(state, { type: 'project-onto-frame', point: m, onto: { kind: 'plane', plane: 'xy' } });
    const segment = built.scene.segments[0];
    await render(built, { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] });
    const labels = [...container!.querySelectorAll('button')].map((button) => button.textContent);
    expect(labels).toContain('Сплошная');
    expect(labels).toContain('Пунктирная');
  });
});

describe('the group of plane actions in the inspector', () => {
  const titles = (): string[] => [...container!.querySelectorAll('.panel-disclosure > button')].map((button) => button.textContent ?? '');

  it('is titled «Плоскости» where there is no figure to cut, and keeps «Сечения» on a polyhedron', async () => {
    const { state } = lesson();
    const planeState = reducer(state, { type: 'add-section', plane: { refs: [], form: 'coordinate-xy' }, target: SPACE_TARGET });
    await render(planeState, { kind: 'section', id: planeState.scene.sections[0].id });
    expect(titles().some((title) => title.includes('Плоскости'))).toBe(true);
    expect(titles().some((title) => title.includes('Сечения'))).toBe(false);
    // The plane named for the frame has no letter to change.
    expect(container!.querySelector('input[aria-label^="Буква плоскости"]')).toBeNull();
    expect(container!.querySelector('.context-panel__head')!.textContent).toContain('Oxy');
    act(() => root!.unmount());
    container!.remove();
    const cube = createInitialState();
    const withSection = reducer(cube, {
      type: 'add-section',
      plane: { refs: [cube.scene.points[0].id, cube.scene.points[1].id, cube.scene.points[2].id] },
    });
    await render(withSection, { kind: 'point', id: withSection.scene.points[0].id });
    expect(titles().some((title) => title.includes('Сечения'))).toBe(true);
  });
});

describe('the folded appearance of a drawn segment', () => {
  const summary = (): string => container!.querySelector('.object-appearance__summary')?.textContent ?? '';

  it('says the line is dashed, and says nothing extra for a solid one', async () => {
    const { state, m, p } = lesson(true);
    const drawn = reducer(state, { type: 'add-segment', a: m, b: p });
    const segment = drawn.scene.segments[0];
    const selection: SceneObjectSelection = { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] };
    await render(drawn, selection);
    expect(summary()).not.toContain('Пунктирная');
    expect(summary()).toContain('Обычная линия');
    act(() => root!.unmount());
    container!.remove();
    const dashed = reducer(drawn, { type: 'toggle-segment-dashed', id: segment.id });
    await render(dashed, selection);
    expect(summary()).toContain('Обычная линия · Пунктирная');
  });
});

describe('the projections and the parallel planes as rows of short buttons', () => {
  const rows = (): HTMLElement[] => [...container!.querySelectorAll<HTMLElement>('.action-row')];
  const buttonsOf = (row: HTMLElement): HTMLButtonElement[] => [...row.querySelectorAll<HTMLButtonElement>('button')];

  it('stands in the group as «Проекция на плоскость», «Проекция на ось» and «Плоскость через точку параллельно», three buttons each, below the full-width entries', async () => {
    const { state, m } = lesson(true);
    await render(state, { kind: 'point', id: m });
    const group = coordinateGroup()!;
    expect(rows()).toHaveLength(3);
    const [plane, axis, parallel] = rows();
    expect(plane.getAttribute('aria-label')).toBe('Проекция на плоскость');
    expect(axis.getAttribute('aria-label')).toBe('Проекция на ось');
    expect(buttonsOf(plane).map((button) => button.textContent)).toEqual(['Oxy', 'Oyz', 'Ozx']);
    expect(buttonsOf(axis).map((button) => button.textContent)).toEqual(['Ox', 'Oy', 'Oz']);
    // Each short button keeps the full phrase for a screen reader and for the tests.
    expect(buttonsOf(plane).map((button) => button.getAttribute('aria-label'))).toEqual([
      'Построить проекцию на плоскость Oxy',
      'Построить проекцию на плоскость Oyz',
      'Построить проекцию на плоскость Ozx',
    ]);
    expect(buttonsOf(axis).map((button) => button.getAttribute('aria-label'))).toEqual([
      'Построить проекцию на ось Ox',
      'Построить проекцию на ось Oy',
      'Построить проекцию на ось Oz',
    ]);
    expect(parallel.getAttribute('aria-label')).toBe('Плоскость через точку параллельно');
    expect(buttonsOf(parallel).map((button) => button.textContent)).toEqual(['Oxy', 'Oyz', 'Ozx']);
    expect(buttonsOf(parallel).map((button) => button.getAttribute('aria-label'))).toEqual([
      'Построить плоскость через точку M параллельно Oxy',
      'Построить плоскость через точку M параллельно Oyz',
      'Построить плоскость через точку M параллельно Ozx',
    ]);
    // The box and the radius vector stay full-width entries above the rows.
    const entries = [...group.querySelectorAll<HTMLElement>('.object-action-entry > button')].map((button) => button.textContent);
    expect(entries.some((text) => text?.startsWith('Достроить прямоугольный параллелепипед'))).toBe(true);
    expect(entries.some((text) => text?.startsWith('Разложить радиус-вектор'))).toBe(true);
    expect(entries.some((text) => text?.startsWith('Построить проекцию'))).toBe(false);
  });

  it('gives each short button the classes and the wrapper of a regular action button, so it looks like one', async () => {
    const { state, m } = lesson(true);
    await render(state, { kind: 'point', id: m });
    const regular = [...container!.querySelectorAll<HTMLButtonElement>('.action-list .object-action-entry > button')].find((button) =>
      button.textContent?.startsWith('Разложить радиус-вектор'),
    )!;
    const classesOf = (button: Element): string[] => [...button.classList].filter((name) => !name.startsWith('is-')).sort();
    for (const row of rows()) {
      for (const button of buttonsOf(row)) {
        expect(classesOf(button)).toEqual(classesOf(regular));
        expect(button.parentElement?.classList.contains('object-action-entry')).toBe(true);
        expect(button.closest('.action-list')).not.toBeNull();
      }
    }
  });

  it('is laid out as a grid of three equal columns under its label, in the stylesheet the app loads', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf-8');
    const rule = (selector: string): string => {
      const start = css.indexOf(`\n${selector} {`);
      expect(start, selector).toBeGreaterThan(-1);
      return css.slice(start, css.indexOf('}', start));
    };
    expect(rule('.action-row__buttons')).toMatch(/display:\s*grid/);
    expect(rule('.action-row__buttons')).toMatch(/grid-template-columns:\s*repeat\(3,\s*1fr\)/);
    expect(rule('.action-row')).toMatch(/flex-direction:\s*column/);
    // `.action-list .btn` sets the width, the alignment and the minimum height of every inspector button; the row only recentres the short names.
    expect(rule('.action-list .action-row__buttons .btn')).toMatch(/justify-content:\s*center/);
  });

  it('presses build the projection, and a disabled button gives its reason under the row without hover', async () => {
    const { state, m } = lesson(true);
    const actions: Action[] = [];
    await render(state, { kind: 'point', id: m }, (action) => actions.push(action));
    act(() => buttonsOf(rows()[0])[0].click());
    expect(actions).toEqual([{ type: 'project-onto-frame', point: m, onto: { kind: 'plane', plane: 'xy' } }]);

    const built = reducer(state, actions[0]);
    act(() => root!.unmount());
    container!.remove();
    await render(built, { kind: 'point', id: m });
    const [plane, axis] = rows();
    expect(buttonsOf(plane).map((button) => button.disabled)).toEqual([true, false, false]);
    expect(buttonsOf(axis).some((button) => button.disabled)).toBe(false);
    const reasons = [...plane.querySelectorAll('.action-row__reasons li')].map((item) => item.textContent);
    expect(reasons).toEqual(['Oxy — Эта точка уже построена: M₄']);
    expect(axis.querySelector('.action-row__reasons')).toBeNull();
  });

  it('lists the reasons of several disabled buttons compactly, one line each', async () => {
    const { state, m } = lesson(true);
    const built = ['xy', 'yz'].reduce<AppState>(
      (current, plane) => reducer(current, { type: 'project-onto-frame', point: m, onto: { kind: 'plane', plane: plane as 'xy' | 'yz' } }),
      state,
    );
    await render(built, { kind: 'point', id: m });
    const reasons = [...rows()[0].querySelectorAll('.action-row__reasons li')].map((item) => item.textContent);
    expect(reasons).toEqual(['Oxy — Эта точка уже построена: M₄', 'Oyz — Эта точка уже построена: M₅']);
  });
});
