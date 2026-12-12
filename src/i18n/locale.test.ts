import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLocale, changeLocale, defaultLocale, renderLocaleBoot, resolveLocale, setAppLocale, unitLabel } from './locale';
import { SITE_PAGE } from './sitePage';

afterEach(() => {
  setAppLocale('ru');
  vi.unstubAllGlobals();
});

describe('before the application modules arrive', () => {
  it.each([
    ['?lang=ru', 'en', 'en', ['en'], 'ru'],
    ['?lang=en', 'ru', 'ru', ['ru'], 'en'],
    ['', 'en', 'ru', ['ru'], 'en'],
    ['', 'invalid', 'en', ['de', 'ru-RU'], 'ru'],
    ['', null, 'ru', ['en-GB'], 'ru'],
    ['', null, 'en', ['de'], 'en'],
    ['', null, null, ['de'], 'en'],
  ] as const)(
    'uses URL %s, choice %s, detection %s and languages %j for the initial %s status',
    (search, choice, detected, languages, expected) => {
      const page = { documentElement: { lang: 'ru' }, title: '' };
      const storage = { getItem: (key: string) => (key === 'stereometry.locale' ? choice : detected) };
      const browser = { location: { href: 'https://example.test/stereometry/' + search }, localStorage: storage };
      const boot = renderLocaleBoot().slice('<script>'.length, -'</script>'.length);
      new Function('window', 'document', 'navigator', boot)(browser, page, { languages });
      expect(page.documentElement.lang).toBe(expected);
      expect(page.title).toBe(SITE_PAGE[expected].title);
    },
  );
});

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
    expect(
      await resolveLocale({
        preference: null,
        languages: ['en'],
        country: async () => {
          throw new Error('offline');
        },
      }),
    ).toBe('en');
    const country = vi.fn(async () => null);
    expect(await resolveLocale({ preference: null, languages: ['ru-RU'], country })).toBe('ru');
    expect(country).not.toHaveBeenCalled();
  });

  describe('the remembered detection', () => {
    /** Lets the background refresh run to its end; it is not awaited by the opening itself. */
    const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    it('stores the first lookup under the detected result and waits for it', async () => {
      const onDetected = vi.fn();
      const locale = await resolveLocale({ preference: null, languages: ['en-US'], country: async () => 'KZ', detected: null, onDetected });
      expect(locale).toBe('ru');
      expect(onDetected).toHaveBeenCalledExactlyOnceWith('ru');
    });

    it('opens with the remembered language without waiting for the lookup', async () => {
      // A lookup that never answers: if the opening waited for it, this test would time out.
      const country = vi.fn(() => new Promise<string | null>(() => {}));
      expect(await resolveLocale({ preference: null, languages: ['en-US'], country, detected: 'ru' })).toBe('ru');
    });

    it('refreshes in the background after start, for the next open, and never changes this session', async () => {
      let released: () => void = () => {};
      const afterStart = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            released = resolve;
          }),
      );
      const country = vi.fn(async () => 'US');
      const onDetected = vi.fn();
      const locale = await resolveLocale({ preference: null, languages: ['en-US'], country, detected: 'ru', onDetected, afterStart });
      expect(locale).toBe('ru');
      // Not before the start has finished: the lookup must not compete with the opening.
      await settle();
      expect(country).not.toHaveBeenCalled();
      released();
      await settle();
      expect(country).toHaveBeenCalledTimes(1);
      expect(onDetected).toHaveBeenCalledExactlyOnceWith('en');
    });

    it('keeps the remembered language when the refresh fails or has no answer', async () => {
      for (const country of [
        async () => {
          throw new Error('offline');
        },
        async () => null,
      ]) {
        const onDetected = vi.fn();
        const locale = await resolveLocale({ preference: null, languages: ['en-US'], country, detected: 'ru', onDetected });
        expect(locale).toBe('ru');
        await settle();
        expect(onDetected).not.toHaveBeenCalled();
      }
    });

    it('does not remember a guess made without any answer', async () => {
      const onDetected = vi.fn();
      expect(await resolveLocale({ preference: null, languages: ['en-US'], country: async () => null, detected: null, onDetected })).toBe(
        'en',
      );
      expect(onDetected).not.toHaveBeenCalled();
    });

    it('lets an explicit choice and a Russian browser win without touching the remembered result', async () => {
      const country = vi.fn(async () => 'US');
      const onDetected = vi.fn();
      expect(await resolveLocale({ preference: 'en', languages: ['ru'], country, detected: 'ru', onDetected })).toBe('en');
      expect(await resolveLocale({ preference: 'ru', languages: ['en'], country, detected: 'en', onDetected })).toBe('ru');
      expect(await resolveLocale({ preference: null, languages: ['ru-RU'], country, detected: 'en', onDetected })).toBe('ru');
      await settle();
      expect(country).not.toHaveBeenCalled();
      expect(onDetected).not.toHaveBeenCalled();
    });
  });

  it('displays units in the current interface language', () => {
    setAppLocale('en');
    expect(appLocale()).toBe('en');
    expect(unitLabel('cm')).toBe('cm');
    expect(unitLabel('cm', 'ru')).toBe('см');
  });
});

it('reports a manual switch before navigating and skips choosing the current language', () => {
  const steps: string[] = [];
  vi.stubGlobal('location', {
    href: 'https://example.test/stereometry/?lang=ru',
    assign: (url: string) => steps.push(url),
  });
  const report = () => steps.push('reported');
  changeLocale('ru', report);
  expect(steps).toEqual([]);
  changeLocale('en', report);
  expect(steps).toEqual(['reported', 'https://example.test/stereometry/?lang=en']);
});
