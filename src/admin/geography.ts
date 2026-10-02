import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/** Places in the private dashboard: country names from the browser, Russian regions from here. */

export interface Place {
  readonly country: string | null;
  readonly region: string | null;
  readonly visitors: number;
}

export interface RegionGroup {
  /** `null` when the country is known but the region is not. */
  readonly label: string | null;
  readonly visitors: number;
}

export interface CountryGroup {
  readonly country: string | null;
  readonly label: string;
  readonly visitors: number;
  readonly regions: readonly RegionGroup[];
}

/**
 * Russian labels for the subdivision names DB-IP gives Russian addresses. The source spells
 * one region several ways ("Sverdlovsk", "Sverdlovsk Oblast"), so the label is also what
 * merges them. A name missing here is shown as the source wrote it.
 */
const RUSSIAN_REGIONS = new Map<string, string>([
  ["Moscow", "Москва"],
  ["St.-Petersburg", "Санкт-Петербург"],
  ["Moscow Oblast", "Московская область"],
  ["Sverdlovsk Oblast", "Свердловская область"],
  ["Sverdlovsk", "Свердловская область"],
  ["Novosibirsk Oblast", "Новосибирская область"],
  ["Krasnodar Krai", "Краснодарский край"],
  ["Krasnodarskiy", "Краснодарский край"],
  ["Rostov", "Ростовская область"],
  ["Samara Oblast", "Самарская область"],
  ["Nizhny Novgorod Oblast", "Нижегородская область"],
  ["Primorye", "Приморский край"],
  ["Primorskiy (Maritime) Kray", "Приморский край"],
  ["Chelyabinsk", "Челябинская область"],
  ["Krasnoyarsk Krai", "Красноярский край"],
  ["Krasnoyarskiy", "Красноярский край"],
  ["Ryazan Oblast", "Рязанская область"],
  ["Leningradskaya Oblast'", "Ленинградская область"],
  ["Perm Krai", "Пермский край"],
  ["Perm", "Пермский край"],
  ["Irkutsk Oblast", "Иркутская область"],
  ["Tatarstan Republic", "Республика Татарстан"],
  ["Bashkortostan Republic", "Республика Башкортостан"],
  ["Stavropol Kray", "Ставропольский край"],
  ["Stavropol’ Kray", "Ставропольский край"],
  ["Stavropol Krai", "Ставропольский край"],
  ["Khabarovsk", "Хабаровский край"],
  ["Tomsk Oblast", "Томская область"],
  ["Volgograd Oblast", "Волгоградская область"],
  ["Yaroslavl Oblast", "Ярославская область"],
  ["Jaroslavl", "Ярославская область"],
  ["Tyumen Oblast", "Тюменская область"],
  ["Tyumen’ Oblast", "Тюменская область"],
  ["Voronezh Oblast", "Воронежская область"],
  ["Voronezj", "Воронежская область"],
  ["Omsk Oblast", "Омская область"],
  ["Omsk", "Омская область"],
  ["Khanty-Mansia", "Ханты-Мансийский автономный округ — Югра"],
  ["Altay Kray", "Алтайский край"],
  ["Kuzbass", "Кемеровская область — Кузбасс"],
  ["Kemerovo Oblast", "Кемеровская область — Кузбасс"],
  ["Vladimir Oblast", "Владимирская область"],
  ["Vladimir", "Владимирская область"],
  ["Kaliningrad Oblast", "Калининградская область"],
  ["Kaliningrad", "Калининградская область"],
  ["Saratov Oblast", "Саратовская область"],
  ["Saratovskaya Oblast", "Саратовская область"],
  ["Tula Oblast", "Тульская область"],
  ["Tula", "Тульская область"],
  ["Tver Oblast", "Тверская область"],
  ["Tver’ Oblast", "Тверская область"],
  ["Orenburg Oblast", "Оренбургская область"],
  ["Amur Oblast", "Амурская область"],
  ["Udmurtiya Republic", "Удмуртская Республика"],
  ["Dagestan", "Республика Дагестан"],
  ["Murmansk", "Мурманская область"],
  ["Ivanovo Oblast", "Ивановская область"],
  ["Ivanovo", "Ивановская область"],
  ["Kaluga Oblast", "Калужская область"],
  ["Kaluga", "Калужская область"],
  ["Belgorod Oblast", "Белгородская область"],
  ["Bryansk Oblast", "Брянская область"],
  ["Smolensk Oblast", "Смоленская область"],
  ["Smolenskaya Oblast’", "Смоленская область"],
  ["Smolensk", "Смоленская область"],
  ["Ulyanovsk", "Ульяновская область"],
  ["Sakha", "Республика Саха (Якутия)"],
  ["Crimea", "Крым"],
  ["Yamalo-Nenets", "Ямало-Ненецкий автономный округ"],
  ["Karelia", "Республика Карелия"],
  ["Vologda Oblast", "Вологодская область"],
  ["Vologda", "Вологодская область"],
  ["Sakhalin Oblast", "Сахалинская область"],
  ["Buryatiya Republic", "Республика Бурятия"],
  ["Arkhangelskaya", "Архангельская область"],
  ["Arkhangelsk Oblast", "Архангельская область"],
  ["Novgorod Oblast", "Новгородская область"],
  ["Pskov Oblast", "Псковская область"],
  ["Lipetsk Oblast", "Липецкая область"],
  ["Penza Oblast", "Пензенская область"],
  ["Penza", "Пензенская область"],
  ["Tambov Oblast", "Тамбовская область"],
  ["Tambov", "Тамбовская область"],
  ["Komi", "Республика Коми"],
  ["Zabaykalskiy (Transbaikal) Kray", "Забайкальский край"],
  ["Transbaikal Territory", "Забайкальский край"],
  ["Kursk Oblast", "Курская область"],
  ["Kursk", "Курская область"],
  ["Kurgan Oblast", "Курганская область"],
  ["Kirov Oblast", "Кировская область"],
  ["Kirov", "Кировская область"],
  ["Kostroma Oblast", "Костромская область"],
  ["Chuvash Republic", "Чувашская Республика"],
  ["Chuvashia", "Чувашская Республика"],
  ["Adygeya Republic", "Республика Адыгея"],
  ["Kamchatka", "Камчатский край"],
  ["Oryol oblast", "Орловская область"],
  ["Orel Oblast", "Орловская область"],
  ["Mordoviya Republic", "Республика Мордовия"],
  ["Astrakhan Oblast", "Астраханская область"],
  ["Astrakhan", "Астраханская область"],
  ["Mariy-El Republic", "Республика Марий Эл"],
  ["Khakasiya Republic", "Республика Хакасия"],
  ["Kabardino-Balkariya Republic", "Кабардино-Балкарская Республика"],
  ["Magadan Oblast", "Магаданская область"],
  ["Karachayevo-Cherkesiya Republic", "Карачаево-Черкесская Республика"],
  ["Chechnya", "Чеченская Республика"],
  ["Sebastopol City", "Севастополь"],
  ["Altai", "Республика Алтай"],
  ["North Ossetia–Alania", "Республика Северная Осетия — Алания"],
  ["North Ossetia", "Республика Северная Осетия — Алания"],
  ["Ingushetiya Republic", "Республика Ингушетия"],
  ["Chukotka", "Чукотский автономный округ"],
  ["Kalmykiya Republic", "Республика Калмыкия"],
  ["Tyva Republic", "Республика Тыва"],
  ["Nenets", "Ненецкий автономный округ"],
  ["Jewish Autonomous Oblast", "Еврейская автономная область"],
]);

