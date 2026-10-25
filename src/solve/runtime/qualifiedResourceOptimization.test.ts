import { afterEach, describe, expect, it, vi } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { canonicalFaces } from '../solveInputFaces';
import { immutable } from '../claim/identity';
import { QUALIFIED_DEMAND_LIMITS } from '../claim/qualifiedDemand';
import { RESOURCE_CLOSURE_LIMITS } from '../claim/resourceClosure';
import { EXPLORATION_LIMITS } from '../exploration/types';
import { NATIVE_PROGRAM_MATERIALIZE_LIMITS } from '../sections/nativeProgramCatalogue';
import { createNativeBoxProgramSource, NATIVE_BOX_PROGRAM_PROFILE, nativeBoxProgramSourceStats } from '../sections/nativeBoxProgramSource';
import { nativeBoxProgramSourceTask } from '../sections/nativeBoxProgramSource.testSupport';
import { nativeSectionProgramStats } from '../sections/nativeSectionProgram';
import * as nativePublication from '../sections/finalize';
import {
  createQualifiedNativeSectionExecutionRun,
  acquireResourceOptimizationNativeSectionExplorationSource,
  createNativeSectionOptimizationRun,
  resourceOptimizationNativeBoxProgramSourceDescriptorView,
  resourceOptimizationRunAccounting,
  resourceOptimizationRunFailure,
  createResourceOptimizationQualifiedNativeSectionQuery,
  runQualifiedNativeSectionContinuation,
  resourceOptimizationQualifiedNativeSectionProgramView,
  resourceOptimizationNativeSectionProgramView,
  checkResourceOptimizationNativeSectionProgram,
  resourceOptimizationNativeSectionRuleActionRequirements,
  presentResourceOptimizationNativeSectionRuleAction,
  resourceOptimizationNativeSectionRuleActionView,
  sealResourceOptimizationQualifiedNativeSectionCommitment,
  sealResourceOptimizationQualifiedNativeSectionPrefix,
  publishResourceOptimizationSectionProgram,
  resourceOptimizationSectionPublicationView,
} from './resourceOptimization';
import type { ResourceOptimizationLimits } from './resourceOptimizationTypes';

const originalLocale = appLocale();
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale(originalLocale);
});
function run(limits?: ResourceOptimizationLimits, signal?: AbortSignal) {
  const made = createQualifiedNativeSectionExecutionRun({
    binding: { requestKey: 'qualified-task', sequence: 1, workerEpoch: 1, locale: appLocale() },
    wallMilliseconds: 30000,
    deadlineAt: performance.timeOrigin + performance.now() + 30000,
    limits,
    signal,
  });
  if (made.status !== 'ready') throw Error(made.reason);
  return made.run;
}
function source() {
  const made = createNativeBoxProgramSource({ task: nativeBoxProgramSourceTask(), profile: NATIVE_BOX_PROGRAM_PROFILE });
  if (made.status !== 'ready') throw Error(made.reason);
  return made.source;
}

