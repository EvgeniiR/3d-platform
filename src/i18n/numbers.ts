import { appLocale, type AppLocale } from './locale';

/** Display convention only: stored expressions and exact values stay canonical. */
export function decimalLabel(value: string, locale: AppLocale = appLocale()): string {
  return locale === 'ru' ? value.replace('.', ',') : value;
}
