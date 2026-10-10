import { describe, expect, it } from 'vitest';
import { CLASS_VARIANTS_LIMITS, type ClassVariantsSet } from '../app/document';
import { createInitialState, reducer, type AppState } from '../app/store';
import { classVariantsBasis, classVariantsLengths, generateClassVariants, type ClassVariant } from './classVariants';
import {
  DEFAULT_CLASS_VARIANTS_SETTINGS,
  checkMissing,
  createVariantCache,
  excludedParams,
  hasRoom,
  newSet,
  paramsKey,
  settingsOf,
  storedSetStatus,
  storedVariant,
  withAddedVariants,
  withReplacedVariant,
  withSettings,
  withoutVariant,
} from './classVariantsSet';

function ownTask(): AppState {
  let state = [
    { type: 'set-template', id: 'box' },
    { type: 'set-template-param', key: 'a', value: '3' },
    { type: 'set-template-param', key: 'b', value: '4' },
    { type: 'set-template-param', key: 'c', value: '6' },
    { type: 'set-task-kind', kind: 'segment-length' },
  ].reduce((current, action) => reducer(current, action as Parameters<typeof reducer>[1]), createInitialState());
  const named = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
  state = reducer(state, { type: 'slot-add-point', key: 'segment', id: named('A') });
  return reducer(state, { type: 'slot-add-point', key: 'segment', id: named('C1') });
}

const task = ownTask();

async function variants(count: number): Promise<ClassVariant[]> {
  const result = await generateClassVariants(task, { count });
  if (!result.ok) throw new Error('the fixture has variants');
  return result.variants;
}

async function aSet(count = 6): Promise<ClassVariantsSet> {
  return newSet(task, DEFAULT_CLASS_VARIANTS_SETTINGS, (await variants(count)).map((variant) => ({ variant, source: 'generated' as const })));
}

describe('editing a stored set', () => {
  it('stores numbers and codes only, with the basis of the question and the choices of the moment', async () => {
    const set = await aSet();
    expect(set.basis).toBe(classVariantsBasis(task));
    expect(settingsOf(set)).toEqual(DEFAULT_CLASS_VARIANTS_SETTINGS);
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
    const again = withoutVariant(withAddedVariants(removed, [set.variants[2]]), 5);
    expect(again.excluded).toHaveLength(1);
  });

  it('replaces a variant in its place', async () => {
    const [first, second, , , , , spare] = await variants(8);
    const set = await aSet();
    const replaced = withReplacedVariant(set, 1, storedVariant(spare, 'generated'));
    expect(replaced.variants.map((variant) => variant.params)).toEqual([set.variants[0].params, spare.params, ...set.variants.slice(2).map((variant) => variant.params)]);
    expect(replaced.excluded).toEqual([second.params]);
    expect(first.params).toEqual(set.variants[0].params);
    expect(set.variants).toHaveLength(6);
  });

  it('keeps the list of removed numbers within the limit the document accepts, newest last', async () => {
    let set = await aSet(4);
    for (let n = 0; n < CLASS_VARIANTS_LIMITS.excluded + 5; n += 1) {
      set = { ...set, excluded: withoutVariant({ ...set, variants: [{ params: { a: String(n + 1) }, source: 'generated' }], excluded: set.excluded }, 0).excluded };
    }
    expect(set.excluded).toHaveLength(CLASS_VARIANTS_LIMITS.excluded);
    expect(set.excluded.at(-1)).toEqual({ a: String(CLASS_VARIANTS_LIMITS.excluded + 5) });
  });

  it('adds as many as the document accepts and no more', async () => {
    const set = await aSet(4);
    const many = Array.from({ length: CLASS_VARIANTS_LIMITS.variants }, (_, index) => ({ params: { a: String(index + 1) }, source: 'generated' as const }));
    const filled = withAddedVariants(set, many);
    expect(filled.variants).toHaveLength(CLASS_VARIANTS_LIMITS.variants);
    expect(hasRoom(filled)).toBe(false);
    expect(withAddedVariants(filled, many)).toBe(filled);
    expect(withSettings(set, { print: 'cards' }).print).toBe('cards');
  });

  it('asks a teacher for the lengths the generator varies, in the template\'s own words', () => {
    expect(classVariantsLengths(task).map((length) => [length.key, length.original])).toEqual([['a', '3'], ['b', '4'], ['c', '6']]);
    expect(classVariantsLengths({ ...task, statement: { mode: 'plain', text: 'Найдите диагональ.', edited: true } })).toEqual([]);
  });
});

describe('opening a stored set', () => {
  it('is ready at once when the cache knows every variant, and stale when the question is another', async () => {
    const found = await variants(6);
    const set = newSet(task, DEFAULT_CLASS_VARIANTS_SETTINGS, found.map((variant) => ({ variant, source: 'generated' as const })));
    const cache = createVariantCache();
    expect(storedSetStatus(set, set.basis, cache).kind).toBe('checking');
    for (const variant of found) cache.checked.set(paramsKey(variant.params), variant);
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
