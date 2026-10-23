import { describe, expect, it } from 'vitest';
import { CLASS_VARIANTS_LIMITS, VARIANTS_COUNT, type ClassVariantsSet, type StoredClassVariant } from '../app/document';
import { createInitialState, reducer, type AppState } from '../app/store';
import { classVariantsBasis, classVariantsLengths, generateClassVariants, type ClassVariant } from './classVariants';
import {
  DEFAULT_CLASS_VARIANTS_SETTINGS,
  cardPlan,
  checkMissing,
  createVariantCache,
  excludedParams,
  hasRoom,
  newSet,
  settingsOf,
  shortfall,
  storedSetStatus,
  storedVariant,
  storedVariantKey,
  warningKey,
  withCount,
  withOwnVariant,
  withReplacedVariant,
  withSettings,
  withoutVariant,
} from './classVariantsSet';

function ownTask(): AppState & { legacyVariants: true } {
  let state = [
    { type: 'set-template', id: 'box' },
    { type: 'set-template-param', key: 'a', value: '3' },
    { type: 'set-template-param', key: 'b', value: '4' },
    { type: 'set-template-param', key: 'c', value: '6' },
    { type: 'set-task-kind', kind: 'segment-length' },
  ].reduce((current, action) => reducer(current, action as Parameters<typeof reducer>[1]), createInitialState());
  const named = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
  state = reducer(state, { type: 'slot-add-point', key: 'segment', id: named('A') });
  return { ...reducer(state, { type: 'slot-add-point', key: 'segment', id: named('C1') }), legacyVariants: true };
}

const task = ownTask();

async function variants(count: number): Promise<ClassVariant[]> {
  const result = await generateClassVariants(task, { count });
  if (!result.ok) throw new Error('the fixture has variants');
  return result.variants;
}

async function aSet(count = 6): Promise<ClassVariantsSet> {
  return newSet(
    task,
    { ...DEFAULT_CLASS_VARIANTS_SETTINGS, count },
    (await variants(count)).map((variant) => ({ variant, source: 'generated' as const })),
  );
}

