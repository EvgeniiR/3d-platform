import { setPaletteTheme, type ThemeName } from '../scene/palette';
import { THEME_STORAGE_KEY } from './themeStorage';

export type Theme = ThemeName;

/**
 * A device preference, not lesson preparation (D-016, the same kind as the camera): the theme
 * never enters the document or travels with a lesson, so it lives in `localStorage` rather
 * than in the store.
 *
 * Without a stored choice the theme is light, whatever the system scheme says. The platform
 * is first of all shown to a class, and a projector cannot draw black: room light lifts a dark
 * canvas to grey and takes the contrast with it. A teacher whose own computer runs dark would
 * otherwise carry the dark theme onto the classroom projector without ever having chosen it.
 *
 * The page head repeats this rule in a tiny inline script (`THEME_BOOT_SCRIPT`,
 * `themeStorage.ts`), so that the stored theme is painted before the application script has
 * even been parsed. Change the rule in both places; `theme.test.ts` compares them.
 */
export function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    /* A private window or denied storage: the theme is simply not remembered between visits. */
  }
  return 'light';
}

/** Paints the panels (CSS) and the scene (`PALETTE`) in one call — there is no second way to switch. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  setPaletteTheme(theme);
}

export function storeTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* The theme still applies in this tab without being stored. */
  }
  applyTheme(theme);
}
