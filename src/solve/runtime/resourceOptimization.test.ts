import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { nativeBoxProgramSourceTask } from '../sections/nativeBoxProgramSource.testSupport';
import { prepareOrdinarySection } from '../sections/ordinary';
import { immutable } from '../claim/identity';
import { SECTION_RULES } from '../sections/registry';
import { resourceClosureDecisionView } from '../claim/resourceClosureEncoding';
import { nativeSectionDomainView } from '../sections/nativeSectionDomain';
import { resourceClosureWitnessView } from '../claim/resourceClosure';
import { createFiniteCandidateRetentionLedger } from '../claim/finiteCompetition';
import * as browserSat from './browserSat';
import type { BrowserSatLedger } from './browserSat';
import {
  RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
  createResourceOptimizationContext,
  invalidateResourceOptimizationContext,
  resourceOptimizationCheckpoint,
  resourceOptimizationContextView,
  runResourceOptimizationPhase,
  createNativeSectionOptimizationRun,
  chargeResourceOptimizationAcquisition,
  resourceOptimizationRunContext,
  resourceOptimizationRunAccounting,
  runResourceOptimizationAcquisition,
  runNativeSectionOptimizationWorld,
  resourceOptimizationWorldView,
  resourceOptimizationWorldDelivery,
  executeNativeSectionOptimizationJob,
  type ResourceOptimizationBinding,
  type ResourceOptimizationContext,
} from './resourceOptimization';
import type {
  ResourceOptimizationRun,
  ResourceOptimizationWorld,
  ResourceOptimizationView,
  ResourceOptimizationLimits,
  NativeSectionOptimizationRequest,
} from './resourceOptimizationTypes';

const originalLocale = appLocale();
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale(originalLocale);
});

function create(options: { readonly wallMilliseconds?: number; readonly signal?: AbortSignal } = {}) {
  const admitted = createResourceOptimizationContext({
    binding: { requestKey: 'current-task', workerEpoch: 2, sequence: 1, locale: appLocale() },
    wallMilliseconds: options.wallMilliseconds ?? RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
    signal: options.signal,
  });
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  return admitted.context;
}

