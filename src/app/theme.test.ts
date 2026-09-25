// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE, setPaletteTheme } from '../scene/palette';
import { applyTheme, readStoredTheme, storeTheme } from './theme';

describe('theme', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });
  afterEach(() => setPaletteTheme('light'));

  it('defaults to light without a stored preference or a dark system scheme', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: false }));
    expect(readStoredTheme()).toBe('light');
    vi.unstubAllGlobals();
  });

  it('follows the system scheme only once, before anything is stored', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: true }));
    expect(readStoredTheme()).toBe('dark');
    vi.unstubAllGlobals();
  });

  it('a stored preference wins over the system scheme', () => {
    localStorage.setItem('theme', 'dark');
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: false }));
    expect(readStoredTheme()).toBe('dark');
    vi.unstubAllGlobals();
  });

  it('a denied localStorage falls back to the system scheme instead of throwing', () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    });
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: false }));
    expect(readStoredTheme()).toBe('light');
    vi.unstubAllGlobals();
  });

  it('applyTheme paints both the document attribute and the scene palette in one call', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(PALETTE.edge).not.toBe(0x33415a);
  });

  it('storeTheme remembers the choice for the next visit', () => {
    storeTheme('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(readStoredTheme()).toBe('dark');
  });

  it('a denied localStorage still lets the current tab switch theme', () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    });
    expect(() => storeTheme('dark')).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe('dark');
    vi.unstubAllGlobals();
  });
});
