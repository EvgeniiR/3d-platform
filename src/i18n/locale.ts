/** The interface language is a browser preference, never part of a lesson. */
export type AppLocale = 'ru' | 'en';
export type LengthUnit = 'mm' | 'cm' | 'dm' | 'm';
export const LENGTH_UNITS: readonly LengthUnit[] = ['mm', 'cm', 'dm', 'm'];
export const LOCALE_STORAGE_KEY = 'stereometry.locale';

/** All fifteen former Soviet republics, including the Baltic states. */
export const RUSSIAN_DEFAULT_COUNTRIES = new Set([
  'RU', 'BY', 'UA', 'MD', 'EE', 'LV', 'LT', 'GE', 'AM', 'AZ', 'KZ', 'KG', 'UZ', 'TJ', 'TM',
]);
export function isAppLocale(value: unknown): value is AppLocale { return value === 'ru' || value === 'en'; }
export function defaultLocale(country: string | null, languages: readonly string[]): AppLocale {
  return (country !== null && RUSSIAN_DEFAULT_COUNTRIES.has(country.toUpperCase()))
    || languages.some(language => /^ru(?:-|$)/i.test(language)) ? 'ru' : 'en';
}
export function storedLocale(): AppLocale | null {
  if (typeof window === 'undefined') return null;
  const query = new URL(window.location.href).searchParams.get('lang');
  if (isAppLocale(query)) return query;
  for (const storage of ['localStorage', 'sessionStorage'] as const) {
    try {
      const value = window[storage].getItem(LOCALE_STORAGE_KEY);
      if (isAppLocale(value)) return value;
    } catch { /* Try the other store. */ }
  }
  return null;
}
export function storeLocale(locale: AppLocale): boolean {
  let stored = false;
  for (const storage of ['localStorage', 'sessionStorage'] as const) {
    try { window[storage].setItem(LOCALE_STORAGE_KEY, locale); stored = true; }
    catch { /* The URL remains available when storage is blocked. */ }
  }
  return stored;
}
let current: AppLocale = 'ru';
export function appLocale(): AppLocale { return current; }
export function setAppLocale(locale: AppLocale): void { current = locale; }
export interface LocaleEnvironment {
  preference: AppLocale | null;
  languages: readonly string[];
  country: () => Promise<string | null>;
}
/** Resolve before loading UI modules, so their static labels use the selected language. */
export async function resolveLocale(environment: LocaleEnvironment): Promise<AppLocale> {
  if (environment.preference) return environment.preference;
  if (defaultLocale(null, environment.languages) === 'ru') return 'ru';
  let country: string | null = null;
  try { country = await environment.country(); } catch { /* Offline uses browser preferences. */ }
  return defaultLocale(country, environment.languages);
}
export async function initializeLocale(cloudEnabled: boolean): Promise<void> {
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  const locale = await resolveLocale({
    preference: storedLocale(), languages,
    country: async () => {
      if (!cloudEnabled || !/^https?:$/.test(location.protocol) || !navigator.onLine) return null;
      const response = await fetch('/api/locale', {
        credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(1500),
      });
      if (!response.ok) return null;
      const value: unknown = await response.json();
      if (!value || typeof value !== 'object' || !('country' in value)) return null;
      return typeof value.country === 'string' && /^[A-Z]{2}$/.test(value.country) ? value.country : null;
    },
  });
  setAppLocale(locale);
  document.documentElement.lang = locale;
  document.title = locale === 'ru' ? 'Стереометрия: чертёж и решение' : 'Solid geometry: drawing and solution';
  document.querySelector('meta[name="description"]')?.setAttribute('content', locale === 'ru'
    ? 'Чертежи и точные пошаговые решения задач по стереометрии для 10–11 класса.'
    : 'Interactive solid geometry for secondary school teachers: 3D drawings, nets, projections, and exact step-by-step solutions.');
}
/** Called only once the ordinary workspace has confirmed its local save. */
export function changeLocale(locale: AppLocale): void {
  if (locale === current) return;
  const persisted = storeLocale(locale);
  const url = new URL(location.href);
  if (!persisted || url.searchParams.has('lang')) url.searchParams.set('lang', locale);
  if (url.href === location.href) location.reload();
  else location.assign(url.href);
}
const UNIT_LABELS: Record<AppLocale, Record<LengthUnit, string>> = {
  ru: { mm: 'мм', cm: 'см', dm: 'дм', m: 'м' },
  en: { mm: 'mm', cm: 'cm', dm: 'dm', m: 'm' },
};
export function unitLabel(unit: LengthUnit, locale: AppLocale = current): string { return UNIT_LABELS[locale][unit]; }

/** Also gates static product metadata in the self-contained, single-module build. */
export const localeReady = typeof window !== 'undefined' && typeof navigator !== 'undefined'
  && import.meta.env?.MODE !== 'test'
  ? initializeLocale(import.meta.env?.VITE_CLOUD_ENABLED === 'true') : Promise.resolve();
