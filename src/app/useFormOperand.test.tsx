// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useFormOperand } from './useFormOperand';
import { createInitialState, reducer, settledTransientState } from './store';
let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
});
it('invalidates retained callbacks on cancellation, history, scene, document and route changes', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  let api!: ReturnType<typeof useFormOperand>;
  function Harness({ scope }: { scope: readonly unknown[] }) {
    api = useFormOperand(scope);
    return null;
  }
  let scope: readonly unknown[] = ['document', {}, 'add', 'construction', 0];
  const render = async () => act(async () => root!.render(<Harness scope={scope} />));
  await render();
  const update = vi.fn(() => true);
  const start = async () => act(async () => api.start({ owner: 'field', title: 'Point', accepts: ['point'], pick: update }));
  for (const index of [0, 1, 2, 3, 4]) {
    await start();
    const stale = api.request!;
    scope = scope.map((value, at) => (at === index ? {} : value));
    await render();
    expect(api.request).toBeNull();
    expect(stale.pick({ kind: 'point', id: 'A' })).toBe(false);
    expect(api.pick({ kind: 'point', id: 'A' })).toBe(false);
  }
  await start();
  const cancelled = api.request!;
  await act(async () => api.cancel());
  expect(cancelled.pick({ kind: 'point', id: 'A' })).toBe(false);
  expect(update).not.toHaveBeenCalled();
  await start();
  await act(async () => {
    expect(api.pick({ kind: 'point', id: 'B' })).toBe(true);
  });
  expect(api.request).toBeNull();
  expect(update).toHaveBeenCalledExactlyOnceWith({ kind: 'point', id: 'B' });
  await start();
  const unmounted = api.request!;
  await act(async () => root!.unmount());
  root = null;
  expect(unmounted.pick({ kind: 'point', id: 'A' })).toBe(false);
  expect(update).toHaveBeenCalledTimes(1);
});

it('keeps the capture scoped to the settled scene when starting after a pending draw', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  let state = reducer(createInitialState(), { type: 'set-mode', mode: 'draw' });
  state = reducer(state, { type: 'pick-point', id: state.scene.points[0].id });
  expect(state.pendingSegmentStart).not.toBeNull();
  let api!: ReturnType<typeof useFormOperand>;
  function Harness() {
    api = useFormOperand([state.documentId, settledTransientState(state).scene, 'add']);
    return null;
  }
  await act(async () => root!.render(<Harness />));
  const update = vi.fn(() => true);
  await act(async () => {
    api.start({ owner: 'first', title: 'Point', accepts: ['point'], pick: update });
    state = reducer(state, { type: 'set-mode', mode: 'select' });
    root!.render(<Harness />);
  });
  expect(state.pendingSegmentStart).toBeNull();
  expect(api.request).not.toBeNull();
  await act(async () => {
    expect(api.pick({ kind: 'point', id: state.scene.points[1].id })).toBe(true);
  });
  expect(update).toHaveBeenCalledTimes(1);
  expect(state.scene.segments).toHaveLength(0);
});
