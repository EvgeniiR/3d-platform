// @vitest-environment happy-dom

/**
 * What the “Construction” column's overview shows on the first screen.
 *
 * The overview is what a teacher reads before anything else, so it carries only what the
 * board in front of them has: the figure, the constructions that exist, and the document's
 * length unit as one quiet row. The tools belong to the rail beside the column, and an
 * empty board is told how to select an object instead of being shown a second copy
 * of those tools.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type Action, type AppState } from '../../app/store';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { resolveBodies } from '../../model/bodies';
import { resolveCircles } from '../../model/circles';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { resolveScene } from '../../model/resolveScene';
import { resolveSections } from '../../model/sections';
import type { MeasureScale } from '../../math/dimension';
import { FigurePanel } from './FigurePanel';
import { resolvePolyhedra } from '../../model/polyhedra';
import { LIBRARY } from '../../tasks/library';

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
  { dispatched = [] as Action[], selected = [] as unknown[], route = 'overview' as 'overview' | 'editor' } = {},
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
        route={route}
        onRoute={() => undefined}
        dispatch={(action) => dispatched.push(action)}
      />,
    );
  });
  const overview = container.querySelector<HTMLElement>(`[data-figure-route="${route}"]`);
  expect(overview).not.toBeNull();
  return overview!;
}

function withScale(scale: MeasureScale): AppState {
  return reducer(createInitialState(), { type: 'set-scale', scale });
}

function buttonNames(host: HTMLElement): string[] {
  return [...host.querySelectorAll<HTMLButtonElement>('button')].map((button) => (button.textContent ?? '').trim());
}

/** The captions of the Objects list: one per kind the scene has, with its count. */
function groupCaptions(host: HTMLElement): string[] {
  return [...host.querySelectorAll('.catalog-group__toggle')].map((node) => (node.textContent ?? '').trim());
}

