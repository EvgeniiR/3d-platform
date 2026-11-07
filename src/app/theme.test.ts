// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE, setPaletteTheme } from '../scene/palette';
import { applyTheme, readStoredTheme, storeTheme } from './theme';
import { storeTheme as storePresentationRoom } from '../present/ui/theme';
import { THEME_BOOT_SCRIPT, THEME_STORAGE_KEY, renderThemeBoot } from './themeStorage';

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
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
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
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
    });
    expect(() => storeTheme('dark')).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe('dark');
    vi.unstubAllGlobals();
  });

  describe('the inline script of the page head', () => {
    /** What the head script paints for a given storage, with nothing of the application loaded. */
    function bootedTheme(storage: Pick<Storage, 'getItem'>): string | undefined {
      delete document.documentElement.dataset.theme;
      vi.stubGlobal('localStorage', storage);
      try {
        new Function(THEME_BOOT_SCRIPT)();
        return document.documentElement.dataset.theme;
      } finally {
        vi.unstubAllGlobals();
      }
    }

    // The head script is a second copy of the rule that `readStoredTheme` states, so both run
    // over the same cases and must agree on every one of them.
    const cases: [string, Pick<Storage, 'getItem'>][] = [
      ['a stored dark choice', { getItem: () => 'dark' }],
      ['a stored light choice', { getItem: () => 'light' }],
      ['no choice', { getItem: () => null }],
      ['an unknown value', { getItem: () => 'sepia' }],
      [
        'a denied storage',
        {
          getItem() {
            throw new Error('denied');
          },
        },
      ],
    ];
    for (const [name, storage] of cases) {
      it(`paints what readStoredTheme returns for ${name}`, () => {
        vi.stubGlobal('localStorage', storage);
        const expected = readStoredTheme();
        vi.unstubAllGlobals();
        expect(bootedTheme(storage)).toBe(expected);
      });
    }

    it('reads the key the application writes', () => {
      storeTheme('dark');
      delete document.documentElement.dataset.theme;
      new Function(THEME_BOOT_SCRIPT)();
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(THEME_BOOT_SCRIPT).toContain(`"${THEME_STORAGE_KEY}"`);
    });

    it('paints the room of a presentation on its address, so that the page behind it does not flash the other', () => {
      const room = (hash: string) => {
        location.hash = hash;
        delete document.documentElement.dataset.theme;
        new Function(THEME_BOOT_SCRIPT)();
        location.hash = '';
        return document.documentElement.dataset.theme;
      };
      expect(room('#presentation=projection')).toBe('dark');
      storeTheme('dark');
      storePresentationRoom('light');
      expect(room('#presentation=projection')).toBe('light');
      expect(room('')).toBe('dark');
    });

    it('is one classic script element, so that it runs before the first paint', () => {
      expect(renderThemeBoot()).toBe(`<script>${THEME_BOOT_SCRIPT}</script>`);
      expect(THEME_BOOT_SCRIPT).not.toContain('</script');
    });
  });
});
