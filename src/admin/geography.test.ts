import { describe, expect, it } from 'vitest';

import { countryLabel, groupPlaces, regionLabel, UNKNOWN_PLACE } from './geography';

describe('dashboard geography', () => {
  it('names countries in Russian and keeps an unrecognised code readable', () => {
    expect(countryLabel('RU')).toBe('Россия');
    expect(countryLabel('NL')).toBe('Нидерланды');
    expect(countryLabel(null)).toBe(UNKNOWN_PLACE);
    expect(countryLabel('ZZ')).toBeTruthy();
  });

  it('merges the source spellings of one Russian region under its Russian name', () => {
    expect(regionLabel('RU', 'Sverdlovsk')).toBe('Свердловская область');
    expect(regionLabel('RU', 'Sverdlovsk Oblast')).toBe('Свердловская область');
    expect(regionLabel('RU', 'North Ossetia–Alania')).toBe(regionLabel('RU', 'North Ossetia'));
    expect(regionLabel('RU', 'Unlisted Oblast')).toBe('Unlisted Oblast');
    expect(regionLabel('US', 'Moscow')).toBe('Moscow');
  });

  it('groups regions under countries by visitors, with unknown places last', () => {
    const groups = groupPlaces([
      { country: null, region: null, visitors: 9 },
      { country: 'NL', region: 'North Holland', visitors: 2 },
      { country: 'RU', region: 'Sverdlovsk', visitors: 1 },
      { country: 'RU', region: null, visitors: 4 },
      { country: 'RU', region: 'Moscow', visitors: 3 },
      { country: 'RU', region: 'Sverdlovsk Oblast', visitors: 2 },
    ]);

    expect(groups.map((group) => [group.label, group.visitors])).toEqual([
      ['Россия', 10],
      ['Нидерланды', 2],
      [UNKNOWN_PLACE, 9],
    ]);
    expect(groups[0]?.regions).toEqual([
      { label: 'Москва', visitors: 3 },
      { label: 'Свердловская область', visitors: 3 },
      { label: null, visitors: 4 },
    ]);
  });
});
