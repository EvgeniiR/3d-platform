import { SITE_PAGE } from './sitePage';

/** The interface language is a browser preference, never part of a lesson. */
export type AppLocale = 'ru' | 'en';
export type LengthUnit = 'mm' | 'cm' | 'dm' | 'm';
export const LENGTH_UNITS: readonly LengthUnit[] = ['mm', 'cm', 'dm', 'm'];
const LOCALE_STORAGE_KEY = 'stereometry.locale';
/**
 * The language the country lookup last arrived at. It is a cache of a measurement, not a
 * choice, so it lives under its own key: the explicit preference above stays the only thing
 * the language switch writes and the only thing that always wins, and forgetting this one
 * costs a single lookup.
 */
const DETECTED_LOCALE_STORAGE_KEY = 'stereometry.locale.detected';

/** All fifteen former Soviet republics, including the Baltic states. */
const RUSSIAN_DEFAULT_COUNTRIES = new Set(['RU', 'BY', 'UA', 'MD', 'EE', 'LV', 'LT', 'GE', 'AM', 'AZ', 'KZ', 'KG', 'UZ', 'TJ', 'TM']);
export function isAppLocale(value: unknown): value is AppLocale {
  return value === 'ru' || value === 'en';
}
export function defaultLocale(country: string | null, languages: readonly string[]): AppLocale {
  return (country !== null && RUSSIAN_DEFAULT_COUNTRIES.has(country.toUpperCase())) ||
    languages.some((language) => /^ru(?:-|$)/i.test(language))
    ? 'ru'
    : 'en';
}
function storedLocale(): AppLocale | null {
  if (typeof window === 'undefined') return null;
  const query = new URL(window.location.href).searchParams.get('lang');
  if (isAppLocale(query)) return query;
  for (const storage of ['localStorage', 'sessionStorage'] as const) {
    try {
      const value = window[storage].getItem(LOCALE_STORAGE_KEY);
      if (isAppLocale(value)) return value;
    } catch {
      /* Try the other store. */
    }
  }
  return null;
}
function storeLocale(locale: AppLocale): boolean {
  let stored = false;
  for (const storage of ['localStorage', 'sessionStorage'] as const) {
    try {
      window[storage].setItem(LOCALE_STORAGE_KEY, locale);
      stored = true;
    } catch {
      /* The URL remains available when storage is blocked. */
    }
  }
  return stored;
}
function storedDetectedLocale(): AppLocale | null {
  try {
    const value = window.localStorage.getItem(DETECTED_LOCALE_STORAGE_KEY);
    return isAppLocale(value) ? value : null;
  } catch {
    return null;
  }
}
function storeDetectedLocale(locale: AppLocale): void {
  try {
    window.localStorage.setItem(DETECTED_LOCALE_STORAGE_KEY, locale);
  } catch {
    /* Without storage the lookup simply runs again on the next open. */
  }
}
let current: AppLocale = 'ru';
export function appLocale(): AppLocale {
  return current;
}
export function setAppLocale(locale: AppLocale): void {
  current = locale;
}
export interface LocaleEnvironment {
  preference: AppLocale | null;
  languages: readonly string[];
  country: () => Promise<string | null>;
  /** The result of an earlier lookup, if this device has one. */
  detected?: AppLocale | null;
  /** Receives every successful lookup, to be kept for the next open. */
  onDetected?: (locale: AppLocale) => void;
  /** When the refreshing lookup may start, so that it does not compete with the opening. */
  afterStart?: () => Promise<void>;
}
/**
 * Resolve before loading UI modules, so their static labels use the selected language.
 *
 * A Russian-speaking browser and an explicit choice need no lookup. For everybody else the
 * country decides, and asking for it costs a round trip to the server before anything can be
 * drawn — on every open, although the answer almost never changes. So the answer is kept:
 * a device that has one opens in that language at once, and asks again only after the start,
 * for the next open. The language of a session never changes under the teacher's hands, even
 * if the lookup disagrees with what was kept (a trip, a changed address): the next open
 * follows it. A lookup that fails or has no answer is not kept, so an offline moment cannot
 * overwrite a good result with a guess from the browser's own languages.
 */
export async function resolveLocale(environment: LocaleEnvironment): Promise<AppLocale> {
  if (environment.preference) return environment.preference;
  if (defaultLocale(null, environment.languages) === 'ru') return 'ru';
  const lookup = async (): Promise<AppLocale | null> => {
    let country: string | null = null;
    try {
      country = await environment.country();
    } catch {
      /* Offline uses what is kept or the browser preferences. */
    }
    if (country === null) return null;
    const found = defaultLocale(country, environment.languages);
    environment.onDetected?.(found);
    return found;
  };
  if (environment.detected) {
    void (async () => {
      await environment.afterStart?.();
      await lookup();
    })().catch(() => {
      /* Only a refresh. */
    });
    return environment.detected;
  }
  return (await lookup()) ?? defaultLocale(null, environment.languages);
}
function pageLoaded(): Promise<void> {
  return document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise((resolve) => window.addEventListener('load', () => resolve(), { once: true }));
}
async function initializeLocale(cloudEnabled: boolean): Promise<void> {
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  const locale = await resolveLocale({
    preference: storedLocale(),
    languages,
    detected: storedDetectedLocale(),
    onDetected: storeDetectedLocale,
    afterStart: pageLoaded,
    country: async () => {
      if (!cloudEnabled || !/^https?:$/.test(location.protocol) || !navigator.onLine) return null;
      const response = await fetch('/api/locale', {
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(1500),
      });
      if (!response.ok) return null;
      const value: unknown = await response.json();
      if (!value || typeof value !== 'object' || !('country' in value)) return null;
      return typeof value.country === 'string' && /^[A-Z]{2}$/.test(value.country) ? value.country : null;
    },
  });
  setAppLocale(locale);
  document.documentElement.lang = locale;
  document.title = SITE_PAGE[locale].title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', SITE_PAGE[locale].description);
}
/** Called only once the ordinary workspace has confirmed its local save. */
export function changeLocale(locale: AppLocale, beforeReload?: () => void): void {
  if (locale === current) return;
  const persisted = storeLocale(locale);
  const url = new URL(location.href);
  if (!persisted || url.searchParams.has('lang')) url.searchParams.set('lang', locale);
  beforeReload?.();
  if (url.href === location.href) location.reload();
  else location.assign(url.href);
}
const UNIT_LABELS: Record<AppLocale, Record<LengthUnit, string>> = {
  ru: { mm: 'мм', cm: 'см', dm: 'дм', m: 'м' },
  en: { mm: 'mm', cm: 'cm', dm: 'dm', m: 'm' },
};
export function unitLabel(unit: LengthUnit, locale: AppLocale = current): string {
  return UNIT_LABELS[locale][unit];
}

/** Also gates static product metadata: translated static text is evaluated only after it resolves. */
export const localeReady =
  typeof window !== 'undefined' && typeof navigator !== 'undefined' && import.meta.env?.MODE !== 'test'
    ? initializeLocale(import.meta.env?.VITE_CLOUD_ENABLED === 'true')
    : Promise.resolve();
