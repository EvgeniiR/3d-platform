import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as acquisitionModule from './planAcquisition';
import { immutable } from '../claim/identity';
import { createResourceClosureOracle, resourceClosureProblemView, type ResourceClosureWitness } from '../claim/resourceClosure';
import { prepareNativeSectionExplorationSource } from './nativeSectionExplorationSource';
import { nativeBoxProgramSourceTask } from './nativeBoxProgramSource.testSupport';
import {
  createNativeBoxProgramSource,
  nativeBoxProgramSourceView,
  NATIVE_BOX_PROGRAM_PROFILE,
  type NativeBoxProgramRecipeBinding,
} from './nativeBoxProgramSource';
import { createSectionPlanAcquisition, type SectionPlanAcquisition } from './planAcquisition';
import { SECTION_AREA_PLANNERS } from './registry';
import { createNativeSectionDomain, nativeSectionDomainView, checkNativeSectionDomainWitness } from './nativeSectionDomain';
import { nativeSectionProgramView } from './nativeSectionProgram';
import { NATIVE_BOX_PROGRAM_RULE_IDS } from './nativeProgramCatalogue';

const input = nativeBoxProgramSourceTask(['2', '3', '7'], true).input!;
let original: SectionPlanAcquisition;
let pair: readonly [NativeBoxProgramRecipeBinding, NativeBoxProgramRecipeBinding];
let otherWorld: NativeBoxProgramRecipeBinding;
beforeAll(() => {
  const opened = createSectionPlanAcquisition(input, SECTION_AREA_PLANNERS, {
    profile: 'section-area-cooperative-factors-v1',
    ceilings: { inspections: 100_000, states: 10_000, constructionsPerFamily: 2048, compositions: 2048 },
  });
  if (opened.status !== 'ready') throw Error(opened.reason);
  original = opened.acquisition;
  let state = original.progress();
  for (let n = 0; n < 1000 && state.state === 'running'; n++) state = original.advance(128);
  if (state.state !== 'naturally-exhausted') throw Error('Tiny acquisition did not finish');
  const factors = original.factors();
  const rectangle = factors.compositions.find((row) => factors.headers[row.header].ruleIds.includes('section.area-rectangle'))!;
  const fan = factors.compositions.find(
    (row) =>
      row.world === rectangle.world &&
      factors.headers[row.header].ruleIds.includes('section.area-fan') &&
      factors.headers[row.header].ruleIds.every((rule) => NATIVE_BOX_PROGRAM_RULE_IDS.includes(rule)),
  )!;
  const foreign = factors.compositions.find((row) => row.world !== rectangle.world)!;
  const get = (row: typeof rectangle) => {
    const result = original.materialize(row.handle);
    if (result.status !== 'ready') throw Error(result.reason);
    return { task: result.task, handle: row.handle };
  };
  pair = [get(rectangle), get(fan)];
  otherWorld = get(foreign);
});

afterEach(() => vi.restoreAllMocks());

