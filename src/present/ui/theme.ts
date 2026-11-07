import type { Theme } from '../engine/topic';

/** A device preference, the only thing a presentation keeps. Not the workspace's theme: a class can be darkened for one and not the other. */
const THEME_KEY = 'stereometry:present-theme';

/**
 * The two rooms, as the variables the stylesheet reads, set on the root of the page. Not in the
 * stylesheet: a colour there must be a token of the workspace's two themes (`src/ui/themeTokens.test.ts`),
 * and these are another pair, with their contrast checked beside this file.
 */
/** What stands on the sheet, which is paper in either room. */
const ON_PAPER: Readonly<Record<string, string>> = {
  '--paper-ink': '#16233f',
  '--paper-red': '#c81e14',
  '--paper-blue': '#08749e',
  '--paper-amber': '#b85000',
  '--halo-page': 'rgba(255, 251, 241, 0.94)',
};

export const ROOMS: Readonly<Record<Theme, Readonly<Record<string, string>>>> = {
  dark: {
    ...ON_PAPER,
    '--band': '#0f1115',
    '--ink': '#f6f1e4',
    '--ink-soft': '#cfd8ea',
    '--ink-faint': '#7f8798',
    '--line': 'rgba(255, 255, 255, 0.2)',
    '--amber': '#ffb648',
    '--red': '#ff7a68',
    '--teal': '#6ad0f4',
    '--halo-room': 'rgba(15, 17, 21, 0.9)',
    '--band-edge': 'rgba(0, 0, 0, 0.62)',
    '--tag-red': '#ff5a4c',
    '--tag-blue': '#6cc8f2',
    '--tag-amber': '#ffb040',
    '--pulse-red': '#ff5a4c',
    '--pulse-teal': '#45b7ea',
  },
  light: {
    ...ON_PAPER,
    '--band': '#efe9dc',
    '--ink': '#16233f',
    '--ink-soft': '#2c3a58',
    '--ink-faint': '#5f677a',
    '--line': 'rgba(22, 35, 63, 0.22)',
    '--amber': '#a04c00',
    '--red': '#c81e14',
    '--teal': '#066a91',
    '--halo-room': 'rgba(255, 251, 241, 0.94)',
    '--band-edge': 'rgba(70, 58, 36, 0.24)',
    '--tag-red': '#c81e14',
    '--tag-blue': '#08749e',
    '--tag-amber': '#b85000',
    '--pulse-red': '#ff5a4c',
    '--pulse-teal': '#45b7ea',
  },
};

/** Dark is the base: the sheet is a lit object in a dark room. Light is for a room that cannot be dimmed. */
export function readTheme(storage: Pick<Storage, 'getItem'> | null = localStore()): Theme {
  try {
    return storage?.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function storeTheme(theme: Theme, storage: Pick<Storage, 'setItem'> | null = localStore()): void {
  try {
    storage?.setItem(THEME_KEY, theme);
  } catch {
    // The switch still works until the page closes.
  }
}

function localStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
