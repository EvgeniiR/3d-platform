/** Closed variant-set decoding; legacy print sets retain their established repair policy. */
import { tr } from '../i18n/messages';
import { parseArgumentIntent, argumentIntentIdentity } from '../solve/argumentSelection/codec';
import { ARGUMENT_LIMITS } from '../solve/argumentSelection/types';
import { CLASS_VARIANTS_LIMITS, VARIANTS_COUNT } from './document';
import type { ClassVariantsSet, ClassVariantsPreservation } from './classVariantsTypes';

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isString = (value: unknown): value is string => typeof value === 'string';
function hasPreservation(value: unknown): boolean {
  return (
    isRecord(value) &&
    (Object.hasOwn(value, 'preservation') ||
      (Array.isArray(value.variants) &&
        value.variants.some((item) => isRecord(item) && (Object.hasOwn(item, 'argument') || Object.hasOwn(item, 'sourceFingerprint')))))
  );
}
export type ClassVariantsParseResult =
  { status: 'absent' } | { status: 'ready'; set: ClassVariantsSet } | { status: 'invalid'; reason: string; argumentBearing: boolean };
export function parseStoredClassVariants(value: unknown): ClassVariantsParseResult {
  if (value === undefined || value === null) return { status: 'absent' };
  const dropped = (message: string): ClassVariantsParseResult => ({
    status: 'invalid',
    reason: message,
    argumentBearing: hasPreservation(value),
  });
  if (!isRecord(value)) return dropped(tr('запись отсутствует или повреждена'));
  const limits = CLASS_VARIANTS_LIMITS;
  const paramsOf = (item: unknown): Record<string, string> | null => {
    if (!isRecord(item)) return null;
    const entries = Object.entries(item);
    if (entries.length > limits.params) return null;
    const params: Record<string, string> = {};
    for (const [key, text] of entries) {
      if (
        !/^[A-Za-z0-9_]+$/.test(key) ||
        key.length > limits.keyLength ||
        !isString(text) ||
        text.length < 1 ||
        text.length > limits.valueLength ||
        /[\u0000-\u001f\u007f]/.test(text)
      )
        return null;
      Object.defineProperty(params, key, { value: text, enumerable: true, writable: true, configurable: true });
    }
    return params;
  };
  const { basis, count, perPage, drawing, repeat, print, variants, excluded } = value;
  // A set stored without an explicit name-line preference keeps the line.
  const nameLine = value.nameLine ?? true;
  const decimals = value.decimals === undefined ? false : value.decimals;
  if (!isString(basis) || basis.length < 1 || basis.length > 100) return dropped(tr('не распознано, по какой задаче составлен набор'));
  if (typeof count !== 'number' || !Number.isInteger(count) || count < VARIANTS_COUNT.min || count > VARIANTS_COUNT.max)
    return dropped(tr('число вариантов вне допустимых пределов'));
  if (perPage !== 2 && perPage !== 4) return dropped(tr('карточек на листе может быть 2 или 4'));
  if (typeof drawing !== 'boolean' || typeof repeat !== 'boolean' || typeof nameLine !== 'boolean' || typeof decimals !== 'boolean')
    return dropped(tr('нужно значение «да» или «нет» (true или false)'));
  if (print !== 'both' && print !== 'cards' && print !== 'answers') return dropped(tr('не распознано, что печатать'));
  if (!Array.isArray(variants) || variants.length > limits.variants) return dropped(tr('слишком много вариантов или список повреждён'));
  if (!Array.isArray(excluded) || excluded.length > limits.excluded)
    return dropped(tr('слишком много исключённых вариантов или список повреждён'));
  let preservation: ClassVariantsPreservation | undefined;
  if (Object.hasOwn(value, 'preservation')) {
    if (!isRecord(value.preservation) || value.preservation.profile !== 'selected-argument-series-v1')
      return dropped(tr('не распознан выбранный ход решения набора'));
    const parsed = parseArgumentIntent(value.preservation.original);
    if (parsed.status !== 'ready') return dropped(tr('исходный ход решения записан неверно'));
    preservation = { profile: 'selected-argument-series-v1', original: parsed.intent };
  }
  const stored: ClassVariantsSet['variants'] = [];
  for (const item of variants) {
    const params = isRecord(item) ? paramsOf(item.params) : null;
    if (!params || !isRecord(item) || (item.source !== 'generated' && item.source !== 'teacher'))
      return dropped(tr('вариант записан неверно'));
    // A row stores only the binding of its argument; a document written when every row repeated the whole argument
    // still reads, the repeat being checked against the original and dropped.
    let sourceFingerprint: string | undefined;
    if (Object.hasOwn(item, 'argument')) {
      const parsed = parseArgumentIntent(item.argument);
      if (parsed.status !== 'ready') return dropped(tr('выбранный ход решения записан неверно'));
      if (!preservation || argumentIntentIdentity(parsed.intent) !== argumentIntentIdentity(preservation.original))
        return dropped(tr('выбранный ход решения не соответствует набору'));
      sourceFingerprint = parsed.intent.sourceFingerprint;
    } else if (Object.hasOwn(item, 'sourceFingerprint')) {
      if (typeof item.sourceFingerprint !== 'string' || !item.sourceFingerprint || item.sourceFingerprint.length > ARGUMENT_LIMITS.string)
        return dropped(tr('выбранный ход решения записан неверно'));
      sourceFingerprint = item.sourceFingerprint;
    }
    if (preservation ? sourceFingerprint === undefined : sourceFingerprint !== undefined)
      return dropped(tr('выбранный ход решения не соответствует набору'));
    stored.push({ params, source: item.source, ...(sourceFingerprint !== undefined ? { sourceFingerprint } : {}) });
  }
  const left: ClassVariantsSet['excluded'] = [];
  for (const item of excluded) {
    const params = paramsOf(item);
    if (!params) return dropped(tr('исключённый вариант записан неверно'));
    left.push(params);
  }
  // Every variant of the list is printed, so the count is never below their number.
  return {
    status: 'ready',
    set: {
      basis,
      ...(preservation ? { preservation } : {}),
      count: Math.max(count, stored.length),
      perPage,
      drawing,
      nameLine,
      repeat,
      print,
      ...(value.decimals !== undefined ? { decimals } : {}),
      variants: stored,
      excluded: left,
    },
  };
}
