// @vitest-environment happy-dom

/**
 * What the “Construction” column's overview shows on the first screen.
 *
 * The overview is what a teacher reads before anything else, so it carries only what the
 * board in front of them has: the figure, the constructions that exist, and the document's
 * length unit as one quiet row. The tools belong to the rail beside the column, and an
 * empty board is told how to open an object's menu instead of being shown a second copy
 * of those tools. In presentation nothing that could never be used is drawn at all.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { resolveBodies } from '../model/bodies';
import { resolveCircles } from '../model/circles';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import { resolveScene } from '../model/scene';
import { resolveSections } from '../model/sections';
import type { MeasureScale } from '../math/dimension';
import { FigurePanel } from './FigurePanel';
import { resolvePolyhedra } from '../model/polyhedra';

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.replaceChildren();
});

/** The panel as `App` feeds it: every derived input computed from the state alone. */
async function renderOverview(
  state: AppState,
  { authoringDisabled = false, dispatched = [] as Action[], selected = [] as unknown[] } = {},
): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  if (root) act(() => root!.unmount());
  container?.remove();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const resolved = resolveScene(state.scene);
  const geometry = computeFigure(state.scene, resolved);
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
        edges={topologyEdgeKeys(geometry.faces)}
        selections={[]}
        onSelect={(selection) => selected.push(selection)}
        onHover={() => undefined}
        route="overview"
        onRoute={() => undefined}
        brand={null}
        authoringDisabled={authoringDisabled}
        dispatch={(action) => dispatched.push(action)}
      />,
    );
  });
  const overview = container.querySelector<HTMLElement>('[data-figure-route="overview"]');
  expect(overview).not.toBeNull();
  return overview!;
}

function withScale(scale: MeasureScale): AppState {
  return reducer(createInitialState(), { type: 'set-scale', scale });
}

function buttonNames(host: HTMLElement): string[] {
  return [...host.querySelectorAll<HTMLButtonElement>('button')].map((button) => (button.textContent ?? '').trim());
}

function counters(host: HTMLElement): string[] {
  return [...host.querySelectorAll('.object-counts span')].map((node) => (node.textContent ?? '').trim());
}

/** Presses the "?" of the length unit and returns the row's text with its explanation open. */
async function unitTextWithExplanation(host: HTMLElement): Promise<string> {
  const toggle = host.querySelector<HTMLButtonElement>('.overview-unit .explain-toggle');
  expect(toggle, 'the unit has a "?" for its explanation').not.toBeNull();
  expect(toggle!.getAttribute('aria-expanded')).toBe('false');
  await act(async () => toggle!.click());
  expect(toggle!.getAttribute('aria-expanded')).toBe('true');
  return host.querySelector('.overview-unit')?.textContent ?? '';
}

function unitSelect(host: HTMLElement): HTMLSelectElement | null {
  return host.querySelector<HTMLSelectElement>('select[aria-label="Единица длины"]');
}

function vertexIds(state: AppState): string[] {
  return state.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
}

