// @vitest-environment happy-dom
import { act, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { createInitialState, reducer, type AppState } from '../../app/store';
import { resolveScene } from '../../model/resolveScene';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { resolveBodies } from '../../model/bodies';
import { resolveCircles } from '../../model/circles';
import { resolvePolyhedra } from '../../model/polyhedra';
import { resolveSections } from '../../model/sections';
import { AddObjectPanel } from './AddObjectPanel';

it('names an Add midpoint in place and retains the next draft through explicit inspection', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const inspect = vi.fn(),
    route = vi.fn();
  let current: AppState;
  function Panel() {
    const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
    current = state;
    const resolved = resolveScene(state.scene),
      figure = computeFigure(state.scene, resolved);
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
        onSelect={inspect}
        onHover={() => undefined}
        route="add"
        onRoute={route}
      />
    );
  }
  const choose = async (label: string, value: string) =>
    act(async () => {
      const select = host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  try {
    await act(async () => root.render(<Panel />));
    await act(async () => host.querySelector<HTMLButtonElement>('[data-add-choice=point]')!.click());
    await choose('Способ задания точки', 'midpoint');
    await choose('Первая точка', 'A');
    await choose('Вторая точка', 'B');
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Добавить точку')!.click(),
    );
    expect(current!.scene.points.find((point) => point.id === 'M')?.def).toEqual({ kind: 'midpoint', a: 'A', b: 'B' });
    expect(host.querySelector('.created-object-notice')?.textContent).toContain('Точка M');
    expect(host.querySelector<HTMLSelectElement>('select[aria-label="Способ задания точки"]')?.value).toBe('midpoint');
    expect(inspect).not.toHaveBeenCalled();
    expect(route).not.toHaveBeenCalled();
    await choose('Первая точка', 'C');
    await act(async () => host.querySelector<HTMLButtonElement>('.created-object-notice button')!.click());
    expect(inspect).toHaveBeenCalledWith({ kind: 'point', id: 'M' });
    // The inspection callback is the parent's only route handoff; the mounted Add draft survives it.
    expect(host.querySelector<HTMLSelectElement>('select[aria-label="Первая точка"]')?.value).toBe('C');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
