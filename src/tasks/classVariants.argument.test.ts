import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { argumentProgressTask } from '../app/solutionProgress.argument.testSupport';
import { argumentIntentIdentity, argumentSelectionKey } from '../solve/argumentSelection/codec';
import { createArgumentOperation, reconstructArgument } from '../solve/argumentSelection';
import * as solvers from '../solve/solvers';
import { radEq } from '../math/rad';
import { LIBRARY } from './library';
import { createInitialState, reducer } from '../app/store';
import { parseExact } from '../math/parse';
import { compareSolutionSteps } from './classVariantSteps';
import { taskSolveInput } from './taskSolveInput';
import {
  checkTeacherVariant,
  classVariantsBasis,
  classVariantFromParams,
  createClassVariantCommand,
  generateClassVariants,
  nextClassVariants,
  type ClassVariantsTask,
  type ClassVariantsResult,
} from './classVariants';
import {
  newSet,
  DEFAULT_CLASS_VARIANTS_SETTINGS,
  pinnedRow,
  storedVariantKey,
  createVariantCache,
  storedSetStatus,
} from './classVariantsSet';

type Ready = Extract<ClassVariantsResult, { ok: true }>;
const fixtures: { task: ClassVariantsTask; generated: Ready }[] = [];
beforeAll(async () => {
  for (const id of ['cube-distance-point-plane', 'pyramid4-volume']) {
    const { state, publication } = argumentProgressTask(id);
    const task = { ...state, argument: publication.intent };
    const generated = await generateClassVariants(task, { count: 4 });
    if (!generated.ok) throw Error(generated.code);
    fixtures.push({ task, generated });
  }
});
afterEach(() => vi.restoreAllMocks());