describe('finite optimization cumulative lifetime', () => {
  it('charges preparation and every later threshold against the same deadline', async () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const context = create({ wallMilliseconds: 100 });
    expect(resourceOptimizationCheckpoint(context)).toBe(true);
    now += 35;
    await Promise.resolve();
    expect(resourceOptimizationContextView(context).remainingMilliseconds).toBe(65);
    now += 40;
    await Promise.resolve();
    expect(resourceOptimizationContextView(context).remainingMilliseconds).toBe(25);
    now += 25;
    expect(resourceOptimizationCheckpoint(context)).toBe(false);
    expect(resourceOptimizationContextView(context)).toMatchObject({
      elapsedMilliseconds: 100,
      remainingMilliseconds: 0,
      status: 'deadline',
    });
  });

  it('subtracts queue and worker startup time captured by the outside service', () => {
    let now = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const deadlineAt = performance.timeOrigin + now + 100;
    now += 65;
    const admitted = createResourceOptimizationContext({
      binding: { requestKey: 'task', workerEpoch: 2, sequence: 1, locale: appLocale() },
      wallMilliseconds: 100,
      deadlineAt,
    });
    if (admitted.status !== 'ready') throw Error(admitted.reason);
    expect(resourceOptimizationContextView(admitted.context)).toMatchObject({
      elapsedMilliseconds: 65,
      remainingMilliseconds: 35,
      status: 'active',
    });
    now += 35;
    expect(resourceOptimizationCheckpoint(admitted.context)).toBe(false);
  });

  it('cannot use a future outside deadline to extend the admitted wall limit', () => {
    vi.spyOn(performance, 'now').mockReturnValue(100);
    const admitted = createResourceOptimizationContext({
      binding: { requestKey: 'task', workerEpoch: 2, sequence: 1, locale: appLocale() },
      wallMilliseconds: 100,
      deadlineAt: performance.timeOrigin + 1000,
    });
    if (admitted.status !== 'ready') throw Error(admitted.reason);
    expect(resourceOptimizationContextView(admitted.context).remainingMilliseconds).toBe(100);
  });

  it.each([0, 0.5, 1, 15, 100, RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS])(
    'honors every admitted wall limit at its exact boundary: %s',
    (wallMilliseconds) => {
      let now = 50;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const context = create({ wallMilliseconds });
      expect(resourceOptimizationCheckpoint(context)).toBe(wallMilliseconds > 0);
      now += wallMilliseconds;
      expect(resourceOptimizationCheckpoint(context)).toBe(false);
      expect(resourceOptimizationContextView(context).status).toBe('deadline');
    },
  );

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS + 1])(
    'rejects an invalid wall limit: %s',
    (wallMilliseconds) => {
      expect(
        createResourceOptimizationContext({
          binding: { requestKey: 'task', workerEpoch: 0, sequence: 0, locale: appLocale() },
          wallMilliseconds,
        }),
      ).toMatchObject({ status: 'unsupported' });
    },
  );

  it('owns the binding and preserves epoch invalidation permanently', () => {
    const binding: { -readonly [K in keyof ResourceOptimizationBinding]: ResourceOptimizationBinding[K] } = {
      requestKey: 'task-a',
      workerEpoch: 4,
      sequence: 2,
      locale: appLocale(),
    };
    const admitted = createResourceOptimizationContext({ binding, wallMilliseconds: 100 });
    if (admitted.status !== 'ready') throw Error(admitted.reason);
    binding.requestKey = 'task-b';
    binding.workerEpoch++;
    expect(resourceOptimizationContextView(admitted.context).binding).toEqual({
      requestKey: 'task-a',
      workerEpoch: 4,
      sequence: 2,
      locale: appLocale(),
    });
    invalidateResourceOptimizationContext(admitted.context);
    expect(resourceOptimizationCheckpoint(admitted.context)).toBe(false);
    expect(resourceOptimizationContextView(admitted.context).status).toBe('binding-changed');
  });

  it('does not revive a locale-invalidated context after the locale changes back', () => {
    const context = create();
    setAppLocale(appLocale() === 'ru' ? 'en' : 'ru');
    expect(resourceOptimizationCheckpoint(context)).toBe(false);
    setAppLocale(originalLocale);
    expect(resourceOptimizationCheckpoint(context)).toBe(false);
    expect(resourceOptimizationContextView(context).status).toBe('binding-changed');
  });

  it.each(['locale', 'source'] as const)('invalidates current applicability after a cutoff on %s replacement', (replacement) => {
    vi.spyOn(performance, 'now').mockReturnValue(100);
    const context = create({ wallMilliseconds: 0 });
    expect(resourceOptimizationContextView(context).status).toBe('deadline');
    if (replacement === 'locale') setAppLocale(appLocale() === 'ru' ? 'en' : 'ru');
    else invalidateResourceOptimizationContext(context);
    expect(resourceOptimizationContextView(context).status).toBe('binding-changed');
  });

  it('observes cancellation between awaited phases without granting a fresh budget', async () => {
    const controller = new AbortController();
    const context = create({ signal: controller.signal });
    await Promise.resolve();
    controller.abort();
    expect(resourceOptimizationCheckpoint(context)).toBe(false);
    expect(resourceOptimizationContextView(context)).toMatchObject({ status: 'cancelled', remainingMilliseconds: 0 });
  });

  it('does not create a context for an already foreign locale', () => {
    expect(
      createResourceOptimizationContext({
        binding: { requestKey: 'task', workerEpoch: 0, sequence: 0, locale: appLocale() === 'ru' ? 'en' : 'ru' },
        wallMilliseconds: 100,
      }),
    ).toMatchObject({ status: 'unsupported' });
  });

  it('refuses forged and structured-cloned context tokens', () => {
    const context = create();
    for (const foreign of [{}, structuredClone(context)])
      expect(() => resourceOptimizationContextView(foreign as ResourceOptimizationContext)).toThrow('Foreign finite optimization context');
  });

  it('does not extend the remaining budget if a clock observation moves backward', () => {
    let now = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const context = create({ wallMilliseconds: 100 });
    now = 150;
    expect(resourceOptimizationContextView(context).remainingMilliseconds).toBe(50);
    now = 125;
    expect(resourceOptimizationContextView(context).remainingMilliseconds).toBe(50);
  });

  it('reports only completed phases as completed, including time across awaits', async () => {
    let now = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const context = create({ wallMilliseconds: 100 });
    const value = await runResourceOptimizationPhase(context, 'source', async () => {
      now += 10;
      await Promise.resolve();
      now += 15;
      return 'untrusted-source-proposal';
    });
    expect(value).toBe('untrusted-source-proposal');
    expect(resourceOptimizationContextView(context).phases.source).toEqual({
      calls: 1,
      completed: 1,
      failed: 0,
      interrupted: 0,
      wallMilliseconds: 25,
    });
    expect(resourceOptimizationContextView(context).phases.publication.calls).toBe(0);
    expect(resourceOptimizationContextView(context).remainingMilliseconds).toBe(75);
  });

  it('refuses a returned proposal when the context changes inside an awaited callback', async () => {
    const context = create();
    await expect(
      runResourceOptimizationPhase(context, 'runtime', async () => {
        await Promise.resolve();
        invalidateResourceOptimizationContext(context);
        return { status: 'checked-unsat' };
      }),
    ).rejects.toMatchObject({ reason: 'binding-changed' });
    expect(resourceOptimizationContextView(context).phases.runtime).toMatchObject({
      calls: 1,
      completed: 0,
      failed: 0,
      interrupted: 1,
    });
  });

  it('records a failing callback without treating it as a completed mathematical phase', async () => {
    const context = create();
    await expect(
      runResourceOptimizationPhase(context, 'decode', () => {
        throw Error('Incomplete SAT model');
      }),
    ).rejects.toThrow('Incomplete SAT model');
    expect(resourceOptimizationContextView(context).phases.decode).toMatchObject({
      calls: 1,
      completed: 0,
      failed: 1,
      interrupted: 0,
    });
  });

  it('keeps previously issued accounting snapshots unchanged as the run advances', async () => {
    const context = create();
    const before = resourceOptimizationContextView(context);
    await runResourceOptimizationPhase(context, 'source', () => undefined);
    expect(before.phases.source.calls).toBe(0);
    expect(resourceOptimizationContextView(context).phases.source.calls).toBe(1);
    expect(() => Object.defineProperty(before.phases.source, 'calls', { value: 99 })).toThrow();
    expect(resourceOptimizationContextView(context).phases.source.calls).toBe(1);
  });

  it('does not execute a new phase after the whole-run deadline', async () => {
    const context = create({ wallMilliseconds: 0 });
    const operation = vi.fn();
    await expect(runResourceOptimizationPhase(context, 'compile', operation)).rejects.toMatchObject({ reason: 'deadline' });
    expect(operation).not.toHaveBeenCalled();
    expect(resourceOptimizationContextView(context).phases.compile.calls).toBe(0);
  });
});

