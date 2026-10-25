// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { ExplorationClientRequest } from './explorationProtocol';
import { useSolutionExploration } from './useSolutionExploration';

const attend = vi.hoisted(() => vi.fn());
vi.mock('./explorationService', async (original) => {
  const actual = await original<typeof import('./explorationService')>();
  return {
    ...actual,
    createExplorationService: () => ({
      getSnapshot: actual.idleExploration,
      subscribe: () => () => undefined,
      bind: vi.fn(),
      pause: vi.fn(),
      prepare: vi.fn(),
      attend,
      nextPending: () => false,
      dispose: vi.fn(),
    }),
  };
});

it('keeps a saved surface open when its first native request waits for an ordinary publication', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div'),
    root = createRoot(host),
    changed = vi.fn();
  let request: ExplorationClientRequest | null = null;
  const original: ExplorationClientRequest = {
    key: 'fresh-source',
    locale: 'en',
    kind: 'section',
    input: { slots: {}, faces: [], method: 'synthetic' },
    constraints: { method: 'synthetic' },
  };
  function Harness() {
    useSolutionExploration(request, true, changed);
    return null;
  }
  try {
    await act(async () => root.render(<Harness />));
    request = original;
    await act(async () => root.render(<Harness />));
    expect(changed).not.toHaveBeenCalled();
    request = { ...original, key: 'edited-source' };
    await act(async () => root.render(<Harness />));
    expect(changed).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it('tells the service whether the surface is open and the tab visible, again when the tab is hidden or shown', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div'),
    root = createRoot(host);
  let open = true;
  function Harness() {
    useSolutionExploration(null, open, vi.fn());
    return null;
  }
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  try {
    attend.mockClear();
    visibility.mockReturnValue('visible');
    await act(async () => root.render(<Harness />));
    expect(attend).toHaveBeenLastCalledWith(true, true);
    visibility.mockReturnValue('hidden');
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(attend).toHaveBeenLastCalledWith(true, false);
    visibility.mockReturnValue('visible');
    open = false;
    await act(async () => root.render(<Harness />));
    expect(attend).toHaveBeenLastCalledWith(false, true);
  } finally {
    visibility.mockRestore();
    act(() => root.unmount());
    host.remove();
  }
});