describe('preserved argument class-series generation', () => {
  it('freshly reconstructs both numeric families and retains every complete choice without primary optimization', async () => {
    const spy = vi.spyOn(solvers, 'solve');
    for (const { task, generated } of fixtures) {
      const result = await generateClassVariants(task, { count: 3 });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.stats.argument?.originalSolves).toBe(0);
      expect(result.stats.argument!.primaryReconstructions).toBeGreaterThanOrEqual(result.variants.length);
      expect(result.stats.argument!.usage!.replayOperations).toBeGreaterThan(0);
      expect(result.preservation!.original).toEqual(generated.preservation!.original);
      const operation = createArgumentOperation();
      for (const variant of result.variants) {
        expect(argumentIntentIdentity(variant.argument!)).toBe(argumentIntentIdentity(result.preservation!.original));
        const input = { ...taskSolveInput(variant.task)!, method: task.solutionMethod, scale: task.scale };
        const reopened = reconstructArgument(variant.argument!.kind, input, variant.argument!, operation);
        expect(reopened.status).toBe('published');
        if (reopened.status !== 'published') continue;
        expect(reopened.solution.answerTex).toBe(variant.answerTex);
        const { proof } = reopened.diagnostics;
        const claim = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
        if (claim.kind !== 'distance-sq' && claim.kind !== 'solid-volume-sq') throw Error('Wrong exact goal');
        const a = Number(variant.params.a);
        const expected =
          claim.kind === 'distance-sq' ? parseExact(`${a * a}/3`) : parseExact(`${a ** 4 * Number(variant.params.h) ** 2}/9`);
        expect(radEq(claim.value, expected)).toBe(true);
        expect(reopened.intent.nodes).toEqual(result.preservation!.original.nodes);
      }
    }
    expect(spy.mock.calls.filter(([, input]) => input.method === 'synthetic')).toHaveLength(0);
  });

  it('fills a shortfall with other eligible answer forms without changing the chosen argument or arithmetic gate', async () => {
    const { task } = fixtures[0];
    const progress: number[] = [];
    const result = await generateClassVariants(task, { count: 30, onProgress: ({ accepted }) => progress.push(accepted) });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.code);
    // The shortfall of strict variants is filled with looser ones, after them; each parameter appears once.
    const params = result.variants.map((variant) => variant.params.a);
    expect(new Set(params).size).toBe(params.length);
    expect(params.length).toBeGreaterThan(0);
    expect(params.length).toBeLessThan(30);
    const balances = result.variants.map((variant) => variant.balance);
    expect(balances).toContain('strict');
    expect(balances).toContain('loose');
    expect(balances.indexOf('loose')).toBeGreaterThan(balances.lastIndexOf('strict'));
    expect(Object.keys(result.stats.argument?.failures ?? {})).toEqual(['harder-arithmetic']);
    expect(progress.every((count, index) => index === 0 || count >= progress[index - 1])).toBe(true);
    const operation = createArgumentOperation();
    const original = reconstructArgument(
      result.preservation!.original.kind,
      { ...taskSolveInput(task)!, method: task.solutionMethod, scale: task.scale },
      result.preservation!.original,
      operation,
    );
    if (original.status !== 'published') throw new Error('Original argument refused');
    for (const variant of result.variants) {
      const published = reconstructArgument(
        result.preservation!.original.kind,
        { ...taskSolveInput(variant.task)!, method: task.solutionMethod, scale: task.scale },
        variant.argument!,
        operation,
      );
      expect(published.status).toBe('published');
      if (published.status !== 'published') throw new Error('Retained argument refused');
      expect(argumentIntentIdentity(published.intent)).toBe(argumentIntentIdentity(original.intent));
      expect(compareSolutionSteps(original.solution.steps, published.solution.steps).heavier).toBe(false);
      const { proof } = published.diagnostics;
      const root = proof.applications.find((application) => application.id === proof.root.app)!.outputs[proof.root.output];
      if (root.kind !== 'distance-sq') throw new Error('Wrong exact goal');
      const edge = Number(variant.params.a);
      expect(radEq(root.value, parseExact(`${edge * edge}/3`))).toBe(true);
    }
  });

  it('retains automatic generation outside reconstruction families and refuses an unsupported pinned choice', async () => {
    const fixture = LIBRARY.find((task) => task.id === 'school-box-diagonal-edge')!;
    const task = reducer(createInitialState(), { type: 'load-library-task', task: fixture });
    expect(task.taskKind).not.toBe('distance-point-plane');
    expect(task.taskKind).not.toBe('solid-volume');
    const automatic = await generateClassVariants(task, { count: 2 });
    expect(automatic.ok).toBe(true);
    expect(automatic.preservation).toBeUndefined();
    expect(automatic.variants?.every((variant) => !variant.argument)).toBe(true);
    const pinned = await generateClassVariants({ ...task, argument: fixtures[0].task.argument }, { count: 2 });
    expect(pinned).toMatchObject({ ok: false, code: 'argument-unsupported' });
  });

  it('retains unpinned automatic generation for an unsupported ordinary coordinate owner', async () => {
    const { argument: _chosen, ...original } = fixtures[0].task;
    const automatic = await generateClassVariants({ ...original, solutionMethod: 'coordinate' }, { count: 2 });
    expect(automatic.ok).toBe(true);
    expect(automatic.preservation).toBeUndefined();
    expect(automatic.variants?.every((variant) => !variant.argument)).toBe(true);
  });

  it('keeps deterministic prefixes and uses the stored original for Fill and Replace', async () => {
    for (const { task, generated } of fixtures) {
      const small = await generateClassVariants(task, { count: 2 });
      expect(small.ok).toBe(true);
      if (!small.ok) continue;
      expect(small.variants.map(storedVariantKey)).toEqual(generated.variants.slice(0, 2).map(storedVariantKey));
      const stored = newSet(
        task,
        { ...DEFAULT_CLASS_VARIANTS_SETTINGS, count: 4 },
        small.variants.map((variant) => ({ variant, source: 'generated' })),
        small.preservation,
      );
      const reloadedTask = {
        ...task,
        argument: { ...task.argument!, sourceFingerprint: 'unavailable' },
        preservation: stored.preservation,
      };
      const next = await nextClassVariants(reloadedTask, {
        count: 2,
        setSize: 4,
        exclude: stored.variants.map(({ params }) => params),
      });
      expect(next.ok).toBe(true);
      if (next.ok) {
        expect(next.variants.map(storedVariantKey)).toEqual(generated.variants.slice(2, 4).map(storedVariantKey));
        expect(argumentSelectionKey(next.preservation!.original)).toBe(argumentSelectionKey(stored.preservation!.original));
      }
    }
  });

  it('keeps an abort checkpoint with its original and candidate choices', async () => {
    const { task } = fixtures[1];
    const abort = new AbortController();
    let kept: string[] = [];
    const result = await generateClassVariants(task, {
      count: 8,
      signal: abort.signal,
      onCheckpoint: (checkpoint) => {
        if (checkpoint.variants.length === 2) {
          kept = checkpoint.variants.map(storedVariantKey);
          expect(checkpoint.preservation).toBeDefined();
          abort.abort();
        }
      },
    });
    expect(result).toMatchObject({ ok: false, code: 'aborted', found: 2 });
    expect(result.variants!.map(storedVariantKey)).toEqual(kept);
    expect(result.preservation).toBeDefined();
  });

  it('reports unsupported live exploration and stale saved choices without replacing them', async () => {
    const spy = vi.spyOn(solvers, 'solve');
    const { task } = fixtures[0];
    const unsupported = await generateClassVariants({ ...task, unsupportedSelection: true }, { count: 2 });
    expect(unsupported).toMatchObject({ ok: false, code: 'argument-unsupported', tried: 0 });
    const original = structuredClone(task.argument!);
    const changed = {
      ...original,
      sourceFingerprint: original.sourceFingerprint.slice(0, -1) + (original.sourceFingerprint.endsWith('a') ? 'b' : 'a'),
    };
    const refused = await generateClassVariants({ ...task, argument: changed }, { count: 2 });
    expect(refused).toMatchObject({ ok: false, code: 'argument-stale' });
    expect(task.argument).toEqual(original);
    expect(spy.mock.calls.filter(([, input]) => input.method === 'synthetic')).toHaveLength(0);
  });

  it('checks teacher numbers on the selected complete argument and retains arithmetic warnings', () => {
    const { task } = fixtures[0];
    const checked = checkTeacherVariant(task, { a: '30' }, [], [], { command: createClassVariantCommand(task) });
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.warnings.some((warning) => warning.kind === 'heavier-value')).toBe(true);
      expect(argumentIntentIdentity(checked.variant.argument!)).toBe(argumentIntentIdentity(task.argument!));
    }
  });

  it('does not reuse a checked row for another source-bound selector with the same numbers', () => {
    const { task, generated } = fixtures[0];
    const variant = generated.variants[0];
    const set = newSet(task, { ...DEFAULT_CLASS_VARIANTS_SETTINGS, count: 2 }, [{ variant, source: 'generated' }], generated.preservation);
    const cache = createVariantCache();
    cache.checked.set(storedVariantKey(variant), variant);
    expect(storedSetStatus(set, set.basis, cache).kind).toBe('ready');
    const changed = { ...variant.argument!, sourceFingerprint: 'different-source' };
    const altered = { ...set, variants: [{ ...set.variants[0], sourceFingerprint: changed.sourceFingerprint }] };
    expect(storedSetStatus(altered, set.basis, cache).kind).toBe('checking');
    const checked = classVariantFromParams({ ...task, preservation: set.preservation }, variant.params, { argument: changed });
    expect(checked.ok).toBe(false);
  });
  it('revalidates current names without treating a rename as another preserved mathematical set', () => {
    const { task, generated } = fixtures[0];
    const set = newSet(
      task,
      { ...DEFAULT_CLASS_VARIANTS_SETTINGS, count: 4 },
      generated.variants.map((variant) => ({ variant, source: 'generated' })),
      generated.preservation,
    );
    const renamed = {
      ...task,
      preservation: set.preservation,
      scene: { ...task.scene, points: task.scene.points.map((point) => (point.id === 'A' ? { ...point, name: 'X' } : point)) },
    };
    expect(classVariantsBasis(renamed)).toBe(set.basis);
    const checked = classVariantFromParams(renamed, set.variants[0].params, { argument: pinnedRow(set, set.variants[0]).argument });
    expect(checked.ok).toBe(true);
  });
});