describe('editing a stored set', () => {
  it('stores numbers and codes only, with the basis of the question and the choices of the moment', async () => {
    const set = await aSet();
    expect(set.basis).toBe(classVariantsBasis(task));
    expect(settingsOf(set)).toEqual({ ...DEFAULT_CLASS_VARIANTS_SETTINGS, count: 6 });
    expect(set.excluded).toEqual([]);
    // Nothing that is language, an answer or a statement: the document keeps the set language-free.
    expect(JSON.stringify(set)).not.toMatch(/answer|statement|[А-Яа-я]/);
    expect(Object.keys(set.variants[0]).sort()).toEqual(['params', 'source']);
  });

  it('removes a variant and remembers its numbers, once', async () => {
    const set = await aSet();
    const removed = withoutVariant(set, 2);
    expect(removed.variants).toHaveLength(5);
    expect(removed.excluded).toEqual([set.variants[2].params]);
    expect(withoutVariant(set, 99)).toBe(set);
    // A search leaves out both what the set holds and what was taken out.
    expect(excludedParams(removed)).toHaveLength(6);
    const again = withoutVariant(withOwnVariant(removed, set.variants[2]), 5);
    expect(again.excluded).toHaveLength(1);
  });

  it('replaces a variant in its place', async () => {
    const [first, second, , , , , spare] = await variants(8);
    const set = await aSet();
    const replaced = withReplacedVariant(set, 1, storedVariant(spare, 'generated'));
    expect(replaced.variants.map((variant) => variant.params)).toEqual([
      set.variants[0].params,
      spare.params,
      ...set.variants.slice(2).map((variant) => variant.params),
    ]);
    expect(replaced.excluded).toEqual([second.params]);
    expect(first.params).toEqual(set.variants[0].params);
    expect(set.variants).toHaveLength(6);
  });

  it('keeps the list of removed numbers within the limit the document accepts, newest last', async () => {
    let set = await aSet(4);
    for (let n = 0; n < CLASS_VARIANTS_LIMITS.excluded + 5; n += 1) {
      set = {
        ...set,
        excluded: withoutVariant({ ...set, variants: [{ params: { a: String(n + 1) }, source: 'generated' }], excluded: set.excluded }, 0)
          .excluded,
      };
    }
    expect(set.excluded).toHaveLength(CLASS_VARIANTS_LIMITS.excluded);
    expect(set.excluded.at(-1)).toEqual({ a: String(CLASS_VARIANTS_LIMITS.excluded + 5) });
  });

  it('adds no more than the document accepts', async () => {
    const set = await aSet(4);
    const own = (index: number): StoredClassVariant => ({ params: { a: String(index + 1) }, source: 'teacher' });
    let filled = set;
    for (let index = 0; index < CLASS_VARIANTS_LIMITS.variants; index += 1) filled = withOwnVariant(filled, own(index));
    expect(filled.variants).toHaveLength(CLASS_VARIANTS_LIMITS.variants);
    expect(filled.count).toBe(CLASS_VARIANTS_LIMITS.variants);
    expect(hasRoom(filled)).toBe(false);
    expect(withOwnVariant(filled, own(99))).toBe(filled);
    expect(CLASS_VARIANTS_LIMITS.variants).toBe(VARIANTS_COUNT.max);
    expect(withSettings(set, { print: 'cards' }).print).toBe('cards');
  });

  it('has no spare variants: the number follows the list when an own variant is added or a variant is removed', async () => {
    const own: StoredClassVariant = { params: { a: '9', b: '9', c: '9' }, source: 'teacher' };
    const full = await aSet(6);
    expect(shortfall(full)).toBe(0);
    // No shortfall: an own variant is one more, and the count grows with it.
    const grown = withOwnVariant(full, own);
    expect(grown.variants).toHaveLength(7);
    expect(grown.count).toBe(7);
    expect(grown.variants.at(-1)).toEqual(own);
    // No shortfall: removing a variant takes its place away.
    const shrunk = withoutVariant(full, 1);
    expect(shrunk.variants).toHaveLength(5);
    expect(shrunk.count).toBe(5);
    // A shortfall: the own variant takes a free place, the count stays.
    const short = { ...full, count: 10 };
    expect(shortfall(short)).toBe(4);
    const filled = withOwnVariant(short, own);
    expect(filled.count).toBe(10);
    expect(shortfall(filled)).toBe(3);
    // A shortfall: removing a variant frees a place and the count stays (a repeat fills it, or the shortfall grows).
    const loosened = withoutVariant(short, 1);
    expect(loosened.count).toBe(10);
    expect(shortfall(loosened)).toBe(5);
    // Replacing changes nothing about the count.
    expect(withReplacedVariant(full, 0, own).count).toBe(6);
    expect(withReplacedVariant(short, 0, own).count).toBe(10);
    // The count never goes below the least a set can be for.
    const two = { ...full, count: 2, variants: full.variants.slice(0, 2) };
    expect(withoutVariant(two, 0).count).toBe(VARIANTS_COUNT.min);
  });

  it('takes the last variants out when the number is lowered below them, and appends when it is raised', async () => {
    const full = await aSet(6);
    const lowered = withCount(full, 4);
    expect(lowered.count).toBe(4);
    expect(lowered.variants).toEqual(full.variants.slice(0, 4));
    // Lowering within a shortfall changes the gap and no variant.
    const short = { ...full, count: 10 };
    expect(withCount(short, 8).variants).toEqual(full.variants);
    expect(shortfall(withCount(short, 8))).toBe(2);
    // Raised with the next variants: they follow the rest, up to the count.
    const more = (await variants(9)).slice(6).map((variant) => storedVariant(variant, 'generated'));
    const raised = withCount(full, 9, more);
    expect(raised.variants).toHaveLength(9);
    expect(raised.variants.slice(0, 6)).toEqual(full.variants);
    expect(withCount(full, 8, more).variants).toHaveLength(8);
    // The count stays within what a field accepts.
    expect(withCount(full, 1).count).toBe(VARIANTS_COUNT.min);
    expect(withCount(full, 500).count).toBe(VARIANTS_COUNT.max);
    // Every variant of the list is on a card: list and printout agree whatever the count.
    for (const count of [2, 3, 6, 9]) {
      const next = withCount(full, count, more);
      expect(cardPlan(next)).toEqual(next.variants.map((_, index) => index));
    }
  });

  it('deals one card for each variant, and the variants again from the first when repeating fills the count', async () => {
    const set = await aSet(4);
    expect(cardPlan(set)).toEqual([0, 1, 2, 3]);
    // Not repeating: the shortfall stays empty.
    expect(cardPlan({ ...set, count: 10 })).toEqual([0, 1, 2, 3]);
    // Repeating: 1..K, then 1, 2 … until the count is reached.
    expect(cardPlan({ ...set, count: 10, repeat: true })).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1]);
    expect(cardPlan({ ...set, count: 6, repeat: true })).toEqual([0, 1, 2, 3, 0, 1]);
    // No shortfall: nothing to repeat.
    expect(cardPlan({ ...set, repeat: true })).toEqual([0, 1, 2, 3]);
    expect(cardPlan({ ...set, variants: [] })).toEqual([]);
  });

  it('keys the warnings of an own variant by its numbers and by the other variants, in any order', () => {
    expect(warningKey('x', ['b', 'a'])).toBe(warningKey('x', ['a', 'b']));
    expect(warningKey('x', ['a'])).not.toBe(warningKey('x', ['a', 'b']));
    expect(warningKey('x', ['a'])).not.toBe(warningKey('y', ['a']));
  });

  it("asks a teacher for the lengths the generator varies, in the template's own words", () => {
    expect(classVariantsLengths(task).map((length) => [length.key, length.original])).toEqual([
      ['a', '3'],
      ['b', '4'],
      ['c', '6'],
    ]);
    expect(classVariantsLengths({ ...task, statement: { mode: 'plain', text: 'Найдите диагональ.', edited: true } })).toEqual([]);
  });
});

