import { describe, expect, it } from 'vitest';

import { createLocator, locationFromRecord, openLocator } from './geo';

// The shape DB-IP Lite and GeoLite2 share; DB-IP names subdivisions in English only.
const TATARSTAN = {
  city: { names: { en: 'Aysha' } },
  country: { iso_code: 'RU', names: { en: 'Russia', ru: 'Россия' } },
  location: { latitude: 55.87, longitude: 48.63 },
  subdivisions: [{ names: { en: 'Tatarstan Republic' } }],
};

describe('visitor location', () => {
  it('keeps the country code and first subdivision, never the city or coordinates', () => {
    expect(locationFromRecord(TATARSTAN)).toEqual({ country: 'RU', region: 'Tatarstan Republic' });
    expect(locationFromRecord({ country: { iso_code: 'US' } })).toEqual({ country: 'US', region: null });
    expect(locationFromRecord({ country: { iso_code: 'DE' }, subdivisions: [{ names: { en: '  ' } }] })).toEqual({
      country: 'DE',
      region: null,
    });
    expect(locationFromRecord({ country: { iso_code: 'DE' }, subdivisions: [{ names: { en: 'x'.repeat(101) } }] })).toEqual({
      country: 'DE',
      region: null,
    });
  });

  it('treats a record without a two-letter country as unknown', () => {
    for (const record of [
      null,
      'RU',
      {},
      { country: { iso_code: 'ru' } },
      { country: { iso_code: 'RUS' } },
      { subdivisions: TATARSTAN.subdivisions },
    ]) {
      expect(locationFromRecord(record)).toBeNull();
    }
  });

  it('looks up only well-formed addresses and survives a failing database', () => {
    const asked: string[] = [];
    const locate = createLocator({
      get(address) {
        asked.push(address);
        return TATARSTAN;
      },
    });

    expect(locate('85.140.1.1')).toEqual({ country: 'RU', region: 'Tatarstan Republic' });
    expect(locate('::ffff:85.140.1.1')).toEqual({ country: 'RU', region: 'Tatarstan Republic' });
    expect(locate('2a02:6b8::2:242')).toEqual({ country: 'RU', region: 'Tatarstan Republic' });
    expect(locate('1.2.3')).toBeNull();
    expect(locate('')).toBeNull();
    expect(asked).toEqual(['85.140.1.1', '::ffff:85.140.1.1', '2a02:6b8::2:242']);

    const broken = createLocator({
      get() {
        throw new Error('corrupt tree');
      },
    });
    expect(broken('85.140.1.1')).toBeNull();
  });

  it('refuses to open a file that is not a location database', () => {
    expect(() => openLocator('/nonexistent/city.mmdb')).toThrow();
    expect(() => openLocator(new URL(import.meta.url).pathname)).toThrow();
  });
});