export const UNKNOWN_PLACE = tr("Не определено");

const countryNames = (() => {
  try {
    return new Intl.DisplayNames([appLocale()], { type: 'region' });
  } catch {
    return null;
  }
})();

export function countryLabel(code: string | null): string {
  if (code === null) return UNKNOWN_PLACE;
  try {
    return countryNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function regionLabel(country: string, region: string): string {
  return country === 'RU' && appLocale() === 'ru' ? RUSSIAN_REGIONS.get(region) ?? region : region;
}

function byVisitors<T extends { readonly visitors: number }>(label: (item: T) => string | null) {
  return (left: T, right: T): number => {
    const leftLabel = label(left);
    const rightLabel = label(right);
    if ((leftLabel === null) !== (rightLabel === null)) return leftLabel === null ? 1 : -1;
    return right.visitors - left.visitors || (leftLabel ?? '').localeCompare(rightLabel ?? '', appLocale());
  };
}

/** Countries by visitors with their regions beneath; unknown places always go last. */
export function groupPlaces(places: readonly Place[]): CountryGroup[] {
  const countries = new Map<string | null, Map<string | null, number>>();
  for (const place of places) {
    const regions = countries.get(place.country) ?? new Map<string | null, number>();
    const label = place.country === null || place.region === null ? null : regionLabel(place.country, place.region);
    regions.set(label, (regions.get(label) ?? 0) + place.visitors);
    countries.set(place.country, regions);
  }
  return [...countries]
    .map(([country, regions]) => ({
      country,
      label: countryLabel(country),
      visitors: [...regions.values()].reduce((sum, visitors) => sum + visitors, 0),
      regions: [...regions].map(([label, visitors]) => ({ label, visitors })).sort(byVisitors<RegionGroup>((region) => region.label)),
    }))
    .sort(byVisitors<CountryGroup>((group) => (group.country === null ? null : group.label)));
}