describe('opening a stored set', () => {
  it('is ready at once when the cache knows every variant, and stale when the question is another', async () => {
    const found = await variants(6);
    const set = newSet(
      task,
      DEFAULT_CLASS_VARIANTS_SETTINGS,
      found.map((variant) => ({ variant, source: 'generated' as const })),
    );
    const cache = createVariantCache();
    expect(storedSetStatus(set, set.basis, cache).kind).toBe('checking');
    for (const variant of found) cache.checked.set(storedVariantKey(variant), variant);
    const ready = storedSetStatus(set, set.basis, cache);
    expect(ready.kind === 'ready' && ready.entries.map((entry) => entry.variant.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(storedSetStatus(set, 'cv1:other', cache).kind).toBe('stale');
  });

  it('checks what is missing, one variant at a time, and finds the numbers that are no longer solved', async () => {
    const set = await aSet();
    const cache = createVariantCache();
    const status = storedSetStatus(set, set.basis, cache);
    if (status.kind !== 'checking') throw new Error('nothing was checked yet');
    await checkMissing(task, status.missing, cache);
    expect(storedSetStatus(set, set.basis, cache).kind).toBe('ready');

    const broken: ClassVariantsSet = { ...set, variants: [...set.variants, { params: { a: '0', b: '4', c: '6' }, source: 'teacher' }] };
    const fresh = createVariantCache();
    const check = storedSetStatus(broken, broken.basis, fresh);
    if (check.kind !== 'checking') throw new Error('nothing was checked yet');
    await checkMissing(task, check.missing, fresh);
    expect(storedSetStatus(broken, broken.basis, fresh).kind).toBe('stale');
  });

  it('stops checking when aborted', async () => {
    const set = await aSet();
    const cache = createVariantCache();
    const controller = new AbortController();
    controller.abort();
    await checkMissing(task, set.variants, cache, controller.signal);
    expect(cache.checked.size).toBe(0);
  });
});
