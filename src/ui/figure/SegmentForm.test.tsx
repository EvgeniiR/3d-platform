// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { createInitialState, reducer, type Action } from '../../app/store';
import { resolveScene } from '../../model/resolveScene';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { resolveBodies } from '../../model/bodies';
import { resolveCircles } from '../../model/circles';
import { resolvePolyhedra } from '../../model/polyhedra';
import { resolveSections } from '../../model/sections';
import { AddObjectPanel } from './AddObjectPanel';

it('retains and repairs stale segment endpoints through deletion, rebuild and invalid definitions, and announces one successful add', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let state = createInitialState();
  const dispatched = vi.fn();
  function Panel() {
    const resolved = resolveScene(state.scene);
    const geometry = computeFigure(state.scene, resolved);
    return (
      <AddObjectPanel
        state={state}
        resolved={resolved}
        circles={resolveCircles(state.scene, resolved)}
        bodies={resolveBodies(state.scene, resolved)}
        polyhedra={resolvePolyhedra(state.scene, resolved)}
        sections={resolveSections(state.scene, resolved, geometry.faces)}
        figureAnalysis={geometry.analysis}
        faces={geometry.faces}
        edges={topologyEdgeKeys(geometry.faces)}
        projectionBase={null}
        selections={[]}
        onSelect={() => undefined}
        onHover={() => undefined}
        route="add"
        onRoute={() => undefined}
        dispatch={(action) => {
          dispatched(action);
          state = reducer(state, action);
          root.render(<Panel />);
        }}
      />
    );
  }
  const render = async () => act(async () => root.render(<Panel />));
  const update = async (action: Action) => {
    state = reducer(state, action);
    await render();
  };
  const field = (index: number) =>
    host.querySelector<HTMLSelectElement>(`select[aria-label="${index === 0 ? 'Первая' : 'Вторая'} точка отрезка"]`)!;
  const choose = async (index: number, value: string) =>
    act(async () => {
      const input = field(index);
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  const submit = () =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Построить отрезок')!;
  try {
    await render();
    await act(async () => host.querySelector<HTMLButtonElement>('[data-add-choice="segment"]')!.click());
    await choose(0, 'A');
    await choose(1, 'C');
    expect(submit().disabled).toBe(false);
    await act(async () => submit().click());
    expect(state.scene.segments).toHaveLength(1);
    expect(state.created).toEqual({ kind: 'segment', id: 's:A|C', pointIds: ['A', 'C'] });
    expect(host.querySelector('.created-object-notice')?.textContent).toContain('AC');
    expect(submit().disabled).toBe(true);
    expect(host.textContent).toContain('Этот отрезок уже есть на чертеже.');
    expect(dispatched.mock.calls.filter(([action]) => action.type === 'add-segment')).toHaveLength(1);
    await update({ type: 'undo' });
    expect(submit().disabled).toBe(false);
    expect(host.querySelector('.created-object-notice')).toBeNull();
    await update({ type: 'remove-point', id: 'C' });
    expect(field(0).value).toBe('A');
    expect(field(1).value).toBe('C');
    expect(field(1).getAttribute('aria-invalid')).toBe('true');
    expect(host.textContent).toContain('Точка удалена');
    expect(submit().disabled).toBe(true);
    await choose(1, 'C1');
    expect(submit().disabled).toBe(false);
    await update({ type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '1', z: '1' } });
    await choose(1, 'M');
    await update({ type: 'set-point-coord', id: 'M', axis: 'x', value: 'sqrt(' });
    expect(field(0).value).toBe('A');
    expect(field(1).value).toBe('M');
    expect(field(1).getAttribute('aria-invalid')).toBe('true');
    expect([...field(1).options].find((option) => option.value === 'M')?.disabled).toBe(true);
    expect(submit().disabled).toBe(true);
    for (const axis of ['x', 'y', 'z'] as const) await update({ type: 'set-point-coord', id: 'M', axis, value: '0' });
    expect(host.textContent).toContain('Концы отрезка совпадают.');
    expect(submit().disabled).toBe(true);
    await update({ type: 'set-point-coord', id: 'M', axis: 'x', value: '2' });
    expect(submit().disabled).toBe(false);
    await update({ type: 'set-template', id: 'sphere' });
    expect(field(0).value).toBe('A');
    expect(field(1).value).toBe('M');
    expect(field(0).getAttribute('aria-invalid')).toBe('true');
    expect(submit().disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
