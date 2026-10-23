// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { ExplorationClientRequest } from './explorationProtocol';
import { useSolutionExploration } from './useSolutionExploration';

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