describe('qualified command resource wallet', () => {
  it('charges repeated source reads cumulatively and starts each later command from its own baseline', () => {
    const native = source(),
      first = run(),
      before = nativeBoxProgramSourceStats(native);
    expect(resourceOptimizationNativeBoxProgramSourceDescriptorView(first, native).status).toBe('ready');
    const once = resourceOptimizationRunAccounting(first);
    expect(once.source!.work).toBe(nativeBoxProgramSourceStats(native).work - before.work);
    expect(resourceOptimizationNativeBoxProgramSourceDescriptorView(first, native).status).toBe('ready');
    const twice = resourceOptimizationRunAccounting(first);
    expect(twice.source!.work).toBeGreaterThan(once.source!.work);
    const later = run(),
      baseline = nativeBoxProgramSourceStats(native);
    expect(resourceOptimizationNativeBoxProgramSourceDescriptorView(later, native).status).toBe('ready');
    expect(resourceOptimizationRunAccounting(later).source!.work).toBe(nativeBoxProgramSourceStats(native).work - baseline.work);
    expect(resourceOptimizationRunAccounting(first).source).toEqual(twice.source);
    expect(resourceOptimizationRunAccounting(first).qualification).toEqual(twice.qualification);
    expect(Object.isFrozen(twice.source)).toBe(true);
  });

  it('does not reset a tightened source allowance between reads', () => {
    // A cold read also pays the one-time validation, so the allowance is measured on a source of its own
    // and spent on another cold one; a later read of a warmed source costs less than the cold first.
    const probe = run();
    resourceOptimizationNativeBoxProgramSourceDescriptorView(probe, source());
    const capacity = resourceOptimizationRunAccounting(probe).source!.work;
    const native = source(),
      command = run({ source: { work: capacity } });
    expect(resourceOptimizationNativeBoxProgramSourceDescriptorView(command, native).status).toBe('ready');
    expect(resourceOptimizationNativeBoxProgramSourceDescriptorView(command, native).status).toBe('inconclusive');
    const retained = resourceOptimizationRunAccounting(command).source!;
    expect(retained.work).toBeGreaterThan(0);
    expect(resourceOptimizationNativeBoxProgramSourceDescriptorView(command, native).status).toBe('inconclusive');
    expect(resourceOptimizationRunAccounting(command).source!.work).toBeGreaterThanOrEqual(retained.work);
  });

  it('keeps cancelled accounting historical without issuing another source read', () => {
    const native = source(),
      abort = new AbortController(),
      command = run(undefined, abort.signal);
    resourceOptimizationNativeBoxProgramSourceDescriptorView(command, native);
    abort.abort();
    const before = nativeBoxProgramSourceStats(native),
      historical = resourceOptimizationRunAccounting(command);
    expect(historical.context!.status).toBe('cancelled');
    expect(() => resourceOptimizationNativeBoxProgramSourceDescriptorView(command, native)).toThrow();
    expect(nativeBoxProgramSourceStats(native)).toEqual(before);
    expect(resourceOptimizationRunAccounting(command).source).toEqual(historical.source);
  });

  it('rejects raw headers and cannot turn an idle historical command into fresh authority', () => {
    let now = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const command = run();
    now += 30001;
    expect(resourceOptimizationRunAccounting(command).context!.status).toBe('deadline');
    expect(resourceOptimizationRunAccounting(run()).context!.status).toBe('active');
    const raw = createNativeSectionOptimizationRun({
      binding: { requestKey: 'raw-task', sequence: 1, workerEpoch: 1, locale: appLocale() },
      wallMilliseconds: 30000,
      deadlineAt: performance.timeOrigin + performance.now() + 30000,
      profile: NATIVE_BOX_PROGRAM_PROFILE,
      goalContract: 'unqualified-section-area',
    });
    if (raw.status !== 'ready') throw Error(raw.reason);
    expect(() => resourceOptimizationNativeBoxProgramSourceDescriptorView(raw.run, source())).toThrow('qualified execution run');
  });

  it('accounts conditional checking, action rendering, local choices, fresh replay and publication in one command', async () => {
    const native = source(),
      command = run();
    resourceOptimizationNativeBoxProgramSourceDescriptorView(command, native);
    const query = createResourceOptimizationQualifiedNativeSectionQuery(command, {
      source: native,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
    });
    if (query.status !== 'ready') throw Error(query.reason);
    const result = await runQualifiedNativeSectionContinuation(command, query.domain);
    if (result.status !== 'checked') throw Error(result.reason);
    expect(result.optimality).toBe('not-claimed');
    const qualified = resourceOptimizationQualifiedNativeSectionProgramView(command, result.program),
      checked = resourceOptimizationNativeSectionProgramView(command, qualified.finalProgram),
      goal = checked.proof.applications.find((app) => app.id === checked.proof.root.app)!,
      areaRoles = goal.premises.filter(
        (reference) =>
          checked.proof.applications.find((app) => app.id === reference.app)!.outputs[reference.output].kind === 'polygon-area-sq',
      );
    expect(areaRoles).toHaveLength(1);
    const producer = checked.proof.applications.find((app) => app.id === areaRoles[0].app)!;
    expect(producer.rule).toBe('section.area-rectangle');
    const selection = {
      program: qualified.finalProgram,
      applications: [producer.id, goal.id],
      selectedOutput: checked.proof.root,
      activeOutputs: [checked.proof.root],
    };
    const requirements = resourceOptimizationNativeSectionRuleActionRequirements(command, selection);
    if (requirements.status !== 'supported') throw Error(requirements.reason);
    const action = presentResourceOptimizationNativeSectionRuleAction(command, {
      ...selection,
      knownBoundary: requirements.requiredRefs,
      knownSources: requirements.requiredSources,
    });
    if (action.status !== 'audited') throw Error(action.reason);
    expect(resourceOptimizationNativeSectionRuleActionView(command, action.action).produced.length).toBeGreaterThan(0);
    expect(
      sealResourceOptimizationQualifiedNativeSectionCommitment(command, {
        source: native,
        program: qualified.finalProgram,
        applications: selection.applications,
        selectedOutput: checked.proof.root,
      }).status,
    ).toBe('sealed');
    const fresh = checkResourceOptimizationNativeSectionProgram(command, {
      task: checked.task,
      candidate: checked.candidate,
      store: checked.store,
    });
    if (fresh.status !== 'checked') throw Error(fresh.reason);
    const baseline = nativeSectionProgramStats(fresh.program),
      beforeSeal = resourceOptimizationRunAccounting(command).native!;
    expect(
      sealResourceOptimizationQualifiedNativeSectionPrefix(command, {
        source: native,
        program: fresh.program,
        performed: [checked.proof.root],
      }).status,
    ).toBe('sealed');
    resourceOptimizationNativeSectionProgramView(command, fresh.program);
    const afterSeal = resourceOptimizationRunAccounting(command).native!,
      final = nativeSectionProgramStats(fresh.program);
    expect(afterSeal.work - beforeSeal.work).toBe(final.work - baseline.work);
    const publication = publishResourceOptimizationSectionProgram(command, fresh.program);
    if (publication.status !== 'published') throw Error(publication.reason);
    expect(resourceOptimizationSectionPublicationView(command, publication.publication).program).toBe(fresh.program);
    const accounting = resourceOptimizationRunAccounting(command);
    expect(accounting.qualification!.compiler.work).toBeGreaterThan(0);
    expect(accounting.qualification!.adapter.work).toBeGreaterThan(0);
    expect(accounting.qualification!.conversion.work).toBeGreaterThan(0);
    expect(accounting.admission!.work).toBeGreaterThan(0);
    expect(accounting.native!.replayOperations).toBeGreaterThan(0);
    expect(accounting.publication!.physicalRows).toBeGreaterThan(0);
    expect(accounting.materialization!.work).toBeGreaterThan(0);
  });

  it('captures native in-flight work before a command budget stops checking', async () => {
    const native = source(),
      command = run({ native: { work: 0 } });
    const query = createResourceOptimizationQualifiedNativeSectionQuery(command, {
      source: native,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
    });
    if (query.status !== 'ready') throw Error(query.reason);
    await expect(runQualifiedNativeSectionContinuation(command, query.domain)).rejects.toThrow('native allowance');
    const spent = resourceOptimizationRunAccounting(command);
    expect(spent.native!.work).toBeGreaterThan(0);
    expect(() => resourceOptimizationNativeBoxProgramSourceDescriptorView(command, native)).toThrow('native allowance');
    expect(resourceOptimizationRunAccounting(command).native).toEqual(spent.native);
  });
  it('retains actual publisher debits when a later genuine checkpoint throws', async () => {
    const native = source(),
      command = run();
    const query = createResourceOptimizationQualifiedNativeSectionQuery(command, {
      source: native,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
    });
    if (query.status !== 'ready') throw Error(query.reason);
    const completed = await runQualifiedNativeSectionContinuation(command, query.domain);
    if (completed.status !== 'checked') throw Error(completed.reason);
    const program = resourceOptimizationQualifiedNativeSectionProgramView(command, completed.program).finalProgram;
    const actual = nativePublication.publishNativeSectionProgram;
    let observedWork = false;
    const failing = vi.spyOn(nativePublication, 'publishNativeSectionProgram').mockImplementation((candidate, options = {}) =>
      actual(candidate, {
        ...options,
        observe: (stats) => {
          options.observe?.(stats);
          observedWork ||= Object.values(stats).some((amount) => amount > 0);
        },
        checkpoint: () => {
          if (observedWork) throw Error('Injected publication checkpoint failure after committed work');
          return options.checkpoint?.() ?? true;
        },
      }),
    );
    expect(() => publishResourceOptimizationSectionProgram(command, program)).toThrow('after committed work');
    expect(observedWork).toBe(true);
    const failed = resourceOptimizationRunAccounting(command).publication!;
    expect(Object.values(failed).some((amount) => amount > 0)).toBe(true);
    failing.mockRestore();
    const retried = publishResourceOptimizationSectionProgram(command, program);
    if (retried.status !== 'published') throw Error(retried.reason);
    const total = resourceOptimizationRunAccounting(command).publication!;
    for (const key of Object.keys(total) as (keyof typeof total)[]) expect(total[key]).toBe(failed[key] + retried.stats[key]);
  });

  it.each([0, 1, 16, 256])('retains rejected backend admission work across repeated continuations with cap %s', async (capacity) => {
    const native = source(),
      command = run({ admission: { work: capacity } });
    const query = createResourceOptimizationQualifiedNativeSectionQuery(command, {
      source: native,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
    });
    if (query.status !== 'ready') throw Error(query.reason);
    const first = await runQualifiedNativeSectionContinuation(command, query.domain);
    expect(first.status).toBe('inconclusive');
    const spent = resourceOptimizationRunAccounting(command).admission!;
    if (capacity > 0) expect(spent.work).toBeGreaterThan(0);
    const second = await runQualifiedNativeSectionContinuation(command, query.domain);
    expect(second.status).toBe('inconclusive');
    const total = resourceOptimizationRunAccounting(command).admission!;
    expect(total.work).toBeGreaterThanOrEqual(spent.work);
    expect(total.work).toBeLessThanOrEqual(capacity);
  });

  it.each([0, 1, 16, 256])('retains conversion work independently of backend admission with cap %s', async (capacity) => {
    const native = source(),
      command = run({ qualification: { conversion: { work: capacity } } });
    const query = createResourceOptimizationQualifiedNativeSectionQuery(command, {
      source: native,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
    });
    if (query.status !== 'ready') throw Error(query.reason);
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await runQualifiedNativeSectionContinuation(command, query.domain);
      expect(result.status).toBe('inconclusive');
      const spent = resourceOptimizationRunAccounting(command);
      expect(spent.qualification!.conversion.work).toBeLessThanOrEqual(capacity);
      expect(spent.admission!.work).toBe(0);
    }
  });

  it.each([0, 1, 16, 256])('keeps the tightened command capture allowance sticky at %s', (capacity) => {
    const native = source(),
      command = run({ qualification: { capture: { work: capacity, bytes: capacity } } });
    const query = () =>
      createResourceOptimizationQualifiedNativeSectionQuery(command, {
        source: native,
        intent: { kind: 'section-area', areaMethod: 'rectangle' },
      });
    expect(query).toThrow('capture allowance');
    const spent = resourceOptimizationRunAccounting(command).qualification!.capture;
    expect(spent.work > capacity || spent.bytes > capacity).toBe(true);
    expect(query).toThrow('capture allowance');
    expect(resourceOptimizationRunAccounting(command).qualification!.capture).toEqual(spent);
  });

  it('issues a run failure only for the exact error its own exhausted wallet threw', () => {
    const native = source(),
      query = (command: ReturnType<typeof run>) =>
        createResourceOptimizationQualifiedNativeSectionQuery(command, {
          source: native,
          intent: { kind: 'section-area', areaMethod: 'rectangle' },
        });
    const exhausted = run({ qualification: { attempts: { compilations: 0 } } }),
      other = run({ qualification: { attempts: { compilations: 0 } } });
    let genuine: unknown, foreign: unknown;
    try {
      query(exhausted);
    } catch (error) {
      genuine = error;
    }
    try {
      query(other);
    } catch (error) {
      foreign = error;
    }
    expect(resourceOptimizationRunFailure(exhausted, genuine)).toMatchObject({ code: 'domain-budget' });
    expect(Object.isFrozen(resourceOptimizationRunFailure(exhausted, genuine))).toBe(true);
    // A failure issued by another run's wallet is not this run's own.
    expect(resourceOptimizationRunFailure(exhausted, foreign)).toBeUndefined();
    const failure = resourceOptimizationRunFailure(exhausted, genuine)!;
    for (const forged of [
      Error('compilations attempt allowance'),
      { code: failure.code, diagnostic: failure.diagnostic },
      Object.assign(Error(failure.diagnostic), { failure }),
      Object.create(genuine as object),
      undefined,
      null,
      'domain-budget',
    ])
      expect(resourceOptimizationRunFailure(exhausted, forged)).toBeUndefined();
    // A run that is not halted issues nothing, whatever it is shown.
    expect(resourceOptimizationRunFailure(run(), genuine)).toBeUndefined();
  });

  it('retains one authentic native acquisition debit after its producer deliberately closes', async () => {
    const input = nativeBoxProgramSourceTask(['2', '3', '7'], true).input!,
      command = run();
    const prepared = await acquireResourceOptimizationNativeSectionExplorationSource(command, input);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const spent = resourceOptimizationRunAccounting(command).acquisition!;
    expect(spent.status).toBe('active');
    expect(spent.totals.acquisitionHandles).toBe(1);
    expect(spent.totals.proposalUnits).toBeGreaterThan(0);
    expect(resourceOptimizationNativeBoxProgramSourceDescriptorView(command, prepared.source).status).toBe('ready');
    expect(resourceOptimizationRunAccounting(command).acquisition).toEqual(spent);
  });

  it.each([0, 1, 16, 256])('retains failed native preparation prefixes and never renews the command child at %s', async (capacity) => {
    const input = nativeBoxProgramSourceTask(['2', '3', '7'], true).input!,
      command = run({ source: { work: 0 }, acquisition: { acquisitionHandles: 1, proposalUnits: capacity } });
    let previous = resourceOptimizationRunAccounting(command).acquisition!;
    for (let attempt = 0; attempt < 3; attempt++) {
      let prepared: Awaited<ReturnType<typeof acquireResourceOptimizationNativeSectionExplorationSource>> | undefined;
      try {
        prepared = await acquireResourceOptimizationNativeSectionExplorationSource(command, input);
      } catch {
        /* The sticky command stop can reject before another producer opens. */
      }
      expect(prepared?.status).not.toBe('ready');
      const current = resourceOptimizationRunAccounting(command).acquisition!;
      expect(current.totals.acquisitionHandles).toBeGreaterThan(0);
      if (capacity === 256 && attempt === 0) expect(current.totals.proposalUnits).toBeGreaterThan(0);
      expect(current.totals.proposalUnits).toBeGreaterThanOrEqual(previous.totals.proposalUnits);
      if (previous.status !== 'active') expect(current).toEqual(previous);
      previous = current;
    }
    expect(previous.status).toBe('inconclusive');
    expect(previous.totals.acquisitionHandles).toBeLessThanOrEqual(2);
  });

  it.each([undefined, null, { kind: 'plain' }] as const)('accepts the native plain default for scale %s', async (scale) => {
    const template = nativeBoxProgramSourceTask(['2', '3', '7'], true),
      task = immutable({ ...template, input: { ...template.input!, scale } });
    const made = createNativeBoxProgramSource({ task, profile: NATIVE_BOX_PROGRAM_PROFILE });
    if (made.status !== 'ready') throw Error(made.reason);
    expect(resourceOptimizationNativeBoxProgramSourceDescriptorView(run(), made.source).status).toBe('ready');
    const acquired = await acquireResourceOptimizationNativeSectionExplorationSource(run(), task.input);
    expect(acquired.status, 'reason' in acquired ? acquired.reason : '').toBe('ready');
  });

  it.each([0, 1, 2, EXPLORATION_LIMITS.jobs])(
    'bounds command compilation attempts including the next rejected attempt at %s',
    (capacity) => {
      const native = source(),
        command = run({ qualification: { attempts: { compilations: capacity } } });
      const query = () =>
        createResourceOptimizationQualifiedNativeSectionQuery(command, {
          source: native,
          intent: { kind: 'section-area', areaMethod: 'rectangle' },
        });
      for (let attempt = 0; attempt < capacity; attempt++) expect(query().status).toBe('ready');
      expect(() => query()).toThrow('compilations attempt allowance');
      const stopped = resourceOptimizationRunAccounting(command);
      expect(stopped.qualificationAttempts).toMatchObject({ compilations: capacity, limits: { compilations: capacity } });
      expect(() => query()).toThrow('compilations attempt allowance');
      const after = resourceOptimizationRunAccounting(command);
      expect(after.qualificationAttempts).toEqual(stopped.qualificationAttempts);
      expect(after.source).toEqual(stopped.source);
      expect(after.qualification).toEqual(stopped.qualification);
      expect(Object.isFrozen(after.qualificationAttempts)).toBe(true);
      const fresh = run();
      expect(
        createResourceOptimizationQualifiedNativeSectionQuery(fresh, {
          source: native,
          intent: { kind: 'section-area', areaMethod: 'rectangle' },
        }).status,
      ).toBe('ready');
      expect(resourceOptimizationRunAccounting(fresh).qualificationAttempts!.compilations).toBe(1);
      expect(resourceOptimizationRunAccounting(command).qualificationAttempts).toEqual(stopped.qualificationAttempts);
    },
  );

  it.each([0, 1, 2, EXPLORATION_LIMITS.jobs])(
    'charges every rebuilt continuation against command attempts and remaining stage totals at %s',
    async (capacity) => {
      const native = source(),
        command = run({ qualification: { attempts: { continuations: capacity } } });
      const query = createResourceOptimizationQualifiedNativeSectionQuery(command, {
        source: native,
        intent: { kind: 'section-area', areaMethod: 'rectangle' },
      });
      if (query.status !== 'ready') throw Error(query.reason);
      let admission = 0;
      for (let attempt = 0; attempt < capacity; attempt++) {
        const result = await runQualifiedNativeSectionContinuation(command, query.domain);
        if (result.status !== 'checked') throw Error(result.reason);
        const spent = resourceOptimizationRunAccounting(command);
        expect(spent.admission!.bytes).toBeGreaterThan(admission);
        admission = spent.admission!.bytes;
        expect(spent.qualificationAttempts!.continuations).toBe(attempt + 1);
      }
      await expect(runQualifiedNativeSectionContinuation(command, query.domain)).rejects.toThrow('continuations attempt allowance');
      const stopped = resourceOptimizationRunAccounting(command);
      await expect(runQualifiedNativeSectionContinuation(command, query.domain)).rejects.toThrow('continuations attempt allowance');
      const after = resourceOptimizationRunAccounting(command);
      expect(after.qualificationAttempts).toMatchObject({ continuations: capacity, limits: { continuations: capacity } });
      expect(after.admission).toEqual(stopped.admission);
      expect(after.source).toEqual(stopped.source);
      expect(after.native).toEqual(stopped.native);
      if (capacity === 1) {
        const fresh = run();
        expect((await runQualifiedNativeSectionContinuation(fresh, query.domain)).status).toBe('checked');
        expect(resourceOptimizationRunAccounting(fresh).qualificationAttempts!.continuations).toBe(1);
        expect(resourceOptimizationRunAccounting(command).qualificationAttempts).toEqual(stopped.qualificationAttempts);
      }
    },
  );

  it('preserves explicitly tighter admission and whole-check materialization totals across rebuilt attempts', async () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '5' }),
      input = canonicalFaces({
        ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
        method: 'synthetic' as const,
        scale: { kind: 'plain' as const },
      }),
      continuation = async (command: ReturnType<typeof run>) => {
        const acquired = await acquireResourceOptimizationNativeSectionExplorationSource(command, input);
        if (acquired.status !== 'ready') throw Error(acquired.reason);
        const query = createResourceOptimizationQualifiedNativeSectionQuery(command, {
          source: acquired.source,
          intent: { kind: 'section-area', areaMethod: 'rectangle' },
        });
        if (query.status !== 'ready') throw Error(query.reason);
        return query.domain;
      };
    // One continuation costs a fixed number of admission bytes; an allowance of one and a half of them admits
    // the first attempt and can never admit a second.
    const probe = run();
    expect((await runQualifiedNativeSectionContinuation(probe, await continuation(probe))).status).toBe('checked');
    const allowance = Math.ceil(resourceOptimizationRunAccounting(probe).admission!.bytes * 1.5),
      command = run({ admission: { bytes: allowance } }),
      domain = await continuation(command);
    expect(allowance).toBeLessThan(RESOURCE_CLOSURE_LIMITS.bytes);
    expect((await runQualifiedNativeSectionContinuation(command, domain)).status).toBe('checked');
    const first = resourceOptimizationRunAccounting(command);
    expect(first.admission!.bytes).toBeGreaterThan(allowance / 2);
    for (let attempt = 2; attempt <= 3; attempt++) {
      const result = await runQualifiedNativeSectionContinuation(command, domain);
      expect(result.status).toBe('inconclusive');
      if (result.status === 'checked') throw Error('An exhausted caller budget published a continuation');
      expect(result.reason).toBe('closure:bytes');
      const spent = resourceOptimizationRunAccounting(command);
      expect(spent.admission!.bytes).toBeGreaterThanOrEqual(first.admission!.bytes);
      expect(spent.admission!.bytes).toBeLessThanOrEqual(allowance);
      expect(spent.qualificationAttempts!.continuations).toBe(attempt);
    }
    const noMaterialization = run({ materialization: { work: 0 } });
    await expect(runQualifiedNativeSectionContinuation(noMaterialization, domain)).rejects.toThrow('materialization allowance');
    const stopped = resourceOptimizationRunAccounting(noMaterialization);
    expect(stopped.materialization!.work).toBeGreaterThan(0);
    await expect(runQualifiedNativeSectionContinuation(noMaterialization, domain)).rejects.toThrow('materialization allowance');
    expect(resourceOptimizationRunAccounting(noMaterialization).source).toEqual(stopped.source);
    expect(resourceOptimizationRunAccounting(noMaterialization).native).toEqual(stopped.native);
  });

  it('keeps qualified attempt and phase envelopes downward-only without changing raw profile capacities', () => {
    for (const kind of ['compilations', 'continuations'] as const)
      for (const value of [-1, 0.5, EXPLORATION_LIMITS.jobs + 1])
        expect(() => run({ qualification: { attempts: { [kind]: value } } })).toThrow();
    const raw = {
      binding: { requestKey: 'unchanged-raw-envelope', workerEpoch: 1, sequence: 1, locale: appLocale() },
      wallMilliseconds: 30000,
      deadlineAt: performance.timeOrigin + performance.now() + 30000,
      profile: NATIVE_BOX_PROGRAM_PROFILE,
      goalContract: 'unqualified-section-area' as const,
    };
    for (const limits of [
      { admission: { bytes: RESOURCE_CLOSURE_LIMITS.bytes + 1 } },
      { decoding: { bytes: RESOURCE_CLOSURE_LIMITS.bytes + 1 } },
      { materialization: { bytes: NATIVE_PROGRAM_MATERIALIZE_LIMITS.bytes + 1 } },
      { qualification: { compiler: { bytes: QUALIFIED_DEMAND_LIMITS.bytes + 1 } } },
      { qualification: { attempts: { continuations: 1 } } },
    ])
      expect(createNativeSectionOptimizationRun({ ...raw, limits }).status).toBe('unsupported');
    expect(createNativeSectionOptimizationRun(raw).status).toBe('ready');
  });
});