/** Rows of one group of the list, by the marker the specs and this test share. */
function rowsOf(host: HTMLElement, group: string): number {
  return host.querySelectorAll(`[data-catalog-group="${group}"] .object-row`).length;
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

describe('the figure summary', () => {
  it('names the side count of a regular pyramid instead of opening with a bare number', async () => {
    const overview = await renderOverview(reducer(createInitialState(), { type: 'set-template', id: 'pyramid' }));
    const summary = overview.textContent ?? '';
    // The summary opens with the side count, and it is named: not «Изменить4 · …».
    expect(summary).toContain('сторон в основании4');
    expect(overview.querySelector('.figure-summary__parameters dt')?.textContent).toBe('сторон в основании');
  });
});

describe('the figure card offers inscribed and circumscribed bodies', () => {
  it('lists the sphere and the cylinder on a cube, no cone, and runs a press as one dispatch', async () => {
    const dispatched: Action[] = [];
    const overview = await renderOverview(createInitialState(), { dispatched });
    const disclosure = [...overview.querySelectorAll<HTMLElement>('.panel-disclosure')].find((node) =>
      (node.textContent ?? '').includes('Вписать тело, налить жидкость'),
    );
    expect(disclosure, 'a disclosure on the figure card').toBeDefined();
    const names = buttonNames(disclosure!);
    expect(names).toEqual(expect.arrayContaining(['Вписать шар', 'Описать шар', 'Вписать цилиндр', 'Описать цилиндр']));
    expect(names.some((name) => name.includes('конус'))).toBe(false);

    const press = [...disclosure!.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Вписать шар',
    )!;
    await act(async () => press.click());
    expect(dispatched).toEqual([
      { type: 'construct-related-body', request: { relation: 'inscribed', guest: 'sphere', host: { kind: 'figure' } } },
    ]);
  });

  it('offers the cone on a pyramid', async () => {
    const overview = await renderOverview(reducer(createInitialState(), { type: 'set-template', id: 'pyramid' }));
    expect(buttonNames(overview)).toEqual(expect.arrayContaining(['Вписать конус', 'Описать конус']));
  });
});

describe('“Construction” overview on a clean board', () => {
  it('lists no counters when nothing is constructed, and explains how to reach object actions', async () => {
    const overview = await renderOverview(createInitialState());
    expect(overview.querySelector('.catalog-group__toggle')).toBeNull();
    const text = overview.textContent ?? '';
    expect(text).toContain('Пока ничего не построено');
    expect(text).toContain('выберите точку, ребро или грань на чертеже');
    expect(text).toContain('в этой панели появятся действия');
  });

  it('keeps the tools in the rail: no quick-start card and no second copy of its buttons', async () => {
    const overview = await renderOverview(createInitialState());
    expect(overview.textContent).not.toContain('Быстрый старт');
    const names = buttonNames(overview);
    expect(names).not.toContain('Поставить точку');
    expect(names).not.toContain('Построить отрезок');
    expect(names).toEqual(expect.arrayContaining(['Изменить фигуру', 'Добавить построение']));
  });

  it('shows the shared length unit in the figure summary and edits it beside dimensions', async () => {
    const overview = await renderOverview(createInitialState());
    expect(unitSelect(overview)).toBeNull();
    expect(overview.querySelector('.overview-card__unit')?.textContent).toBe('Без единицы измерения');
    expect(overview.querySelectorAll('.overview-card')).toHaveLength(2);
    const editor = await renderOverview(createInitialState(), { route: 'editor' });
    expect(unitSelect(editor)?.value).toBe('plain');
    expect(unitSelect(editor)?.closest('.figure-parameters')).not.toBeNull();
  });

  it('changes the document scale from that row', async () => {
    const dispatched: Action[] = [];
    const overview = await renderOverview(createInitialState(), { dispatched, route: 'editor' });
    const select = unitSelect(overview)!;
    await act(async () => {
      select.value = 'unit:cm';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(dispatched).toContainEqual({ type: 'set-scale', scale: unitScale('cm') });
  });

  it('explains a chosen unit and the scale a on request, from the row\'s "?"', async () => {
    const cm = await renderOverview(withScale(unitScale('cm')), { route: 'editor' });
    // Closed by default: the explanation is read on request, the unit itself is not.
    expect(cm.querySelector('.overview-unit')?.textContent).not.toContain('Длины в ответе — в см');
    expect(await unitTextWithExplanation(cm)).toContain('Длины в ответе — в см');
    const symbol = await renderOverview(withScale(SYMBOL_SCALE), { route: 'editor' });
    expect(await unitTextWithExplanation(symbol)).toContain('коэффициенты при a');
  });

  it('has no "?" for a document without a unit: there is nothing to explain', async () => {
    const overview = await renderOverview(createInitialState());
    expect(overview.querySelector('.overview-unit .explain-toggle')).toBeNull();
  });
});

describe('“Construction” overview Objects list', () => {
  it('lets the teacher fold constructions before reaching the figure elements without editing the document', async () => {
    const initial = createInitialState();
    const [a, b] = vertexIds(initial);
    const state = reducer(initial, { type: 'add-derived-point', def: { kind: 'midpoint', a, b } });
    const dispatched: Action[] = [];
    const overview = await renderOverview(state, { dispatched });
    const objects = overview.querySelector('#objects-overview-heading')!.closest('section')!;
    expect(objects.nextElementSibling?.classList.contains('figure-elements')).toBe(true);
    const toggle = objects.querySelector<HTMLButtonElement>('.catalog-group__toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await act(async () => toggle.click());
    expect(rowsOf(overview, 'aux')).toBe(0);
    expect(toggle.textContent).toContain('1');
    await act(async () => toggle.click());
    expect(rowsOf(overview, 'aux')).toBe(1);
    expect(dispatched).toEqual([]);
  });

  it('shows only the kinds the scene has, one row per object', async () => {
    const [a, b, , , , , c] = vertexIds(createInitialState());
    const withPoint = reducer(createInitialState(), { type: 'add-derived-point', def: { kind: 'midpoint', a, b } });
    const onePoint = await renderOverview(withPoint);
    expect(groupCaptions(onePoint)).toEqual(['Дополнительные точки1']);
    expect(rowsOf(onePoint, 'aux')).toBe(1);

    const withSegment = reducer(withPoint, { type: 'add-segment', a, b: c });
    const both = await renderOverview(withSegment);
    expect(groupCaptions(both)).toEqual(['Линии1', 'Дополнительные точки1']);
    expect(rowsOf(both, 'drawn')).toBe(1);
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
    const description = 'Выберите объект на чертеже или в списке';
    expect(built.textContent).not.toContain(description);
    const toggle = built.querySelector<HTMLButtonElement>('#objects-overview-heading + .explain-toggle');
    expect(toggle).not.toBeNull();
    expect(toggle!.getAttribute('aria-label')).toBe('Пояснение: Объекты и построения');
    await act(async () => toggle!.click());
    expect(built.textContent).toContain(description);
    expect(document.getElementById(toggle!.getAttribute('aria-controls')!)?.textContent).toContain(description);
  });
});

describe('“Construction” overview and a figure warning', () => {
  it('keeps the way to a vertex a figure warning names, because opening it is inspection', async () => {
    const cube = createInitialState();
    const vertex = cube.scene.points.find((point) => point.name === 'C1');
    expect(vertex).toBeDefined();
    let moved = cube;
    for (const axis of ['x', 'y', 'z'] as const) {
      moved = reducer(moved, { type: 'set-point-coord', id: vertex!.id, axis, value: '2' });
    }
    const selected: unknown[] = [];
    const overview = await renderOverview(moved, { selected });
    const open = [...overview.querySelectorAll('button')].find((button) => button.textContent?.startsWith('Открыть'));
    expect(open).toBeDefined();
    expect(open!.disabled).toBe(false);
    await act(async () => open!.click());
    expect(selected).toEqual([{ kind: 'point', id: vertex!.id }]);
    // The guided tour finds the overview by this mark whatever the mode.
    expect(overview.getAttribute('data-practice-target')).toBe('select-edge');
  });
});

describe('“Construction” overview lists every object once', () => {
  it('has exactly one row per built object, and one per vertex, edge and face under “Figure elements”, for every library task', async () => {
    const kinds = new Set<string>();
    for (const task of LIBRARY) {
      const state = reducer(createInitialState(), { type: 'load-library-task', task });
      const overview = await renderOverview(state);
      const { scene } = state;
      const built = {
        aux: scene.points.filter((point) => point.role === 'aux').length,
        drawn: scene.segments.filter((segment) => segment.kind === 'drawn').length,
        circles: scene.circles.length,
        polyhedra: scene.polyhedra.length,
        sections: scene.sections.length,
        bodies: scene.bodies.length,
      };
      for (const [group, count] of Object.entries(built)) {
        expect(rowsOf(overview, group), `${task.title}: ${group}`).toBe(count);
        if (count > 0) kinds.add(group);
      }
      // The figure's own groups stay out of sight until the disclosure is opened, then fold by group.
      expect(
        overview.querySelectorAll('[data-catalog-group="vertices"], [data-catalog-group="edges"], [data-catalog-group="faces"]'),
        task.title,
      ).toHaveLength(0);
      const disclosure = [...overview.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent === 'Элементы фигуры',
      );
      if (!disclosure) continue;
      await act(async () => disclosure.click());
      for (const toggle of overview.querySelectorAll<HTMLButtonElement>('.catalog-group__toggle')) await act(async () => toggle.click());
      const vertices = scene.points.filter((point) => point.role === 'vertex').length;
      expect(rowsOf(overview, 'vertices'), `${task.title}: vertices`).toBe(vertices);
      const { faces } = computeFigure(scene, resolveScene(scene));
      expect(rowsOf(overview, 'faces'), `${task.title}: faces`).toBe(faces.length);
      expect(rowsOf(overview, 'edges'), `${task.title}: edges`).toBe(topologyEdgeKeys(faces).size);
    }
    // The sweep proves something only if the library really exercises most kinds.
    expect([...kinds].sort()).toEqual(expect.arrayContaining(['aux', 'bodies', 'drawn', 'polyhedra']));
  });

  it('lists a section and a polyhedron on points as one row each', async () => {
    const ids = vertexIds(createInitialState());
    let state = reducer(createInitialState(), { type: 'add-section', plane: { refs: [ids[0], ids[2], ids[5]] } });
    state = reducer(state, { type: 'add-polyhedron', refs: [ids[0], ids[1], ids[2], ids[4]] });
    expect(state.scene.sections).toHaveLength(1);
    expect(state.scene.polyhedra).toHaveLength(1);
    const overview = await renderOverview(state);
    expect(rowsOf(overview, 'sections')).toBe(1);
    expect(rowsOf(overview, 'polyhedra')).toBe(1);
    expect(groupCaptions(overview)).toEqual(['Многогранники1', 'Сечения1']);
  });
});

describe('the overview describes the figure that is built', () => {
  it('never reads the size of a figure that cannot exist — a refused edge stays an error in the editor, not in the summary', async () => {
    const built = createInitialState();
    expect(built.scene.template?.params.a).toBe('4');
    for (const refused of ['-3', '0', '4+', 'abc']) {
      const typed = reducer(built, { type: 'set-template-param', key: 'a', value: refused });
      // The figure kept its last valid size, and the text typed is refused in words.
      expect(typed.templateError, refused).not.toBeNull();
      const overview = await renderOverview(typed);
      const summary = overview.querySelector('.figure-summary__facts')?.textContent ?? '';
      expect(summary, refused).toContain('длина ребра4');
      expect(summary, refused).not.toContain(refused);
      expect(summary, refused).toContain('Грани 6');
      expect(overview.textContent, refused).toContain(typed.templateError!);
    }
  });
});

it('describes a hidden construction forced visible by the statement as drawn and keeps its reason', async () => {
  const withPoint = reducer(createInitialState(), { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const point = withPoint.scene.points.find((point) => point.role === 'aux')!;
  const hidden = reducer(withPoint, { type: 'set-object-hidden', object: { kind: 'point', id: point.id }, hidden: true });
  const named = {
    ...hidden,
    statement: {
      mode: 'scene' as const,
      edited: true,
      nodes: [{ id: 'named-point', kind: 'reference' as const, reference: { kind: 'point' as const, pointId: point.id } }],
    },
  };
  const overview = await renderOverview(named);
  const row = overview.querySelector('[data-testid="point-row"]')!;
  expect(row.textContent).not.toContain('не на чертеже');
  expect(row.textContent).toContain('потому нарисован');
  expect(row.closest('[data-hidden="true"]')).toBeNull();
});
