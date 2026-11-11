import { appLocale, type AppLocale } from './locale';

/** Display convention only: stored expressions and exact values stay canonical. */
export function decimalLabel(value: string, locale: AppLocale = appLocale()): string {
  return locale === 'ru' ? value.replace('.', ',') : value;
}

/**
 * Coordinates in plain text: «(1; 2; 3)» in Russian, where the comma is the decimal mark, and
 * “(1, 2, 3)” in English. Formulas get the same convention at display time (`listSeparatorTex`).
 */
export function coordinateList(values: readonly string[], locale: AppLocale = appLocale()): string {
  return `(${values.join(locale === 'ru' ? '; ' : ', ')})`;
}
