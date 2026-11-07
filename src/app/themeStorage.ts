/**
 * The one place that knows where the theme is stored and how it is read back, shared by two
 * readers that cannot share code at run time: `readStoredTheme()` (`theme.ts`), which the
 * application calls once it runs, and the inline script of the page head, which paints the
 * stored theme before the first frame — the 5 MB application script is parsed long after.
 *
 * This module imports nothing: `vite.config.ts` loads it in Node to write the script into
 * the page, so it must not pull in the scene palette or any browser-only module.
 */

export const THEME_STORAGE_KEY = 'theme';
/** A presentation keeps a room of its own, dark unless chosen (`src/present/ui/theme.ts`), and the page behind it must not flash the other. */
const PRESENT_THEME_KEY = 'stereometry:present-theme';

/**
 * The rule, in the form the page head can carry: a stored `'dark'` is dark, anything else —
 * no choice, an unknown value, a denied storage — is light (the reasoning is on
 * `readStoredTheme`). It is a classic script, not a module, so that it runs before the first
 * paint, and it is plain ES5 so that no old browser fails on it. `theme.test.ts` runs this
 * very text against the same cases as `readStoredTheme`, which keeps the two from drifting.
 */
export const THEME_BOOT_SCRIPT = `(function(){var p=/^#presentation=/.test(location.hash),t=p?'dark':'light';try{var s=localStorage.getItem(p?${JSON.stringify(PRESENT_THEME_KEY)}:${JSON.stringify(THEME_STORAGE_KEY)});if(p){if(s==='light')t='light'}else if(s==='dark')t='dark'}catch(e){}document.documentElement.setAttribute('data-theme',t)})();`;

/** `index.html` holds this marker once; the build replaces it with the script element. */
export const THEME_BOOT_PLACEHOLDER = '<!--theme-boot-->';

export function renderThemeBoot(): string {
  return `<script>${THEME_BOOT_SCRIPT}</script>`;
}
