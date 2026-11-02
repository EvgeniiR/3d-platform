import { argumentSelectionKey, argumentIntentIdentity } from '../solve/argumentSelection/codec';
import type { ClassVariantsPreservation } from '../app/classVariantsTypes';
/**
 * The set of problem variants a document keeps (`DocumentState.classVariants`): editing it, and opening it again.
 *
 * The engine (`classVariants.ts`) finds and judges variants; this module is what stands between it and the
 * document. A stored variant retains its numbers, origin and optional complete semantic argument choices; the
 * statement, figure and freshly checked answer are rebuilt when the set is shown, so that a language
 * switch changes the words and nothing in the document. Every function that edits a set returns a new one and
 * leaves the argument alone: the store compares sets by value, and an undo step holds the old one.
 *
 * Every variant of a set is printed: there are no spare ones. `count` is the number of cards, and it follows the
 * list — an own variant takes the place of a missing one when there is a shortfall and raises the count when there is
 * none; removing a variant lowers the count when there is none; replacing keeps it; lowering the count below the
 * number of variants takes the last ones out (`withCount`). The cards the variants do not fill (`count` minus their
 * number) stay empty, or repeat the variants in order when `repeat` is on (`cardPlan`).
 *
 * Opening a stored set re-validates it (`resolveStoredSet`): the question must be the one the set was made for
 * (`basis`) and every variant must still build and be solved by every method the board offers. A set that fails
 * either check is stale — the task changed since — and is not printed.
 */
import {
  CLASS_VARIANTS_LIMITS,
  type ClassVariantSource,
  type ClassVariantsPrint,
  type ClassVariantsSet,
  type PinnedClassVariant,
  type StoredClassVariant,
  VARIANTS_COUNT,
} from '../app/document';
import {
  classVariantFromParams,
  createClassVariantCommand,
  classVariantsBasis,
  type ClassVariant,
  type ClassVariantsTask,
  type TeacherVariantWarning,
} from './classVariants';

/** What the teacher chose for the printout; stored with the set once there is one. */
export interface ClassVariantsSettings {
  count: number;
  perPage: 2 | 4;
  drawing: boolean;
  nameLine: boolean;
  repeat: boolean;
  print: ClassVariantsPrint;
  decimals: boolean;
}

export const DEFAULT_CLASS_VARIANTS_SETTINGS: ClassVariantsSettings = {
  count: VARIANTS_COUNT.default,
  perPage: 2,
  drawing: true,
  nameLine: true,
  repeat: false,
  print: 'cards',
  decimals: false,
};

export function settingsOf(set: ClassVariantsSet): ClassVariantsSettings {
  const { count, perPage, drawing, nameLine, repeat, print } = set;
  return { count, perPage, drawing, nameLine, repeat, print, decimals: set.decimals ?? false };
}

/** A variant of a set with the origin it is stored with. */
export interface SetEntry {
  variant: ClassVariant;
  source: ClassVariantSource;
}

