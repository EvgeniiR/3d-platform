import { setPaletteTheme, type ThemeName } from '../scene/palette';

export type Theme = ThemeName;

const STORAGE_KEY = 'theme';

function systemPrefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/**
 * Личное предпочтение устройства, а не подготовка урока (D-016, «камера» того же рода):
 * тема не входит в документ и не путешествует вместе с уроком, поэтому читается и пишется
 * в `localStorage`, а не через диспетчер состояния.
 */
export function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    /* Приватный режим и запрет хранилища — тема просто не запоминается между визитами. */
  }
  return systemPrefersDark() ? 'dark' : 'light';
}

/** Красит панели (CSS) и сцену (`PALETTE`) одним вызовом — второго способа сменить тему нет. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  setPaletteTheme(theme);
}

export function storeTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* Тема продолжает действовать в этой вкладке и без сохранения. */
  }
  applyTheme(theme);
}
