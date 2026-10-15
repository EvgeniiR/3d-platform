import english from './en.json' with { type: 'json' };
import { appLocale, localeReady, type AppLocale } from './locale';

// The bundle evaluates static metadata only after the initial language is known.
await localeReady;
const translations: Readonly<Record<string, string>> = english;
const argument = /\{\{(\d+)\}\}/g;

/** The message in the language, its `{{n}}` placeholders still in place. */
export function trPattern(source: string, locale: AppLocale = appLocale(), context?: string): string {
  // A short source label can name different actions, such as Redo and Reset.
  const key = context ? `${source}::${context}` : source;
  return locale === 'en' ? translations[key] || source : source;
}

/** Substitute after lookup: user text, mathematical names, and formulas are never rewritten. */
export function tr(source: string, values: readonly unknown[] = [], locale: AppLocale = appLocale(), context?: string): string {
  return trPattern(source, locale, context).replace(argument, (_, index: string) => String(values[Number(index)] ?? ''));
}
