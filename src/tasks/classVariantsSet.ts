/**
 * The set of class variants a document keeps (`DocumentState.classVariants`): editing it, and opening it again.
 *
 * The engine (`classVariants.ts`) finds and judges variants; this module is what stands between it and the
 * document. A stored variant is its numbers (`params`) and where it came from (`source`) — nothing else: the
 * statement, the figure and the answer are made from the numbers each time the set is shown, so that a language
 * switch changes the words and nothing in the document. Every function that edits a set returns a new one and
 * leaves the argument alone: the store compares sets by value, and an undo step holds the old one.
 *
 * Opening a stored set re-validates it (`resolveStoredSet`): the question must be the one the set was made for
 * (`basis`) and every variant must still build and be solved by every method the board offers. A set that fails
 * either check is stale — the task changed since — and is not printed.
 */
import {
  CLASS_SIZE,
  CLASS_VARIANTS_LIMITS,
  type ClassVariantSource,
  type ClassVariantsCards,
  type ClassVariantsPrint,
  type ClassVariantsSet,
  type StoredClassVariant,
} from '../app/document';
import {
  classVariantFromParams,
  classVariantsBasis,
  type ClassVariant,
  type ClassVariantsTask,
} from './classVariants';

/** What the teacher chose for the printout; stored with the set once there is one. */
export interface ClassVariantsSettings {
  classSize: number;
  perPage: 2 | 4;
  drawing: boolean;
  cards: ClassVariantsCards;
  print: ClassVariantsPrint;
}

export const DEFAULT_CLASS_VARIANTS_SETTINGS: ClassVariantsSettings = {
  classSize: CLASS_SIZE.default,
  perPage: 2,
  drawing: true,
  cards: 'students',
  print: 'both',
};

export function settingsOf(set: ClassVariantsSet): ClassVariantsSettings {
  const { classSize, perPage, drawing, cards, print } = set;
  return { classSize, perPage, drawing, cards, print };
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

/** A new set of these variants, none of them excluded. */
export function newSet(task: ClassVariantsTask, settings: ClassVariantsSettings, entries: readonly SetEntry[]): ClassVariantsSet {
  return {
    basis: classVariantsBasis(task),
    ...settings,
    variants: entries.map(({ variant, source }) => ({ params: { ...variant.params }, source })),
    excluded: [],
  };
}

export function withSettings(set: ClassVariantsSet, settings: Partial<ClassVariantsSettings>): ClassVariantsSet {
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

/** The variant at `index` taken out of the set; its numbers are remembered so that no search offers them again. */
export function withoutVariant(set: ClassVariantsSet, index: number): ClassVariantsSet {
  const removed = set.variants[index];
  if (!removed) return set;
  return {
    ...set,
    variants: set.variants.filter((_, at) => at !== index),
    excluded: remembered(set.excluded, removed.params),
  };
}

/** The variant at `index` replaced in its place by another, which keeps the number of the card. */
export function withReplacedVariant(set: ClassVariantsSet, index: number, replacement: StoredClassVariant): ClassVariantsSet {
  const replaced = set.variants[index];
  if (!replaced) return set;
  return {
    ...set,
    variants: set.variants.map((stored, at) => (at === index ? replacement : stored)),
    excluded: remembered(set.excluded, replaced.params),
  };
}

/** Variants added at the end of the set, as many as fit. */
export function withAddedVariants(set: ClassVariantsSet, added: readonly StoredClassVariant[]): ClassVariantsSet {
  const room = Math.max(0, CLASS_VARIANTS_LIMITS.variants - set.variants.length);
  return room === 0 || added.length === 0 ? set : { ...set, variants: [...set.variants, ...added.slice(0, room)] };
}

export function storedVariant(variant: ClassVariant, source: ClassVariantSource): StoredClassVariant {
  return { params: { ...variant.params }, source };
}

/**
 * Variants that were checked once already, by the identity of their numbers. A dialog keeps one for its life,
 * so that editing a set does not solve the whole of it again after every click. `failed` holds the numbers
 * that no longer build or are no longer solved.
 */
export interface VariantCache {
  checked: Map<string, ClassVariant>;
  failed: Set<string>;
}

export function createVariantCache(): VariantCache {
  return { checked: new Map(), failed: new Set() };
}

/** Numbers a card carries: the order in the set. */
function numbered(variant: ClassVariant, index: number): ClassVariant {
  return variant.number === index + 1 ? variant : { ...variant, number: index + 1 };
}

export type StoredSetStatus =
  /** Some variants are not checked yet. */
  | { kind: 'checking'; missing: StoredClassVariant[] }
  /** The task changed since the set was made, or a variant is no longer solved. Not printable. */
  | { kind: 'stale' }
  | { kind: 'ready'; entries: SetEntry[] };

/**
 * What can be said of a stored set without solving anything: from the basis and from what the cache already knows.
 * `basis` is `classVariantsBasis` of the task now, computed by the caller once per task.
 */
export function storedSetStatus(set: ClassVariantsSet, basis: string, cache: VariantCache): StoredSetStatus {
  if (set.basis !== basis) return { kind: 'stale' };
  const missing: StoredClassVariant[] = [];
  const entries: SetEntry[] = [];
  for (const [index, stored] of set.variants.entries()) {
    const key = paramsKey(stored.params);
    if (cache.failed.has(key)) return { kind: 'stale' };
    const variant = cache.checked.get(key);
    if (variant) entries.push({ variant: numbered(variant, index), source: stored.source });
    else missing.push(stored);
  }
  return missing.length > 0 ? { kind: 'checking', missing } : { kind: 'ready', entries };
}

const macrotask = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * Checks the variants of a stored set that the cache does not know yet, one at a time with a turn for the event
 * loop between them (a method of a school solution costs a tenth of a second), and records the outcome in the cache.
 * Stops at the first failure — one failing variant makes the whole set stale — and when `signal` aborts.
 */
export async function checkMissing(task: ClassVariantsTask, missing: readonly StoredClassVariant[], cache: VariantCache, signal?: AbortSignal): Promise<void> {
  for (const stored of missing) {
    if (signal?.aborted) return;
    const key = paramsKey(stored.params);
    if (cache.checked.has(key) || cache.failed.has(key)) continue;
    const checked = classVariantFromParams(task, stored.params);
    if (checked.ok) cache.checked.set(key, checked.variant);
    else {
      cache.failed.add(key);
      return;
    }
    await macrotask();
  }
}
