// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFullscreen, type FullscreenControl } from './fullscreen';

let root: Root;
let host: HTMLDivElement;
let current: FullscreenControl;
let fullscreenElement: Element | null;

function Probe() {
  current = useFullscreen();
  return null;
}

function stubApi(enabled: boolean, request: () => Promise<void>, exit: () => Promise<void>) {
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: enabled });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit });
  Object.defineProperty(document.documentElement, 'requestFullscreen', { configurable: true, value: request });
}

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  fullscreenElement = null;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  for (const key of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen']) Reflect.deleteProperty(document, key);
  Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

describe('useFullscreen', () => {
  it('is unavailable without the API and does nothing on toggle', async () => {
    const request = vi.fn(() => Promise.resolve());
    stubApi(false, request, () => Promise.resolve());
    await act(async () => root.render(<Probe />));
    expect(current.available).toBe(false);
    current.toggle();
    expect(request).not.toHaveBeenCalled();
  });

  it('requests the page element, follows fullscreenchange and exits on the second toggle', async () => {
    const request = vi.fn(() => Promise.resolve());
    const exit = vi.fn(() => Promise.resolve());
    stubApi(true, request, exit);
    await act(async () => root.render(<Probe />));
    expect(current).toMatchObject({ available: true, active: false });
    await act(async () => current.toggle());
    expect(request).toHaveBeenCalledTimes(1);
    fullscreenElement = document.documentElement;
    await act(async () => document.dispatchEvent(new Event('fullscreenchange')));
    expect(current.active).toBe(true);
    await act(async () => current.toggle());
    expect(exit).toHaveBeenCalledTimes(1);
    fullscreenElement = null;
    await act(async () => document.dispatchEvent(new Event('fullscreenchange')));
    expect(current.active).toBe(false);
  });

  it('swallows a refused request', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    stubApi(
      true,
      () => Promise.reject(new Error('denied')),
      () => Promise.resolve(),
    );
    await act(async () => root.render(<Probe />));
    await act(async () => current.toggle());
    await new Promise((resolve) => setTimeout(resolve, 0));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(current.active).toBe(false);
  });
});
