import english from './en.json' with { type: 'json' };
import { appLocale, localeReady, type AppLocale } from './locale';

// The single-file bundle evaluates static metadata only after the initial language is known.
await localeReady;
const translations: Readonly<Record<string, string>> = english;
const argument = /\{\{(\d+)\}\}/g;

/** Substitute after lookup: user text, mathematical names, and formulas are never rewritten. */
export function tr(source: string, values: readonly unknown[] = [], locale: AppLocale = appLocale(), context?: string): string {
  // A short source label can name different actions, such as Redo and Reset.
  const key = context ? `${source}::${context}` : source;
  const pattern = locale === 'en' ? translations[key] || source : source;
  return pattern.replace(argument, (_, index: string) => String(values[Number(index)] ?? ''));
}