describe('“Construction” overview on a clean board', () => {
  it('lists no counters when nothing is constructed, and says how to open an object menu', async () => {
    const overview = await renderOverview(createInitialState());
    expect(overview.querySelector('.object-counts')).toBeNull();
    const text = overview.textContent ?? '';
    expect(text).toContain('Пока ничего не построено');
    expect(text).toContain('правая кнопка мыши');
    expect(text).toContain('долгое нажатие пальцем');
    expect(text).toContain('клавиша Menu');
  });

  it('keeps the tools in the rail: no quick-start card and no second copy of its buttons', async () => {
    const overview = await renderOverview(createInitialState());
    expect(overview.textContent).not.toContain('Быстрый старт');
    const names = buttonNames(overview);
    expect(names).not.toContain('Поставить точку');
    expect(names).not.toContain('Построить отрезок');
    expect(names).toEqual(expect.arrayContaining(['Изменить', '+ Добавить', 'Все объекты']));
  });

  it('ends with the length unit as a row, not as a card or a named region', async () => {
    const overview = await renderOverview(createInitialState());
    const select = unitSelect(overview);
    expect(select).not.toBeNull();
    expect(select!.value).toBe('plain');
    // Last in the column, outside every card.
    expect(overview.lastElementChild?.classList.contains('overview-unit')).toBe(true);
    expect(select!.closest('.overview-card')).toBeNull();
    // Only the figure and the scene remain cards; the unit has no heading or eyebrow.
    expect(overview.querySelectorAll('.overview-card')).toHaveLength(2);
    expect(overview.textContent).not.toContain('Величина размеров');
    // “Unitless” needs no advert: Help explains the choice.
    expect(overview.querySelector('.overview-unit .hint')).toBeNull();
  });

  it('changes the document scale from that row', async () => {
    const dispatched: Action[] = [];
    const overview = await renderOverview(createInitialState(), { dispatched });
    const select = unitSelect(overview)!;
    await act(async () => {
      select.value = 'unit:cm';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(dispatched).toContainEqual({ type: 'set-scale', scale: unitScale('cm') });
  });

  it('explains a chosen unit and the scale a on request, from the row\'s "?"', async () => {
    const cm = await renderOverview(withScale(unitScale('cm')));
    // Closed by default: the explanation is read on request, the unit itself is not.
    expect(cm.querySelector('.overview-unit')?.textContent).not.toContain('Ответ получит см');
    expect(await unitTextWithExplanation(cm)).toContain('Ответ получит см');
    const symbol = await renderOverview(withScale(SYMBOL_SCALE));
    expect(await unitTextWithExplanation(symbol)).toContain('коэффициенты при a');
  });

  it('has no "?" for a document without a unit: there is nothing to explain', async () => {
    const overview = await renderOverview(createInitialState());
    expect(overview.querySelector('.overview-unit .explain-toggle')).toBeNull();
  });
});

describe('“Construction” overview counters', () => {
  it('shows only the kinds the scene has', async () => {
    const [a, b, , , , , c] = vertexIds(createInitialState());
    const withPoint = reducer(createInitialState(), { type: 'add-derived-point', def: { kind: 'midpoint', a, b } });
    expect(counters(await renderOverview(withPoint))).toEqual(['точки: 1']);

    const withSegment = reducer(withPoint, { type: 'add-segment', a, b: c });
    expect(counters(await renderOverview(withSegment))).toEqual(['отрезки: 1', 'точки: 1']);
    // Something is built, so the empty-board hint gives way to the ordinary one.
    expect((await renderOverview(withSegment)).textContent).not.toContain('Пока ничего не построено');
  });

  it('keeps the description of the list behind a "?" once something is built, and the empty-board instruction on screen', async () => {
    const empty = await renderOverview(createInitialState());
    // The empty board's instruction is the only place that says where an object's menu comes
    // from, so it is never folded; there is nothing yet to explain behind a "?".
    expect(empty.querySelector('#objects-overview-heading')?.parentElement?.querySelector('.explain-toggle')).toBeNull();

    const [a, b] = vertexIds(createInitialState());
    const built = await renderOverview(reducer(createInitialState(), { type: 'add-derived-point', def: { kind: 'midpoint', a, b } }));
    const description = 'Выберите объект на чертеже или откройте список';
    expect(built.textContent).not.toContain(description);
    const toggle = built.querySelector<HTMLButtonElement>('#objects-overview-heading + .explain-toggle');
    expect(toggle).not.toBeNull();
    expect(toggle!.getAttribute('aria-label')).toBe('Пояснение: Объекты и построения');
    await act(async () => toggle!.click());
    expect(built.textContent).toContain(description);
    expect(document.getElementById(toggle!.getAttribute('aria-controls')!)?.textContent).toContain(description);
  });
});

describe('“Construction” overview in presentation', () => {
  it('draws no editing entry at all rather than disabled ones', async () => {
    const overview = await renderOverview(withScale(unitScale('cm')), { authoringDisabled: true });
    const names = buttonNames(overview);
    expect(names).not.toContain('Изменить');
    expect(names).not.toContain('+ Добавить');
    expect(names).toContain('Все объекты');
    expect(overview.querySelectorAll('select, input, textarea')).toHaveLength(0);
    expect(overview.querySelectorAll('button:disabled')).toHaveLength(0);
    expect(overview.textContent).toContain('доступны только для просмотра');
    // The guided tour finds the overview by this mark whatever the mode.
    expect(overview.getAttribute('data-practice-target')).toBe('select-edge');
  });

  it('keeps the way to a vertex a figure warning names, because opening it is inspection', async () => {
    const cube = createInitialState();
    const vertex = cube.scene.points.find((point) => point.name === 'C1');
    expect(vertex).toBeDefined();
    let moved = cube;
    for (const axis of ['x', 'y', 'z'] as const) {
      moved = reducer(moved, { type: 'set-point-coord', id: vertex!.id, axis, value: '2' });
    }
    const selected: unknown[] = [];
    const overview = await renderOverview(moved, { authoringDisabled: true, selected });
    const open = [...overview.querySelectorAll('button')].find((button) => button.textContent?.startsWith('Открыть'));
    expect(open).toBeDefined();
    expect(open!.disabled).toBe(false);
    expect(overview.querySelectorAll('button:disabled')).toHaveLength(0);
    await act(async () => open!.click());
    expect(selected).toEqual([{ kind: 'point', id: vertex!.id }]);
  });

  it('states the unit as text, and states nothing for a document without one', async () => {
    const cm = await renderOverview(withScale(unitScale('cm')), { authoringDisabled: true });
    expect(cm.querySelector('.overview-unit')?.textContent).toBe('Единица длины: см');

    const symbol = await renderOverview(withScale(SYMBOL_SCALE), { authoringDisabled: true });
    expect(symbol.querySelector('.overview-unit')?.textContent).toContain('Единица длины: масштаб a');
    // What the numbers on the board mean is news to the class too: one press away.
    expect(await unitTextWithExplanation(symbol)).toContain('коэффициенты при a');

    const plain = await renderOverview(withScale(PLAIN_SCALE), { authoringDisabled: true });
    expect(plain.querySelector('.overview-unit')).toBeNull();
    expect(plain.textContent).not.toContain('Единица длины');
  });
});