/** A transport proposal only. Native source, core model checks and private receipt getters stay real. */
function proposalLedger(): BrowserSatLedger {
  return Object.freeze({
    phase: 'solve',
    wallMilliseconds: 0,
    phaseMilliseconds: Object.freeze({ load: 0, initialize: 0, add: 0, solve: 0, model: 0, proof: 0, release: 0 }),
    backendStatus: 0,
    proofStatus: 'not-run',
    slices: 0,
    conflictsReserved: 0,
    decisionsReserved: 0,
    clauses: 0,
    literals: 0,
    nativeInputBytes: 0,
    nativeBatchBytes: 0,
    cnfSerializationBytes: 0,
    proofBytes: 0,
    proofCapacityBytes: 0,
    proofInputBytes: 0,
    checkerInputBytes: 0,
    modelValues: 0,
    modelBytes: 0,
    jsBufferBytesPeak: 0,
    wasmMemoryBytes: 0,
    maximumWasmMemoryBytes: 256 * 1024 * 1024,
    resetBytes: 0,
    resetMilliseconds: 0,
    assetBytes: 0,
  });
}
/** The native box program of a section question, with the authenticated ordinary source that a world job requires. */
function ordinaryBoxTask(dimensions: readonly [string, string, string], renamed = false) {
  const native = nativeBoxProgramSourceTask(dimensions, renamed);
  if (!native.input) throw Error('The native box task has no solve input');
  const ordinary = prepareOrdinarySection(native.input, 'section');
  if (ordinary.status !== 'ready') throw Error(ordinary.reason);
  return immutable({ ...native, source: ordinary.source, ordinary: ordinary.ordinary });
}
function optimizationRun(
  options: {
    readonly decisions?: number;
    readonly sequence?: number;
    readonly requestKey?: string;
    readonly limits?: ResourceOptimizationLimits;
    readonly signal?: AbortSignal;
  } = {},
) {
  const created = createNativeSectionOptimizationRun({
    binding: {
      requestKey: options.requestKey ?? 'current-native-box',
      workerEpoch: 3,
      sequence: options.sequence ?? 1,
      locale: appLocale(),
    },
    profile: 'native-box-diagonal-ground-v1',
    goalContract: 'unqualified-section-area',
    wallMilliseconds: RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
    deadlineAt: performance.timeOrigin + performance.now() + RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
    signal: options.signal,
    limits: { ...options.limits, decisions: options.decisions ?? options.limits?.decisions ?? 5 },
  });
  if (created.status !== 'ready') throw Error(created.reason);
  return created.run;
}
async function freshWorld(run: ResourceOptimizationRun, onProgress?: (view: ResourceOptimizationView) => void) {
  const task = await runResourceOptimizationAcquisition(run, () => ordinaryBoxTask(['2', '3', '7'], true));
  const result = await runNativeSectionOptimizationWorld(run, { task, sourceLabel: 'fresh-current-input' }, onProgress);
  return { ...result, task };
}

