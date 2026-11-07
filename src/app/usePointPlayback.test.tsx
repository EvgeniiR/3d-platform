// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { createInitialState, type AppState } from './store';
import { usePointPlayback, type PointPlayback } from './usePointPlayback';
import { run } from '../test/storeHarness';

let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
});

function cubeWithPointOnLine(): { state: AppState; point: string } {
  const cube = createInitialState();
  const [a, c] = ['A', 'C'].map((name) => cube.scene.points.find((candidate) => candidate.name === name)!.id);
  const state = run(cube, { type: 'add-derived-point', def: { kind: 'on-line', a, b: c, t: '1/4' } });
  return { state, point: state.scene.points.at(-1)!.id };
}

/** The hook under a workspace whose tool stays on until `release` lets it go. */
async function mount(state: AppState, release: boolean): Promise<{ api: () => PointPlayback; released: () => number }> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  let api!: PointPlayback;
  const releases = vi.fn();
  function Harness() {
    const [toolOn, setToolOn] = useState(true);
    api = usePointPlayback({
      documentScene: state.scene,
      refusal: null,
      constructing: toolOn,
      release: () => {
        releases();
        if (release) setToolOn(false);
      },
      dispatch: () => undefined,
    });
    return null;
  }
  await act(async () => root!.render(<Harness />));
  return { api: () => api, released: () => releases.mock.calls.length };
}

it('is not undone at once by the tool that placed the point: opening the walk lets the tool go', async () => {
  const { state, point } = cubeWithPointOnLine();
  const view = await mount(state, true);
  await act(async () => view.api().start(point));
  expect(view.released()).toBe(1);
  expect(view.api().session?.plan.pointId).toBe(point);
});

it('ends the walk of a point while a construction is still under way', async () => {
  const { state, point } = cubeWithPointOnLine();
  const view = await mount(state, false);
  await act(async () => view.api().start(point));
  expect(view.api().session).toBeNull();
});