describe('actual same-world native area proposals', () => {
  it('freshly checks both consumed rectangle and fan strategies under one independently owned source', () => {
    const result = prepareNativeSectionExplorationSource(input);
    expect(result.status, 'reason' in result ? result.reason : '').toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.coverage).toMatchObject({
      selection: 'rectangle-and-fan',
      source: {
        bindings: 'joined-recipe-demands-and-source-admits',
        producers: 'quiescent',
        rawTuples: 'complete',
      },
    });
    const source = nativeBoxProgramSourceView(result.source);
    expect(source.status).toBe('ready');
    if (source.status !== 'ready') return;
    expect(source.view.task).toBe(result.task);
    expect(source.view.bindingTasks).toHaveLength(2);
    expect(result.coverage.generation.constructors.worlds).toBeGreaterThan(0);
    expect(source.view.bindingTasks![0].plans[0].snapshot).toBe(source.view.bindingTasks![1].plans[0].snapshot);
    expect(source.view.task.plans[0].recipe.id).toContain('native-same-world-recipe-union-v1');
    expect(source.view.task.plans[0].recipe.traceEvents).toEqual(source.view.bindingTasks![0].plans[0].recipe.traceEvents);
    const admitted = createNativeSectionDomain(result.source);
    expect(admitted.status, 'reason' in admitted ? admitted.reason : '').toBe('ready');
    if (admitted.status !== 'ready') return;
    const viewed = nativeSectionDomainView(admitted.domain);
    if (viewed.status !== 'ready') throw Error(viewed.reason);
    const problem = viewed.view.problem,
      raw = resourceClosureProblemView(problem);
    for (const method of ['section.area-rectangle', 'section.area-fan'] as const) {
      const blocked = new Set(
        raw.instances
          .filter(
            (instance) =>
              ['section.area-rectangle', 'section.area-fan', 'section.area-partition'].includes(instance.rule) && instance.rule !== method,
          )
          .flatMap((instance) => instance.core),
      );
      const opened = createResourceClosureOracle(
        problem,
        raw.resources.filter((resource) => !blocked.has(resource)),
      );
      if (opened.status !== 'running') throw Error(opened.reason);
      let witness: ResourceClosureWitness | undefined;
      for (let batch = 0; batch < 128; batch++) {
        const done = opened.oracle.advance(25_000);
        if (done.status === 'running') continue;
        expect(done.status, method).toBe('feasible');
        if (done.status === 'feasible') witness = done.witness;
        break;
      }
      expect(witness, method).toBeDefined();
      if (!witness) return;
      const checked = checkNativeSectionDomainWitness({ domain: admitted.domain, witness });
      expect(checked.status, 'reason' in checked ? checked.reason : '').toBe('checked');
      if (checked.status !== 'checked') return;
      const native = nativeSectionProgramView(checked.program),
        root = native.proof.applications.find((app) => app.id === native.proof.root.app)!;
      expect(root.rule).toBe('section.area-goal');
      expect(root.premises.some((role) => native.proof.applications.find((app) => app.id === role.app)?.rule === method)).toBe(true);
      expect(native.proof.applications.some((app) => app.rule === method)).toBe(true);
    }
  });

  it('rejects copied acquisition facades, copied members and distinct complete worlds before issuing a union', () => {
    const common = { task: pair[0].task, profile: NATIVE_BOX_PROGRAM_PROFILE };
    expect(
      createNativeBoxProgramSource({ ...common, bindings: { acquisition: undefined as unknown as SectionPlanAcquisition, members: pair } }),
    ).toMatchObject({ status: 'unsupported', reasonCode: 'binding-changed' });
    expect(createNativeBoxProgramSource({ ...common, bindings: { acquisition: { ...original }, members: pair } })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'binding-changed',
    });
    const copied = immutable({ ...pair[1].task, generation: [] });
    let mapped = false;
    const forgedTuple = [pair[0], { ...pair[1], task: copied }];
    Object.defineProperty(forgedTuple, 'map', {
      value: () => {
        mapped = true;
        return Object.assign([...forgedTuple], { every: () => true });
      },
    });
    expect(
      createNativeBoxProgramSource({
        ...common,
        bindings: {
          acquisition: original,
          members: forgedTuple as unknown as readonly [NativeBoxProgramRecipeBinding, NativeBoxProgramRecipeBinding],
        },
      }),
    ).toMatchObject({ status: 'unsupported' });
    expect(mapped).toBe(false);
    expect(
      createNativeBoxProgramSource({ ...common, bindings: { acquisition: original, members: [pair[0], { ...pair[1], task: copied }] } }),
    ).toMatchObject({ status: 'unsupported', reasonCode: 'binding-changed' });
    expect(createNativeBoxProgramSource({ ...common, bindings: { acquisition: original, members: [pair[0], otherWorld] } })).toMatchObject({
      status: 'unsupported',
      reasonCode: 'profile-outside',
    });
  });

  it('leaves aggregate union demand exhaustion open and preserves the checked single-recipe path', () => {
    const limit = pair[0].task.plans[0].recipe.demands.length;
    const stopped = createNativeBoxProgramSource({
      task: pair[0].task,
      profile: NATIVE_BOX_PROGRAM_PROFILE,
      bindings: { acquisition: original, members: pair },
      limits: { demands: limit },
    });
    expect(stopped).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
      coverage: {
        bindings: 'joined-recipe-demands-and-source-admits',
        producers: 'open',
        rawTuples: 'open',
      },
    });
    const single = createNativeBoxProgramSource({ task: pair[0].task, profile: NATIVE_BOX_PROGRAM_PROFILE });
    expect(single.status, 'reason' in single ? single.reason : '').toBe('ready');
    if (single.status === 'ready') expect(single.coverage.bindings).toBe('declared-recipe-and-source-admits');
  });

  it('uses original acquisition guards even when a replacement would restore itself when called', () => {
    const originalGuard = acquisitionModule.sectionPlanAcquisitionSourceFrame;
    let invoked = 0;
    const replace = () => {
      const spy = vi.spyOn(acquisitionModule, 'sectionPlanAcquisitionSourceFrame').mockImplementation((owner) => {
        invoked++;
        spy.mockRestore();
        return originalGuard(owner);
      });
      return true;
    };
    expect(prepareNativeSectionExplorationSource(input, { checkpoint: replace })).toMatchObject({ status: 'unsupported' });
    expect(invoked).toBe(0);
    vi.restoreAllMocks();
    expect(
      createNativeBoxProgramSource({
        task: pair[0].task,
        profile: NATIVE_BOX_PROGRAM_PROFILE,
        bindings: { acquisition: original, members: pair },
        checkpoint: replace,
      }),
    ).toMatchObject({
      status: 'unsupported',
      reasonCode: 'binding-changed',
    });
    expect(invoked).toBe(0);
  });

  it('captures tightened allowances before callbacks and treats thrown cancellation as inconclusive', () => {
    const sourceLimits = { work: 0 };
    expect(
      prepareNativeSectionExplorationSource(input, {
        sourceLimits,
        checkpoint: () => {
          sourceLimits.work = 2_000_000;
          return true;
        },
      }),
    ).toMatchObject({ status: 'inconclusive', stats: { work: 0 } });
    expect(
      prepareNativeSectionExplorationSource(input, {
        checkpoint: () => {
          throw Error('deadline');
        },
      }),
    ).toMatchObject({ status: 'inconclusive' });
    let read = false;
    expect(
      prepareNativeSectionExplorationSource(input, {
        get selectionWork() {
          read = true;
          return 1;
        },
      }),
    ).toMatchObject({ status: 'unsupported' });
    expect(read).toBe(false);
  });

  it('keeps acquisition and source resource interruptions inconclusive without advertising a second checked method', () => {
    expect(prepareNativeSectionExplorationSource(input, { checkpoint: () => false })).toMatchObject({ status: 'inconclusive' });
    expect(prepareNativeSectionExplorationSource(input, { selectionWork: 0 })).toMatchObject({ status: 'inconclusive' });
    expect(prepareNativeSectionExplorationSource(input, { sourceLimits: { demands: 0 } })).toMatchObject({
      status: 'inconclusive',
      coverage: { producers: 'open', rawTuples: 'open' },
    });
  });
});