describe('current-input finite native optimization', () => {
  it.each(['work', 'bytes'] as const)('keeps a zero initial closure %s allowance tighter than the parent decoder budget', async (field) => {
    const backend = vi
      .spyOn(browserSat, 'runBrowserSatDecision')
      .mockResolvedValue({ status: 'inconclusive', reason: 'limit', ledger: proposalLedger() });
    const { view } = await freshWorld(optimizationRun({ limits: { decoding: { closureLimits: { [field]: 0 } } } }));
    expect(view.stop?.code).toBe('initial-witness-budget');
    expect(view.mathematical?.completion).toBe('no-incumbent');
    expect(view.publication).toBeUndefined();
    expect(view.accounting.native?.applications).toBe(0);
    expect(view.accounting.publication?.applications).toBe(0);
    expect(backend).not.toHaveBeenCalled();
  });

  it('retains a genuinely checked source, raw witness and published native incumbent on backend UNKNOWN', async () => {
    const proposal = vi
      .spyOn(browserSat, 'runBrowserSatDecision')
      .mockResolvedValue({ status: 'inconclusive', reason: 'limit', ledger: proposalLedger() });
    const run = optimizationRun();
    const { world, view, task } = await freshWorld(run);
    expect(view.stop?.code, view.stop?.diagnostic).toBe('runtime-inconclusive');
    expect(proposal).toHaveBeenCalledTimes(1);
    expect(view.status).toBe('inconclusive');
    expect(view.scope?.metric).toBe('captured-ground-rule-count-v1');
    expect(view.scope?.coverage.generation).toBe('unknown');
    expect(view.scope?.globalOptimality).toBe('not-claimed');
    expect(view.mathematical?.lowerBound).toBe(0);
    expect(view.mathematical?.upperBound).toBeGreaterThan(0);
    expect(view.publication?.cost).toBe(view.mathematical?.upperBound);
    expect(view.publication?.evidence.replayLanguage).toBe('acyclic-program-v1');
    expect(view.publication?.solution.steps.length).toBeGreaterThan(0);
    const delivered = resourceOptimizationWorldDelivery(world, run);
    const receipt = delivered.observation;
    expect(receipt.status).toBe('current');
    expect(delivered.view.sourceObservation).toBe('current');
    expect(delivered.view.accounting.native!.work).toBeGreaterThan(view.accounting.native!.work);
    if (receipt.status !== 'current' || !receipt.domain || !receipt.witness || !receipt.program || !receipt.publication)
      throw Error('Missing real checked world receipts');
    expect(receipt.task).toBe(task);
    expect(receipt.programView?.task).toBe(task);
    expect(receipt.publicationView?.program).toBe(receipt.program);
    const domain = nativeSectionDomainView(receipt.domain);
    if (domain.status !== 'ready') throw Error(domain.reason);
    expect(resourceClosureWitnessView(domain.view.problem, receipt.witness).cost).toBe(view.publication!.cost);
    expect(receipt.checkedPrice?.cost).toBe(receipt.witness.usedResources.length);
    expect(receipt.currentTeachingCost).toBe('not-certified');
    const exhaustedObserver = optimizationRun({ sequence: 2, decisions: 0, limits: { native: { work: 0 } } });
    const stopped = resourceOptimizationWorldDelivery(world, exhaustedObserver);
    expect(stopped.observation.status).toBe('inconclusive');
    expect(stopped.view.sourceObservation).toBe('historical');
    expect(stopped.view.stop?.code).toBe('native-budget');
    expect(stopped.view.publication).toBeDefined();
    expect(resourceOptimizationContextView(resourceOptimizationRunContext(run)).status).toBe('active');
  });

  it('never raises a lower bound from a forged status-shaped UNSAT receipt', async () => {
    vi.spyOn(browserSat, 'runBrowserSatDecision').mockResolvedValue({
      status: 'checked-unsat',
      receipt: {} as browserSat.BrowserSatUnsatReceipt,
      ledger: proposalLedger(),
    });
    const { view } = await freshWorld(optimizationRun());
    expect(view.stop?.code).toBe('runtime-verification-failed');
    expect(view.mathematical?.lowerBound).toBe(0);
    expect(view.mathematical?.lowerEvidence).toBe('nonnegative-unit-prices');
    expect(view.publication?.cost).toBe(view.mathematical?.upperBound);
  });

  it('checks a complete SAT proposal before replacing the genuine incumbent', async () => {
    vi.spyOn(browserSat, 'runBrowserSatDecision').mockImplementation(async (decision) => ({
      status: 'sat',
      model: { binding: resourceClosureDecisionView(decision).binding, values: [] },
      ledger: proposalLedger(),
    }));
    const { view } = await freshWorld(optimizationRun());
    expect(view.stop?.code).toBe('assignment-rejected');
    expect(view.mathematical?.lowerBound).toBe(0);
    expect(view.publication?.cost).toBe(view.mathematical?.upperBound);
    expect(view.accounting.decisions[0].status).toBe('verification-failed');
  });

  it('preserves the checked publication after deadline and authenticates it with a fresh observation allowance', async () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const backend = vi
      .spyOn(browserSat, 'runBrowserSatDecision')
      .mockResolvedValue({ status: 'inconclusive', reason: 'limit', ledger: proposalLedger() });
    const run = optimizationRun();
    let published: ResourceOptimizationView | undefined;
    const result = await freshWorld(run, (view) => {
      if (!published && view.publication) {
        published = view;
        now += RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS;
      }
    });
    expect(published?.publication).toBeDefined();
    expect(result.view.stop?.code).toBe('deadline');
    expect(result.view.sourceObservation).toBe('historical');
    expect(result.view.publication?.cost).toBe(published!.publication!.cost);
    expect(backend).not.toHaveBeenCalled();
    const stopped = resourceOptimizationWorldDelivery(result.world, run);
    expect(stopped.observation.status).toBe('inconclusive');
    expect(stopped.view.sourceObservation).toBe('historical');
    expect(stopped.view.stop?.code).toBe('deadline');
    expect(stopped.view.publication).toBeDefined();
    const observation = optimizationRun({ sequence: 2, decisions: 0 });
    const current = resourceOptimizationWorldView(result.world, observation);
    expect(current.status).toBe('current');
    expect(current.view?.binding.sequence).toBe(1);
  });

  it.each(['locale', 'source', 'epoch'] as const)('refuses current results after %s changes inside a progress callback', async (change) => {
    vi.spyOn(browserSat, 'runBrowserSatDecision').mockResolvedValue({ status: 'inconclusive', reason: 'limit', ledger: proposalLedger() });
    const run = optimizationRun();
    let changed = false;
    const result = await freshWorld(run, (view) => {
      if (changed || !view.publication) return;
      changed = true;
      if (change === 'locale') setAppLocale(appLocale() === 'ru' ? 'en' : 'ru');
      else if (change === 'epoch') invalidateResourceOptimizationContext(resourceOptimizationRunContext(run));
      else {
        const rule = SECTION_RULES.find((entry) => entry.id === 'metric.pythagoras')!;
        vi.spyOn(rule, 'check').mockReturnValue(null);
      }
    });
    expect(changed).toBe(true);
    expect(result.view.status).toBe('binding-changed');
    expect(result.view.mathematical).toBeUndefined();
    expect(result.view.publication).toBeUndefined();
    const delivered = resourceOptimizationWorldDelivery(result.world, run);
    expect(delivered.view.sourceObservation).toBe('invalidated');
    expect(delivered.view.mathematical).toBeUndefined();
    expect(delivered.view.publication).toBeUndefined();
  });

  it('preserves an admission deadline when no intact source task exists for final observation', async () => {
    const job = await executeNativeSectionOptimizationJob({
      binding: { requestKey: 'unstarted-native-source', workerEpoch: 3, sequence: 1, locale: appLocale() },
      profile: 'native-box-diagonal-ground-v1',
      kind: 'section',
      input: {} as NativeSectionOptimizationRequest['input'],
      goalContract: 'unqualified-section-area',
      wallMilliseconds: 0,
      deadlineAt: performance.timeOrigin + performance.now(),
    });
    const delivered = resourceOptimizationWorldDelivery(job.world, job.run);
    expect(delivered.observation.status).toBe('unsupported');
    expect(delivered.view.stop?.code).toBe('deadline');
    expect(delivered.view.sourceObservation).toBe('not-admitted');
    expect(delivered.view.status).toBe('inconclusive');
  });

  it.each(['deadline', 'cancelled'] as const)(
    'marks retained evidence historical when source changes and %s prevents reauthentication',
    async (cutoff) => {
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const controller = new AbortController();
      const run = optimizationRun({ signal: controller.signal });
      let changed = false;
      const result = await freshWorld(run, (view) => {
        if (changed || !view.publication) return;
        changed = true;
        const rule = SECTION_RULES.find((entry) => entry.id === 'metric.pythagoras')!;
        vi.spyOn(rule, 'check').mockReturnValue(null);
        if (cutoff === 'deadline') now += RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS;
        else controller.abort();
      });
      expect(changed).toBe(true);
      expect(result.view.stop?.code).toBe(cutoff);
      expect(result.view.sourceObservation).toBe('historical');
      expect(result.view.publication).toBeDefined();
      expect(result.view.mathematical?.upperBound).toBeGreaterThan(0);
      const observation = optimizationRun({ sequence: 2, decisions: 0 });
      expect(resourceOptimizationWorldView(result.world, observation).status).toBe('unsupported');
    },
  );

  it('charges publication observations against the same native allowance after a checked incumbent is emitted', async () => {
    let issuedWork: number | undefined;
    await freshWorld(optimizationRun({ decisions: 0 }), (view) => {
      if (view.publication) issuedWork ??= view.accounting.native!.work;
    });
    expect(issuedWork).toBeGreaterThan(0);
    const run = optimizationRun({ decisions: 0, limits: { native: { work: issuedWork! } } });
    const result = await freshWorld(run, () => undefined);
    expect(result.view.stop?.code).toBe('native-budget');
    expect(result.view.sourceObservation).toBe('historical');
    expect(result.view.publication).toBeDefined();
    expect(result.view.accounting.native!.work).toBeGreaterThan(issuedWork!);
    const delivered = resourceOptimizationWorldDelivery(result.world, run);
    expect(delivered.view.stop?.code).toBe('native-budget');
    expect(delivered.view.sourceObservation).toBe('historical');
    expect(delivered.view.publication).toBeDefined();
  });

  it.each(['deadline', 'cancelled'] as const)(
    'keeps backend-cutoff evidence historical when source changes before %s without a progress callback',
    async (cutoff) => {
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const controller = new AbortController();
      const backend = vi.spyOn(browserSat, 'runBrowserSatDecision').mockImplementation(async () => {
        const rule = SECTION_RULES.find((entry) => entry.id === 'metric.pythagoras')!;
        vi.spyOn(rule, 'check').mockReturnValue(null);
        if (cutoff === 'deadline') now += RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS;
        else controller.abort();
        return { status: 'inconclusive', reason: 'limit', ledger: proposalLedger() };
      });
      const result = await freshWorld(optimizationRun({ signal: controller.signal }));
      expect(backend).toHaveBeenCalledTimes(1);
      expect(result.view.stop?.code).toBe(cutoff);
      expect(result.view.sourceObservation).toBe('historical');
      expect(result.view.publication).toBeDefined();
      expect(result.view.mathematical?.upperBound).toBeGreaterThan(0);
      const observation = optimizationRun({ sequence: 2, decisions: 0 });
      expect(resourceOptimizationWorldView(result.world, observation).status).toBe('unsupported');
    },
  );

  it('uses one deadline across acquisition and later world calls without refreshing the wallet', async () => {
    let now = 500;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const run = optimizationRun({ decisions: 0 });
    const task = await runResourceOptimizationAcquisition(run, () => ordinaryBoxTask(['2', '3', '7']));
    const first = await runNativeSectionOptimizationWorld(run, { task });
    expect(first.view.publication).toBeDefined();
    const spent = resourceOptimizationRunAccounting(run);
    await expect(
      runResourceOptimizationAcquisition(run, () => {
        now += RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS;
      }),
    ).rejects.toMatchObject({ reason: 'deadline' });
    const stopped = await runNativeSectionOptimizationWorld(run, { task });
    expect(stopped.view.stop?.code).toBe('deadline');
    const after = resourceOptimizationRunAccounting(run);
    expect(after.source).toEqual(spent.source);
    expect(after.native).toEqual(spent.native);
    expect(after.context!.wallMilliseconds).toBe(RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS);
  });

  it('keeps worlds from different original inputs out of a common run even when point IDs match', async () => {
    const run = optimizationRun({ decisions: 0 });
    const firstTask = await runResourceOptimizationAcquisition(run, () => ordinaryBoxTask(['2', '3', '7']));
    const first = await runNativeSectionOptimizationWorld(run, { task: firstTask });
    expect(first.view.publication).toBeDefined();
    const otherTask = await runResourceOptimizationAcquisition(run, () => ordinaryBoxTask(['2', '3', '8']));
    const other = await runNativeSectionOptimizationWorld(run, { task: otherTask });
    expect(other.view.status).toBe('binding-changed');
    expect(other.view.mathematical).toBeUndefined();
    expect(other.view.publication).toBeUndefined();
  });

  it('does not reconstruct a live world receipt from a copied token or published data', async () => {
    const run = optimizationRun({ decisions: 0 });
    const result = await freshWorld(run);
    expect(result.view.publication).toBeDefined();
    for (const copied of [{}, structuredClone(result.world)])
      expect(resourceOptimizationWorldView(copied as ResourceOptimizationWorld, run).status).toBe('unsupported');
  });

  it('keeps a checked world historical after the same command acquisition child stops', async () => {
    const run = optimizationRun({ decisions: 0, limits: { acquisition: { retainedCandidates: 0 } } });
    const result = await freshWorld(run);
    expect(result.view.publication).toBeDefined();
    const retained = createFiniteCandidateRetentionLedger(() => {});
    retained.retained = 1;
    expect(chargeResourceOptimizationAcquisition(run, { retention: retained }).status).toBe('inconclusive');
    const before = resourceOptimizationRunAccounting(run);
    expect(before.context!.status).toBe('active');
    expect(resourceOptimizationWorldView(result.world, run).status).toBe('inconclusive');
    const after = resourceOptimizationRunAccounting(run);
    expect(after.native).toEqual(before.native);
    expect(after.domain).toEqual(before.domain);
    expect(after.source).toEqual(before.source);
    expect(result.view.publication).toBeDefined();
  });
});
