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

  it('defaults to light even when the system scheme is dark', () => {
    // The classroom projector is the main screen; a dark system scheme on the teacher's own
    // computer must not carry the dark theme onto it unasked.
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: true }));
    expect(readStoredTheme()).toBe('light');
    vi.unstubAllGlobals();
  });

  it('a stored choice is what the next visit opens with', () => {
    localStorage.setItem('theme', 'dark');
    expect(readStoredTheme()).toBe('dark');
  });

  it('a denied localStorage falls back to light instead of throwing', () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    });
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
