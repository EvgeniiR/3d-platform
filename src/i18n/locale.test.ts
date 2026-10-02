import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLocale, defaultLocale, resolveLocale, setAppLocale, unitLabel } from './locale';

afterEach(() => setAppLocale('ru'));

describe('automatic interface language', () => {
  it('defaults every former Soviet republic to Russian, regardless of browser language', () => {
    for (const country of ['RU', 'BY', 'UA', 'MD', 'EE', 'LV', 'LT', 'GE', 'AM', 'AZ', 'KZ', 'KG', 'UZ', 'TJ', 'TM']) {
      expect(defaultLocale(country, ['en-US']), country).toBe('ru');
      expect(defaultLocale(country.toLowerCase(), ['de']), country).toBe('ru');
    }
  });

  it('uses any Russian browser preference abroad and English otherwise', () => {
    for (const country of ['US', 'GB', 'DE', 'RS', 'CN', null]) {
      for (const russian of ['ru', 'ru-RU', 'ru-BY', 'RU-ru']) {
        expect(defaultLocale(country, ['en-US', russian])).toBe('ru');
      }
      for (const languages of [[], ['en'], ['uk-UA'], ['ruin'], ['de-DE', 'fr']]) {
        expect(defaultLocale(country, languages)).toBe('en');
      }
    }
  });

  it('honors an explicit choice without requesting country information', async () => {
    const country = vi.fn(async () => 'RU');
    for (const preference of ['ru', 'en'] as const) {
      expect(await resolveLocale({ preference, languages: ['ru'], country })).toBe(preference);
    }
    expect(country).not.toHaveBeenCalled();
  });

  it('awaits country information before deciding, and recovers from an unavailable lookup', async () => {
    expect(await resolveLocale({ preference: null, languages: ['en'], country: async () => 'KZ' })).toBe('ru');
    expect(await resolveLocale({ preference: null, languages: ['en'], country: async () => { throw new Error('offline'); } })).toBe('en');
    const country = vi.fn(async () => null);
    expect(await resolveLocale({ preference: null, languages: ['ru-RU'], country })).toBe('ru');
    expect(country).not.toHaveBeenCalled();
  });

  it('displays units in the current interface language', () => {
    setAppLocale('en');
    expect(appLocale()).toBe('en');
    expect(unitLabel('cm')).toBe('cm');
    expect(unitLabel('cm', 'ru')).toBe('см');
  });
});
