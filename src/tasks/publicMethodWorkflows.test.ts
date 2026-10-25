/** Actual taskbook workflows under explicit test-only production-family boundaries. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClassVariantSheets } from '../ui/ClassVariantSheets';
import { resolveVariant } from '../ui/classVariants/resolveVariant';
import { setAppLocale } from '../i18n/locale';
import { parseDocument } from '../app/persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from '../app/store';
import * as coordinate from '../solve/coordinate';
import { getMethodOptions } from '../solve/methods';
import { solve, solveAmong } from '../solve/solvers';
import { generateClassVariants, solveVariant, variantStatementText } from './classVariants';
import { checkMissing, createVariantCache, DEFAULT_CLASS_VARIANTS_SETTINGS, newSet, storedSetStatus } from './classVariantsSet';
import { LIBRARY, loadLibraryTask } from './library';
import { assembleSolveInput } from './taskSolveInput';

const activation = vi.hoisted(() => ({ solid: false, skew: false, productionSolid: false, productionSkew: false }));
vi.mock('../solve/solids/registry', async (original) => {
  const actual = await original<typeof import('../solve/solids/registry')>();
  activation.productionSolid = actual.SOLID_ACTIVATION_ENABLED;
  return {
    ...actual,
    get SOLID_ACTIVATION_ENABLED() {
      return activation.solid;
    },
  };
});
vi.mock('../solve/skew/registry', async (original) => {
  const actual = await original<typeof import('../solve/skew/registry')>();
  activation.productionSkew = actual.SKEW_ACTIVATION_ENABLED;
  return {
    ...actual,
    get SKEW_ACTIVATION_ENABLED() {
      return activation.skew;
    },
  };
});

afterEach(() => {
  activation.solid = activation.productionSolid;
  activation.skew = activation.productionSkew;
  setAppLocale('ru');
  vi.restoreAllMocks();
});

const entry = (id: string) => {
  const task = LIBRARY.find((candidate) => candidate.id === id);
  if (!task) throw Error(`Missing source ${id}`);
  return task;
};
const openPyramid = () => reducer(createInitialState(), { type: 'load-library-task', task: entry('pyramid4-volume') });

describe('actual public recovery alternatives', () => {
  it('never recommends a disabled geometric skew route and reuses each method solve across direct and listed advice', () => {
    activation.skew = false;
    const source = entry('cube-distance-skew');
    const loaded = loadLibraryTask(source);
    if (!loaded.ok) throw Error(loaded.error);
    const input = assembleSolveInput({ scene: loaded.loaded.scene, taskKind: source.kind, slots: loaded.loaded.slots });
    const computed = vi.spyOn(coordinate, 'solveCoordinate');
    for (const [at, locale] of (['ru', 'en', 'ru'] as const).entries()) {
      setAppLocale(locale);
      const advice = locale === 'ru' ? 'Выберите координатно-векторный метод.' : 'Choose the coordinate and vector method.';
      const volume = solve(source.kind, { ...input, method: 'volume', scale: null });
      expect(volume.ok).toBe(false);
      if (volume.ok) throw Error('A disabled family must refuse');
      expect(volume.error.endsWith(advice)).toBe(true);
      expect(solve(source.kind, { ...input, method: 'synthetic', scale: null }).ok).toBe(false);
      const options = getMethodOptions(source.kind, input);
      expect(options.filter((option) => option.available).map((option) => option.method)).toEqual(['coordinate']);
      expect(options.find((option) => option.method === 'volume')?.reason).toBe(volume.error);
      expect(solveAmong(source.kind, { ...input, method: 'volume', scale: null }, ['coordinate'])).toEqual(volume);
      // A return to Russian uses the same earlier input/language entry, without a third coordinate computation.
      expect(computed).toHaveBeenCalledTimes(at === 0 ? 1 : 2);
    }
  });
});

describe('the original pyramid variant workflow', () => {
  it('honestly refuses generation while the selected whole-solid family is disabled', async () => {
    activation.solid = false;
    const task = openPyramid();
    expect(task.solutionMethod).toBe('synthetic');
    expect(await generateClassVariants(task, { count: 4 })).toMatchObject({ ok: false, code: 'not-solved', found: 0 });
  });

  it('generates four distinct cards and answers from the actual enabled taskbook opener, then reopens the saved set', async () => {
    activation.solid = true;
    const task = openPyramid();
    expect(task.solutionMethod).toBe('synthetic');
    const result = await generateClassVariants(task, { count: 4 });
    expect(result.ok, result.ok ? undefined : result.code).toBe(true);
    if (!result.ok) throw Error(result.code);
    expect(result.variants).toHaveLength(4);
    expect(new Set(result.variants.map((variant) => JSON.stringify(variant.params))).size).toBe(4);
    const printed = result.variants.map((variant) => {
      expect(variant.task.solutionMethod).toBe(task.solutionMethod);
      const answer = solveVariant(variant);
      expect(answer).not.toBeNull();
      expect(answer?.answerTex).toBe(variant.answerTex);
      return { statement: variantStatementText(variant), answer };
    });
    const sheets = renderToStaticMarkup(
      createElement(ClassVariantSheets, {
        entries: result.variants.map((variant) => ({ variant, ...resolveVariant(variant) })),
        plan: [0, 1, 2, 3],
        perPage: 2,
        withFigure: true,
        nameLine: true,
        title: 'Pyramid variants',
        print: 'both',
      }),
    );
    expect(sheets.match(/class="class-card"/g)).toHaveLength(4);
    expect(sheets.match(/scope="row"/g)).toHaveLength(4);
    expect(sheets.match(/class="class-card__figure"/g)).toHaveLength(4);
    const set = newSet(
      task,
      { ...DEFAULT_CLASS_VARIANTS_SETTINGS, count: 4 },
      result.variants.map((variant) => ({ variant, source: 'generated' })),
    );
    const stored = reducer(task, { type: 'set-class-variants', set });
    const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(stored))));
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    const reopened = applyDocumentState(createInitialState(), parsed.document);
    expect(reopened.solutionMethod).toBe('synthetic');
    const cache = createVariantCache();
    const status = storedSetStatus(reopened.classVariants!, set.basis, cache);
    expect(status.kind).toBe('checking');
    if (status.kind !== 'checking') throw Error('The reopened cards need validation');
    // As the dialog does, validate against the board's task under the stored set's own preservation policy.
    await checkMissing({ ...reopened, preservation: reopened.classVariants!.preservation }, status.missing, cache);
    const ready = storedSetStatus(reopened.classVariants!, set.basis, cache);
    expect(ready.kind).toBe('ready');
    if (ready.kind !== 'ready') throw Error('The validated stored set must remain printable');
    expect(ready.entries.map(({ variant }) => ({ statement: variantStatementText(variant), answer: solveVariant(variant) }))).toEqual(
      printed,
    );
  });
});
