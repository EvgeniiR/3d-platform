// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../../app/store';
import { setAppLocale } from '../../i18n/locale';
import { resolveBodies } from '../../model/bodies';
import { resolveCircles } from '../../model/circles';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { resolvePolyhedra } from '../../model/polyhedra';
import { resolveScene } from '../../model/resolveScene';
import { resolveSections } from '../../model/sections';
import { FigurePanel } from './FigurePanel';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  setAppLocale('ru');
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
});

async function renderPanel(
  state: AppState,
  route: 'editor' | 'overview' | 'add' = 'editor',
  dispatched: Action[] = [],
  selectedPointId?: string,
): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (!host) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }
  const resolved = resolveScene(state.scene);
  const geometry = computeFigure(state.scene, resolved);
  await act(async () =>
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
        edges={topologyEdgeKeys(geometry.faces)}
        selections={selectedPointId ? [{ kind: 'point', id: selectedPointId }] : []}
        onSelect={() => undefined}
        onHover={() => undefined}
        route={route}
        onRoute={() => undefined}
        dispatch={(action) => dispatched.push(action)}
      />,
    ),
  );
  return host!;
}

function selectByLabel(panel: HTMLElement, label: string): HTMLSelectElement {
  const found = panel.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
  expect(found, label).not.toBeNull();
  return found!;
}

async function choose(select: HTMLSelectElement, optionText: string): Promise<void> {
  const option = [...select.options].find((node) => node.textContent === optionText);
  expect(option, optionText).toBeDefined();
  await act(async () => {
    select.value = option!.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function openSolidForm(state: AppState, dispatched: Action[]): Promise<HTMLElement> {
  const panel = await renderPanel(state, 'add', dispatched);
  const another = [...panel.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === 'Другое построение');
  if (another) await act(async () => another.click());
  const bodyTab = [...panel.querySelectorAll<HTMLButtonElement>('.construction-choice')].find(
    (node) => node.querySelector('strong')?.textContent === 'Тело',
  );
  await act(async () => bodyTab!.click());
  return panel;
}

const buildButton = (panel: HTMLElement): HTMLButtonElement =>
  [...panel.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === 'Построить тело')!;

describe('"Add construction" → "Solid": a cube or a cuboid on a face', () => {
  const faceOptions = (panel: HTMLElement): string[] =>
    [...selectByLabel(panel, 'Основание').options].map((node) => node.textContent ?? '').filter((text) => text.startsWith('грань '));

  it('offers only square faces for a cube, and only rectangular ones for a cuboid', async () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    for (const [key, value] of [
      ['a', '2'],
      ['b', '3'],
      ['c', '5'],
    ] as const)
      state = reducer(state, { type: 'set-template-param', key, value });
    const panel = await openSolidForm(state, []);
    await choose(selectByLabel(panel, 'Вид тела'), 'куб');
    expect(faceOptions(panel)).toEqual([]);
    await choose(selectByLabel(panel, 'Вид тела'), 'прямоугольный параллелепипед');
    expect(faceOptions(panel)).toHaveLength(6);
    const cube = await openSolidForm(createInitialState(), []);
    await choose(selectByLabel(cube, 'Вид тела'), 'куб');
    expect(faceOptions(cube)).toHaveLength(6);
  });

  it('keeps the button disabled while the planner refuses, shows why, and dispatches add-box when it agrees', async () => {
    const dispatched: Action[] = [];
    const panel = await openSolidForm(createInitialState(), dispatched);
    await choose(selectByLabel(panel, 'Вид тела'), 'куб');
    expect(buildButton(panel).disabled).toBe(true);
    await choose(selectByLabel(panel, 'Основание'), 'грань A₁B₁C₁D₁');
    await choose(selectByLabel(panel, 'Сторона'), 'наружу от фигуры');
    expect(buildButton(panel).disabled).toBe(false);
    await act(async () => buildButton(panel).click());
    const added = dispatched.filter((action) => action.type === 'add-box');
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ request: { shape: 'cube' } });
  });

  it('disables an entirely coincident cube and explains the refusal before construction', async () => {
    const dispatched: Action[] = [];
    const panel = await openSolidForm(createInitialState(), dispatched);
    await choose(selectByLabel(panel, 'Вид тела'), 'куб');
    await choose(selectByLabel(panel, 'Основание'), 'грань ABCD');
    await choose(selectByLabel(panel, 'Сторона'), 'внутрь фигуры');
    expect(buildButton(panel).disabled).toBe(true);
    expect(panel.textContent).toContain('Все грани нового тела совпадают с гранями основной фигуры.');
    await act(async () => buildButton(panel).click());
    expect(dispatched.some((action) => action.type === 'add-box')).toBe(false);
    await choose(selectByLabel(panel, 'Сторона'), 'наружу от фигуры');
    expect(buildButton(panel).disabled).toBe(false);
    expect(panel.textContent).not.toContain('Все грани нового тела совпадают');
  });

  it('marks a cuboid height that is not positive and keeps the button off', async () => {
    const panel = await openSolidForm(createInitialState(), []);
    await choose(selectByLabel(panel, 'Вид тела'), 'прямоугольный параллелепипед');
    await choose(selectByLabel(panel, 'Основание'), 'грань A₁B₁C₁D₁');
    await choose(selectByLabel(panel, 'Сторона'), 'наружу от фигуры');
    const height = panel.querySelector<HTMLInputElement>('input[aria-label="Высота параллелепипеда"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(height, '0');
      height.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '0' }));
    });
    expect(buildButton(panel).disabled).toBe(true);
    expect(height.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(height.getAttribute('aria-describedby')!)?.textContent).toBeTruthy();
  });
});
