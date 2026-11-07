import type { AppLocale } from '../../i18n/locale';

/**
 * The words on the screen, set for reading from a distance: what must not be cut from its neighbour
 * is tied to it with a no-break space. It works at display time, on the translated string, so a
 * topic writes plain sentences, the keys of `en.json` stay plain, and every topic gets it. A line
 * that ends on «не» or opens on a lone S reads as something else, and the answer is the sentence the
 * class takes down. Screen readers and text locators treat the no-break space as a space.
 */

const TIE = ' ';

/** Tied to the word after them. A list and not a length: «нет» and «все» are as short and stand alone. */
const AFTER: Readonly<Record<AppLocale, string>> = {
  ru: 'а|б|в|во|да|для|до|его|её|ее|за|и|из|или|им|их|к|как|ко|на|над|не|ни|но|о|об|он|от|по|под|при|про|с|со|та|те|то|так|ту|у|что|это|эти',
  en: 'a|an|and|as|at|but|by|if|in|is|it|its|no|not|of|on|or|so|the|to|we',
};
/** Tied to the word before them. */
const BEFORE: Readonly<Record<AppLocale, string>> = { ru: 'бы|же|ли', en: '' };

/** A name of a point stands with the word it belongs to; a capital after a full stop is the next sentence. */
const POINT = /(?<![.!?:…])\s+(\p{Lu})(?=$|[\s.,:;!?)])/gu;
const LETTERS = '[\\p{L}\\p{N}-]';

export function typeset(text: string, locale: AppLocale): string {
  const before = BEFORE[locale];
  const tied = text
    .replace(new RegExp(`(?<!${LETTERS})(${AFTER[locale]})\\s+`, 'giu'), `$1${TIE}`)
    .replace(POINT, `${TIE}$1`)
    // A dash stays with what it follows, and a ratio is one thing.
    .replace(/\s+—/g, `${TIE}—`)
    .replace(/(\d) : (\d)/g, `$1${TIE}:${TIE}$2`);
  return before ? tied.replace(new RegExp(`\\s+(${before})(?!${LETTERS})`, 'giu'), `${TIE}$1`) : tied;
}
