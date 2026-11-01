// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ToolRail } from './ToolRail';

let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

it.each(['figure', 'net', 'projection', 'sketch'] as const)(
  'keeps %s tools directly reachable and preserves focused tools through a resize',
  async (view) => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    host.className = 'app';
    document.body.append(host);
    root = createRoot(host);
    const choose = vi.fn();
    await act(async () =>
      root!.render(
        <ToolRail view={view} mode="select" onModeChange={choose} folded={false} onToggleFold={() => {}} foldAvailable={false} />,
      ),
    );
    const tools = [...host.querySelectorAll<HTMLButtonElement>('.toolrail__items button')];
    expect(tools.length).toBeGreaterThan(0);
    expect(host.querySelector('[inert], [aria-hidden="true"].toolrail__items, .popover__button')).toBeNull();
    const last = tools.at(-1)!;
    last.focus();
    await act(async () => window.dispatchEvent(new Event('resize')));
    expect(document.activeElement).toBe(last);
    await act(async () => last.click());
    expect(choose).toHaveBeenCalledOnce();
  },
);
