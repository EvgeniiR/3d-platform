/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPrinting, watchPrinting } from './printing';

/** The print medium as a test holds it: `matches` is set by hand, listeners are kept. */
function stubPrintMedium(initial = false) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const medium = {
    matches: initial,
    addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', (query: string) =>
    query === 'print' ? medium : { matches: false, addEventListener() {}, removeEventListener() {} },
  );
  return {
    set(matches: boolean) {
      medium.matches = matches;
      listeners.forEach((listener) => listener({ matches } as MediaQueryListEvent));
    },
    count: () => listeners.size,
  };
}

describe('isPrinting', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is false on a screen and true between beforeprint and afterprint', () => {
    stubPrintMedium();
    const onEnd = vi.fn();
    const stop = watchPrinting(onEnd);
    expect(isPrinting()).toBe(false);
    window.dispatchEvent(new Event('beforeprint'));
    expect(isPrinting()).toBe(true);
    window.dispatchEvent(new Event('afterprint'));
    expect(isPrinting()).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
    stop();
  });

  it('follows the print medium even when the engine sends no events', () => {
    const medium = stubPrintMedium(true);
    expect(isPrinting()).toBe(true);
    const onEnd = vi.fn();
    const stop = watchPrinting(onEnd);
    medium.set(false);
    expect(isPrinting()).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
    stop();
    expect(medium.count()).toBe(0);
  });

  it('does not stay printing when the last watcher leaves in the middle of a print', () => {
    stubPrintMedium();
    const stop = watchPrinting(() => {});
    window.dispatchEvent(new Event('beforeprint'));
    stop();
    expect(isPrinting()).toBe(false);
  });
});