/** The identity of a variant within a task: its numbers, in a fixed order of keys. */
export function paramsKey(params: Readonly<Record<string, string>>): string {
  return JSON.stringify(Object.entries(params).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** A cache identity includes complete current source binding, not just numbers. */
export function storedVariantKey(stored: Pick<PinnedClassVariant, 'params' | 'argument'>): string {
  return `${paramsKey(stored.params)}|${stored.argument ? argumentSelectionKey(stored.argument) : 'legacy'}`;
}

/** A new set of these variants, none of them excluded. */
export function newSet(
  task: ClassVariantsTask,
  settings: ClassVariantsSettings,
  entries: readonly SetEntry[],
  preservation?: ClassVariantsPreservation,
): ClassVariantsSet {
  const original = preservation?.original ?? entries[0]?.variant.seriesArgument ?? task.preservation?.original ?? task.argument;
  const chosen = original ? { profile: 'selected-argument-series-v1' as const, original } : undefined;
  if (!chosen && entries.some(({ variant }) => variant.argument)) throw Error('Missing original series argument');
  if (
    chosen &&
    entries.some(({ variant }) => !variant.argument || argumentIntentIdentity(variant.argument) !== argumentIntentIdentity(chosen.original))
  )
    throw Error('Inconsistent variant argument series');
  return {
    basis: classVariantsBasis(chosen ? { ...task, preservation: chosen } : task),
    ...(chosen ? { preservation: chosen } : {}),
    ...settings,
    count: Math.max(settings.count, entries.length),
    variants: entries.map(({ variant, source }) => storedVariant(variant, source)),
    excluded: [],
  };
}

function checkedRows(set: ClassVariantsSet, variants: StoredClassVariant[]): StoredClassVariant[] {
  if (variants.some((row) => (set.preservation ? row.sourceFingerprint === undefined : row.sourceFingerprint !== undefined)))
    throw Error('Inconsistent variant argument series');
  return variants;
}

/** The row as the worker checks it: the set's original argument, bound to the row's numbers. */
export function pinnedRow(set: Pick<ClassVariantsSet, 'preservation'>, stored: StoredClassVariant): PinnedClassVariant {
  const { params, source, sourceFingerprint } = stored;
  return {
    params,
    source,
    ...(set.preservation && sourceFingerprint !== undefined ? { argument: { ...set.preservation.original, sourceFingerprint } } : {}),
  };
}

/** The print choices and the repeat choice; the count has its own rules (`withCount`, `withOwnVariant`, `withoutVariant`). */
export function withSettings(set: ClassVariantsSet, settings: Partial<Omit<ClassVariantsSettings, 'count'>>): ClassVariantsSet {
  return { ...set, ...settings };
}

/** The numbers a search must not offer again: the variants the set holds and those the teacher took out of it. */
export function excludedParams(set: ClassVariantsSet): Record<string, string>[] {
  return [...set.variants.map((stored) => stored.params), ...set.excluded];
}

/** `excluded` keeps the latest entries without repeats, within the limit the document accepts. */
function remembered(excluded: readonly Record<string, string>[], added: Record<string, string>): Record<string, string>[] {
  const key = paramsKey(added);
  const rest = excluded.filter((params) => paramsKey(params) !== key);
  return [...rest, { ...added }].slice(-CLASS_VARIANTS_LIMITS.excluded);
}

/** The most variants a set holds: more would not parse back. */
export function hasRoom(set: ClassVariantsSet, adding = 1): boolean {
  return set.variants.length + adding <= CLASS_VARIANTS_LIMITS.variants;
}

/** How many cards the variants leave empty: the number asked for minus the variants found (and added). */
export function shortfall(set: Pick<ClassVariantsSet, 'count' | 'variants'>): number {
  return Math.max(0, set.count - set.variants.length);
}

/**
 * The variant on each card, in the order of the cards, as indexes into `variants`: every variant once and, when
 * `repeat` is on and the variants fall short of the count, the variants again from the first until the count is
 * reached. The number on a card is the variant's own, so a repeated card says which row of the answer key it is.
 */
export function cardPlan(set: Pick<ClassVariantsSet, 'count' | 'repeat' | 'variants'>): number[] {
  const found = set.variants.length;
  if (found === 0) return [];
  const cards = set.repeat ? Math.max(set.count, found) : found;
  return Array.from({ length: cards }, (_, card) => card % found);
}

/** The variant at `index` taken out of the set; its numbers are remembered so that no search offers them again. */
export function withoutVariant(set: ClassVariantsSet, index: number): ClassVariantsSet {
  const removed = set.variants[index];
  if (!removed) return set;
  // With no shortfall the freed place goes with the variant; with one, it is one more place to fill (by a repeat, if on).
  const count = shortfall(set) === 0 ? Math.max(VARIANTS_COUNT.min, set.count - 1) : set.count;
  return {
    ...set,
    count,
    variants: set.variants.filter((_, at) => at !== index),
    excluded: remembered(set.excluded, removed.params),
  };
}

/**
 * Variants set to `count`: the last ones go when there are more than that, and `added` follow the rest when the count
 * was raised. At most `count` variants stay, so the list and the printout agree.
 */
export function withCount(set: ClassVariantsSet, count: number, added: readonly StoredClassVariant[] = []): ClassVariantsSet {
  const n = Math.min(Math.max(count, VARIANTS_COUNT.min), VARIANTS_COUNT.max);
  return { ...set, count: n, variants: checkedRows(set, [...set.variants, ...added].slice(0, n)) };
}

/**
 * The teacher's own variant joins the set: it takes a missing place when there is a shortfall, otherwise the set
 * grows by one (and so does the count), so that it is printed all the same. Refused (`set` itself) when the set is full.
 */
export function withOwnVariant(set: ClassVariantsSet, own: StoredClassVariant): ClassVariantsSet {
  if (!hasRoom(set)) return set;
  return { ...set, count: shortfall(set) === 0 ? set.count + 1 : set.count, variants: checkedRows(set, [...set.variants, own]) };
}

/** The variant at `index` replaced in its place by another, which keeps the number of the card. */
export function withReplacedVariant(set: ClassVariantsSet, index: number, replacement: StoredClassVariant): ClassVariantsSet {
  const replaced = set.variants[index];
  if (!replaced) return set;
  return {
    ...set,
    variants: checkedRows(
      set,
      set.variants.map((stored, at) => (at === index ? replacement : stored)),
    ),
    excluded: remembered(set.excluded, replaced.params),
  };
}

export function storedVariant(variant: ClassVariant, source: ClassVariantSource): StoredClassVariant {
  return {
    params: { ...variant.params },
    source,
    ...(variant.argument ? { sourceFingerprint: variant.argument.sourceFingerprint } : {}),
  };
}

/** A checked variant as the worker opens it, with its own complete argument. */
export function pinnedVariant(variant: ClassVariant, source: ClassVariantSource): PinnedClassVariant {
  return { params: { ...variant.params }, source, ...(variant.argument ? { argument: variant.argument } : {}) };
}

/**
 * Variants that were checked once already, by the identity of their numbers. A dialog keeps one for its life,
 * so that editing a set does not solve the whole of it again after every click. `failed` holds the numbers
 * that no longer build or are no longer solved.
 */
export interface VariantCache {
  checked: Map<string, ClassVariant>;
  failed: Set<string>;
  /** The warnings of the teacher's own variants (`warningKey`): worked out from the numbers, never stored. */
  warnings: Map<string, TeacherVariantWarning[]>;
}

export function createVariantCache(): VariantCache {
  return { checked: new Map(), failed: new Set(), warnings: new Map() };
}

/** What the warnings of an own variant depend on: its numbers, and the numbers of the other variants (their answers). */
export function warningKey(own: string, others: readonly string[]): string {
  return `${own}|${[...others].sort().join(';')}`;
}

/** Numbers a card carries: the order in the set. */
function numbered(variant: ClassVariant, index: number): ClassVariant {
  return variant.number === index + 1 ? variant : { ...variant, number: index + 1 };
}

export type StoredSetStatus =
  /** Some variants are not checked yet. */
  | { kind: 'checking'; missing: PinnedClassVariant[] }
  /** The task changed since the set was made, or a variant is no longer solved. Not printable. */
  | { kind: 'stale' }
  | { kind: 'ready'; entries: SetEntry[] };

/**
 * What can be said of a stored set without solving anything: from the basis and from what the cache already knows.
 * `basis` is `classVariantsBasis` of the task now, computed by the caller once per task.
 */
export function storedSetStatus(set: ClassVariantsSet, basis: string, cache: VariantCache): StoredSetStatus {
  if (set.basis !== basis) return { kind: 'stale' };
  const missing: PinnedClassVariant[] = [];
  const entries: SetEntry[] = [];
  for (const [index, row] of set.variants.entries()) {
    const stored = pinnedRow(set, row);
    const key = storedVariantKey(stored);
    if (cache.failed.has(key)) return { kind: 'stale' };
    const variant = cache.checked.get(key);
    if (variant) entries.push({ variant: numbered(variant, index), source: stored.source });
    else missing.push(stored);
  }
  return missing.length > 0 ? { kind: 'checking', missing } : { kind: 'ready', entries };
}

const macrotask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * Checks the variants of a stored set that the cache does not know yet, one at a time with a turn for the event
 * loop between them (a method of a school solution costs a tenth of a second), and records the outcome in the cache.
 * Stops at the first failure — one failing variant makes the whole set stale — and when `signal` aborts.
 */
export async function checkMissing(
  task: ClassVariantsTask,
  missing: readonly PinnedClassVariant[],
  cache: VariantCache,
  signal?: AbortSignal,
): Promise<void> {
  const current = missing.some((stored) => stored.argument) ? task : { ...task, legacyVariants: true as const };
  const command = createClassVariantCommand(current, signal);
  for (const stored of missing) {
    if (signal?.aborted) return;
    const key = storedVariantKey(stored);
    if (cache.checked.has(key) || cache.failed.has(key)) continue;
    const checked =
      task.preservation && !stored.argument
        ? { ok: false as const }
        : classVariantFromParams(current, stored.params, { argument: stored.argument, command });
    if (checked.ok) cache.checked.set(key, checked.variant);
    else {
      cache.failed.add(key);
      return;
    }
    await macrotask();
  }
}
