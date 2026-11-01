// @vitest-environment happy-dom
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { createInitialState, reducer, type AppState } from '../../app/store';
import { computeFigure } from '../../model/figure';
import { resolveScene } from '../../model/resolveScene';
import { CreatedObjectNotice } from './CreatedObjectNotice';

let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.replaceChildren();
});

async function fixture() {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const inspect = vi.fn();
  const focusFallback = createRef<HTMLHeadingElement>();
  const render = async (state: AppState, attempt = 0) =>
    act(async () => {
      root!.render(
        <>
          <h3 ref={focusFallback} tabIndex={-1}>
            Retained construction
          </h3>
          <CreatedObjectNotice
            state={state}
            faces={computeFigure(state.scene, resolveScene(state.scene)).faces}
            attempt={attempt}
            onInspect={inspect}
            focusFallback={focusFallback}
          />
        </>,
      );
    });
  const initial = createInitialState();
  await render(initial);
  const built = reducer(initial, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' }, reveal: true });
  return { host, inspect, initial, built, render };
}

it('announces the exact newly created object once and inspects only after the explicit action', async () => {
  const { host, inspect, built, render } = await fixture();
  await render(built, 1);
  expect(host.querySelector('[role=status]')?.textContent).toBe('Построено: Точка M');
  expect(inspect).not.toHaveBeenCalled();
  await act(async () => host.querySelector<HTMLButtonElement>('button')!.click());
  expect(inspect).toHaveBeenCalledWith({ kind: 'point', id: 'M' });
  await render({ ...built, hideAnswer: !built.hideAnswer }, 1);
  expect(host.querySelector('[role=status]')?.textContent).toContain('Точка M');
});

it('clears an older result on a refused submission without announcing an existing object as new', async () => {
  const { host, built, render } = await fixture();
  await render(built, 1);
  const refused = reducer(built, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' }, reveal: true });
  expect(refused.scene).toBe(built.scene);
  await render(refused, 2);
  expect(host.querySelector('.created-object-notice')).toBeNull();
});

it.each(['undo', 'removal', 'replacement'] as const)(
  'removes stale acknowledgement after %s and does not resurrect it on redo',
  async (operation) => {
    const { host, built, render } = await fixture();
    await render(built, 1);
    const next =
      operation === 'undo'
        ? reducer(built, { type: 'undo' })
        : operation === 'removal'
          ? reducer(built, { type: 'remove-point', id: 'M' })
          : createInitialState();
    await render(next, 1);
    expect(host.querySelector('.created-object-notice')).toBeNull();
    if (operation === 'undo') {
      await render(reducer(next, { type: 'redo' }), 1);
      expect(host.querySelector('.created-object-notice')).toBeNull();
    }
  },
);

it('does not replay an old construction when the Add route opens', async () => {
  const { host, built, render } = await fixture();
  await act(async () => root!.unmount());
  root = createRoot(host);
  await render(built);
  expect(host.querySelector('.created-object-notice')).toBeNull();
});
