import { beforeEach, describe, expect, it, vi } from 'vitest';
import { radFromInt } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { applicationId, factKey, freezeSnapshot, immutable } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { searchLimits } from '../claim/replay';
import type { FiniteCandidateRetentionState } from '../claim/finiteCandidateAccumulator';
import type { Application, ReplayedProof } from '../claim/types';
import type {
  NativeSectionOptimizationRunRequest,
  ResourceOptimizationBinding,
  ResourceOptimizationContext,
  ResourceOptimizationRun,
  ResourceOptimizationView,
  ResourceOptimizationWorld,
  ResourceOptimizationWorldObservation,
} from '../runtime/resourceOptimizationTypes';
import type { SolveInput } from '../types';
import type { AreaCompositionDescriptor, AreaCompositionHandle, AreaProposalFactors } from './areaProposalPool';
import { createFiniteProgramCompetition, finiteProgramCompetitionDiagnostics } from './finiteProgramCompetition';
import type { NativeSectionPublication, NativeSectionPublicationView } from './finalize';
import type { NativeSectionDomain } from './nativeSectionDomain';
import { readNativeProgramQuantity } from './nativeProgramQuantity';
import type { CheckedSectionProgram, NativeSectionProgramView } from './nativeSectionProgram';
import type { NativeSectionRulePlan } from './nativeSectionRuleRender';
import type { ResourceClosureWitness } from '../claim/resourceClosure';
import type { SectionAcquisitionSourceFrame, SectionPlanAcquisition, SectionPlanAcquisitionProgress } from './planAcquisition';
import type { PreparedSectionTask } from './prepare';
import { SECTION_RULES } from './registry';
import type { SectionPlanRecipe } from './types';

const ports = vi.hoisted(() => ({
  createRun: vi.fn(),
  charge: vi.fn(),
  context: vi.fn(),
  checkpoint: vi.fn(),
  contextView: vi.fn(),
  invalidate: vi.fn(),
  accounting: vi.fn(),
  acquire: vi.fn(),
  runWorld: vi.fn(),
  worldView: vi.fn(),
  createProducer: vi.fn(),
  sourceFrame: vi.fn(),
  owns: vi.fn(),
  order: [] as string[],
  ledgers: [] as unknown[],
}));
vi.mock('../runtime/resourceOptimization', () => ({
  createNativeSectionOptimizationRun: ports.createRun,
  chargeResourceOptimizationAcquisition: ports.charge,
  resourceOptimizationRunContext: ports.context,
  resourceOptimizationCheckpoint: ports.checkpoint,
  resourceOptimizationContextView: ports.contextView,
  invalidateResourceOptimizationContext: ports.invalidate,
  resourceOptimizationRunAccounting: ports.accounting,
  runResourceOptimizationAcquisition: ports.acquire,
  runNativeSectionOptimizationWorld: ports.runWorld,
  resourceOptimizationWorldView: ports.worldView,
}));
vi.mock('./planAcquisition', () => ({
  createSectionPlanAcquisition: ports.createProducer,
  sectionPlanAcquisitionSourceFrame: ports.sourceFrame,
  ownsSectionPlanMaterialization: ports.owns,
}));
vi.mock('../claim/finiteCompetition', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../claim/finiteCompetition')>();
  return {
    ...actual,
    createFiniteCandidateRetentionLedger(...args: Parameters<typeof actual.createFiniteCandidateRetentionLedger>) {
      ports.order.push('ledger');
      const ledger = actual.createFiniteCandidateRetentionLedger(...args);
      ports.ledgers.push(ledger);
      return ledger;
    },
  };
});

/** Opaque tokens below belong only to mocked issuer ports. These tests assert orchestration, never native mathematics. */
const token = <T>(): T => Object.freeze({}) as T;
function fixture(
  options: { readonly count?: number; readonly prefix?: boolean; readonly paused?: boolean; readonly prices?: readonly number[] } = {},
) {
  const count = options.count ?? 2,
    original: SolveInput = { slots: {}, method: 'synthetic', scale: { kind: 'plain' } };
  const binding: ResourceOptimizationBinding = { requestKey: 'one-original-question', workerEpoch: 2, sequence: 3, locale: 'ru' };
  const run = token<ResourceOptimizationRun>(),
    context = token<ResourceOptimizationContext>();
  let contextStatus: 'active' | 'deadline' | 'binding-changed' = 'active',
    paused = !!options.paused,
    cancelled = false;
  const snapshot = freezeSnapshot({
    points: {
      A: { origin: 'given', name: 'A', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
      B: { origin: 'given', name: 'B', definition: { kind: 'fixed', position: v3int(1, 0, 0) } },
      C: { origin: 'given', name: 'C', definition: { kind: 'fixed', position: v3int(0, 1, 0) } },
    },
    planes: { P: { triple: ['A', 'B', 'C'] } },
    sources: {},
    reservedNames: [],
    section: { kind: 'section', plane: 'P', goalCorners: [] },
  });
  const question = immutable({ kind: 'section' as const, plane: 'P' }),
    descriptors: AreaCompositionDescriptor[] = [];
  for (let ordinal = 0; ordinal < count; ordinal++)
    descriptors.push(
      Object.freeze({
        handle: token<AreaCompositionHandle>(),
        id: `recipe-${ordinal}`,
        world: 0,
        header: ordinal,
        prefix: ordinal,
      }),
    );
  let frame: SectionAcquisitionSourceFrame;
  const issued = new WeakMap<PreparedSectionTask, AreaCompositionHandle>();
  const observations = new Map<ResourceOptimizationWorld, Extract<ResourceOptimizationWorldObservation, { status: 'current' }>>();
  const progress = (): SectionPlanAcquisitionProgress => ({
    state: cancelled ? 'cancelled' : paused ? 'allowance-paused' : 'naturally-exhausted',
    area: {
      profile: 'section-area-cooperative-factors-v1',
      scope: 'area-continuations-of-declared-seeds',
      source: snapshot.id,
      state: cancelled ? 'cancelled' : paused ? 'allowance-paused' : 'naturally-exhausted',
      ...(paused ? { pending: 'inspections' as const } : {}),
      seedCoverage: options.prefix ? 'prefix' : 'complete',
      generation: options.prefix || paused ? 'prefix' : 'complete',
      areaExhausted: !paused,
      auxiliaryOmissions: 0,
      paid: { inspections: paused ? 0 : count, materialization: 0, staging: 0, statesAllocatedUpperBound: 0, constructions: [] },
      retention: { worlds: 1, blocks: 0, prefixes: count, headers: count, compositions: paused ? 0 : count, encodedBytes: 128 },
      ceilings: {
        worlds: 2,
        blocks: 4,
        prefixes: 8,
        headers: 8,
        compositions: 8,
        encodedBytes: 1_000_000,
        inspections: 128,
        constructionsPerFamily: 8,
        states: 128,
      },
      allowance: {
        worlds: 2,
        blocks: 4,
        prefixes: 8,
        headers: 8,
        compositions: 8,
        encodedBytes: 1_000_000,
        inspections: paused ? 0 : 128,
        constructionsPerFamily: 8,
        states: 128,
      },
      workingState: {
        currentSeed: 0,
        currentFamily: 0,
        geometryEntriesCeiling: 256,
        residentFamilySlots: 0,
        residentStreams: 0,
        continuationBound: 'source-depth-and-paid-inspections',
        pendingRecipeAdmission: 'none',
        pendingRecipeBytesEstimate: 0,
        pendingRecipeAdmissionCeiling: 1_000_000,
        retainedPeakBytes: 128,
        pendingFactorBytes: 0,
      },
    },
    upstream: [],
    constructors: {
      requests: 0,
      reused: 0,
      examined: 0,
      worlds: 1,
      constructorWorlds: 1,
      cacheEstimate: 'checked-input-structural',
      snapshotBytesEstimate: 128,
      auditBytesEstimate: 0,
      snapshotPeakBytesEstimate: 128,
      auditPeakBytesEstimate: 0,
      retainedBytes: 128,
      retainedPeakBytes: 128,
      retainedByteCeiling: 64 * 1024 * 1024,
    },
    constructorRejections: {},
    guard: { scope: 'per-comparison', work: 0, bytes: 0 },
    admissionWork: 'source-and-seed-admission-unmeasured',
  });
  const factors = (): AreaProposalFactors => ({
    language: 'factorized-area-proposals-v1',
    worlds: [{ auxiliaries: {}, planes: {}, goalCorners: [] }],
    blocks: [],
    prefixes: [],
    headers: [],
    compositions: paused ? [] : descriptors,
    encodedBytes: 128,
  });
  const materialize = vi.fn((handle: AreaCompositionHandle) => {
    const descriptor = descriptors.find((item) => item.handle === handle)!;
    const recipe: SectionPlanRecipe = immutable({
      id: descriptor.id,
      question,
      cycle: ['A', 'B', 'C'],
      auxiliaries: {},
      goalCorners: [],
      planes: {},
      ruleIds: ['source.admit', 'section.area-goal'],
      demands: [],
      traceEvents: [],
    });
    const task: PreparedSectionTask = immutable({
      status: 'ready',
      input: frame.input,
      question: frame.question,
      context: frame.context,
      capability: token<PreparedSectionTask['capability']>(),
      plans: [{ recipe, snapshot, limits: { goalCorners: 0, auxiliaries: 0 } }],
    });
    issued.set(task, handle);
    return { status: 'ready' as const, task };
  });
  const producer: SectionPlanAcquisition = {
    advance: vi.fn(() => progress()),
    grant: vi.fn(() => {
      paused = false;
      return progress();
    }),
    progress,
    factors,
    materialize,
    assertCurrent: () => {
      if (cancelled) throw Error('Cancelled producer');
    },
    cancel: vi.fn(() => {
      cancelled = true;
      return progress();
    }),
  };
  ports.createRun.mockImplementation((request: NativeSectionOptimizationRunRequest) => {
    ports.order.push('run');
    return request.goalContract === 'unqualified-section-area'
      ? { status: 'ready', run }
      : { status: 'unsupported', reason: 'Qualified request' };
  });
  ports.charge.mockImplementation((got) => {
    expect(got).toBe(run);
    return { status: 'charged', view: {} };
  });
  ports.context.mockImplementation((got) => {
    expect(got).toBe(run);
    return context;
  });
  ports.checkpoint.mockImplementation((got) => {
    expect(got).toBe(context);
    return contextStatus === 'active';
  });
  ports.contextView.mockImplementation(() => ({
    binding,
    status: contextStatus,
    wallMilliseconds: 30_000,
    elapsedMilliseconds: 0,
    remainingMilliseconds: contextStatus === 'active' ? 30_000 : 0,
    phases: {},
  }));
  ports.invalidate.mockImplementation(() => {
    contextStatus = 'binding-changed';
  });
  ports.accounting.mockImplementation((got) => {
    expect(got).toBe(run);
    return { decisions: [] };
  });
  ports.acquire.mockImplementation(async (got, operation) => {
    expect(got).toBe(run);
    ports.order.push('acquisition');
    return operation();
  });
  ports.createProducer.mockImplementation((input: SolveInput) => {
    ports.order.push('producer');
    frame = immutable({ input, question, context: PILOT_PROOF_CONTEXT, base: snapshot });
    return { status: 'ready', acquisition: producer };
  });
  ports.sourceFrame.mockImplementation((got) => {
    if (got !== producer || cancelled) throw Error('Foreign or cancelled producer');
    return frame;
  });
  ports.owns.mockImplementation((got, task, handle) => got === producer && !cancelled && issued.get(task) === handle);
  ports.runWorld.mockImplementation(async (got, { task }: { task: PreparedSectionTask }) => {
    expect(got).toBe(run);
    ports.order.push('world');
    const ordinal = Number(task.plans[0].recipe.id.split('-').at(-1)),
      price = options.prices?.[ordinal] ?? 9 - ordinal;
    const record = {
      snapshot: snapshot.id,
      rule: 'source.admit' as const,
      revision: 1 as const,
      binding: { kind: 'source.admit' as const, source: `mocked-native-${ordinal}` },
      outputs: [{ kind: 'section-area-sq' as const, plane: 'P', cycle: ['A', 'B', 'C'], value: radFromInt(1) }],
      premises: [],
      introduces: [],
    };
    const app: Application = immutable({ ...record, id: applicationId(record) });
    const root = { app: app.id, output: 0, fact: factKey(app.outputs[0]) };
    const proof: ReplayedProof = immutable({
      context: frame.context,
      snapshot: snapshot.id,
      root,
      applications: [app],
      cost: 0,
      points: { A: v3int(0, 0, 0), B: v3int(1, 0, 0), C: v3int(0, 1, 0) },
    });
    const program = token<CheckedSectionProgram>(),
      publication = token<NativeSectionPublication>();
    const candidate = immutable({ root, applications: [app.id] }),
      store = immutable({ [app.id]: app });
    const renderPlan: NativeSectionRulePlan = immutable({ kind: 'native-section-rule-plan', rootCompletion: app.id, cost: 0, blocks: [] });
    const quantity = readNativeProgramQuantity(frame.input.scale);
    if (quantity.status !== 'ready') throw Error(quantity.reason);
    const programView: NativeSectionProgramView = Object.freeze({
      task,
      plan: { id: task.plans[0].recipe.id, snapshot },
      input: frame.input,
      recipe: task.plans[0].recipe,
      snapshot,
      context: frame.context,
      registry: SECTION_RULES,
      proof,
      candidate,
      store,
      validationLimits: searchLimits(),
      language: 'acyclic-program-v1',
      quantity,
      finiteDomainMembership: 'not-certified-by-native-replay',
      optimization: 'not-authorized-by-native-replay',
    });
    const publicationView: NativeSectionPublicationView = Object.freeze({
      program,
      locale: 'ru',
      language: 'acyclic-program-v1',
      explanationProfile: 'native-section-active-ports-v1',
      renderPlan,
      solution: immutable({ question: 'Mocked issuer output', steps: [], answerTex: '1', cues: [], warnings: [] }),
      evidence: immutable({
        kind: 'semantic-proof' as const,
        proof,
        blocks: {},
        replayLanguage: 'acyclic-program-v1' as const,
        explanationProfile: 'native-section-active-ports-v1' as const,
      }),
    });
    const view: ResourceOptimizationView = immutable({
      binding,
      status: 'inconclusive',
      sourceObservation: 'current',
      acquisition: {
        provider: 'provided-section-plan',
        coverage: 'prefix',
        generation: [],
        availablePlans: 1,
        attemptedPlans: 1,
        skippedPlans: 0,
        unattemptedPlans: 0,
      },
      mathematical: {
        metric: 'captured-ground-rule-count-v1',
        lowerBound: 0,
        lowerEvidence: 'nonnegative-unit-prices',
        upperBound: 1,
        upperEvidence: 'independently-checked-raw-witness',
        completion: 'open',
      },
      publication: {
        metric: 'captured-ground-rule-count-v1',
        cost: price,
        locale: 'ru',
        language: 'acyclic-program-v1',
        solution: publicationView.solution,
        evidence: publicationView.evidence,
        authority: 'checked-request-snapshot',
        optimality: 'not-certified',
      },
      delivery: { attempts: [], alternatives: 'not-exhausted' },
      accounting: { decisions: [] },
    });
    const world = token<ResourceOptimizationWorld>();
    observations.set(world, {
      status: 'current',
      task,
      view,
      domain: token<NativeSectionDomain>(),
      witness: token<ResourceClosureWitness>(),
      program,
      publication,
      programView,
      publicationView,
      mathematicalWitness: token<ResourceClosureWitness>(),
      currentTeachingCost: 'not-certified',
      checkedPrice: {
        metric: 'captured-ground-rule-count-v1',
        cost: price,
        language: 'acyclic-program-v1',
        basis: 'checked-used-resource-union',
      },
    });
    return { world, view };
  });
  ports.worldView.mockImplementation((world, got) => {
    expect(got).toBe(run);
    return observations.get(world);
  });
  const request = {
    input: original,
    run: {
      binding,
      profile: 'native-box-diagonal-ground-v1' as const,
      goalContract: 'unqualified-section-area' as const,
      wallMilliseconds: 30_000,
      deadlineAt: performance.timeOrigin + performance.now() + 30_000,
    },
  };
  const create = async (extra = {}) => {
    const result = await createFiniteProgramCompetition({ ...request, ...extra });
    if (result.status !== 'ready') throw Error(result.reason);
    return result.competition;
  };
  return {
    request,
    original,
    create,
    run,
    producer,
    materialize,
    observations,
    descriptors,
    expire: () => {
      contextStatus = 'deadline';
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  ports.order.length = 0;
  ports.ledgers.length = 0;
});

describe('finite native composition through one existing candidate policy', () => {
  it('starts one shared run and canonical retention ledger before acquisition and keeps every recipe in the same world', async () => {
    const f = fixture(),
      competition = await f.create();
    expect(ports.order.slice(0, 4)).toEqual(['run', 'acquisition', 'ledger', 'producer']);
    await competition.advance({ decisionAllowance: 0 });
    const view = await competition.advance({ decisionAllowance: 0 });
    expect(ports.createRun).toHaveBeenCalledTimes(1);
    expect(ports.createProducer).toHaveBeenCalledTimes(1);
    expect(ports.ledgers).toHaveLength(1);
    expect(ports.charge.mock.calls.every(([got]) => got === f.run)).toBe(true);
    expect(
      ports.charge.mock.calls.some(([, handles]) => handles.acquisition === f.producer && handles.retention === ports.ledgers[0]),
    ).toBe(true);
    expect(ports.runWorld).toHaveBeenCalledTimes(2);
    expect(view.coverage.worlds).toEqual({ declared: 1, attempted: 1 });
    expect(view.rows.map(({ header, prefix }) => [header, prefix])).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect((ports.ledgers[0] as FiniteCandidateRetentionState).retained).toBe(2);
  });

  it('allows only an explicit authentic diagnostic frontier and never repeats or silently consumes unopened recipes', async () => {
    const f = fixture({ count: 3 }),
      competition = await f.create(),
      diagnostic = finiteProgramCompetitionDiagnostics(competition);
    const inventory = diagnostic.inventory();
    expect(Object.keys(inventory[0]).sort()).toEqual(['header', 'id', 'ordinal', 'prefix', 'world']);
    await diagnostic.acquire(64);
    expect(ports.runWorld).not.toHaveBeenCalled();
    await diagnostic.advance(inventory[1], { decisionAllowance: 0 });
    await competition.advance({ decisionAllowance: 0 });
    expect(competition.view().rows.map(({ ordinal }) => ordinal)).toEqual([1, 0]);
    expect(competition.view().coverage.compositions).toEqual({ available: 3, consumed: 2, pending: 1 });
    await expect(diagnostic.advance(inventory[1])).rejects.toThrow('already consumed');
    await expect(diagnostic.advance({ ...inventory[2], prefix: 999 })).rejects.toThrow('differs');
    expect(ports.runWorld).toHaveBeenCalledTimes(2);
    expect(ports.createRun).toHaveBeenCalledTimes(1);
  });

  it('rejects forged diagnostic facades and allocation getters without executing them', async () => {
    let calls = 0;
    const fake = Object.defineProperty({}, 'advance', {
      get() {
        calls++;
        throw Error('Unexpected facade getter');
      },
    });
    expect(() => finiteProgramCompetitionDiagnostics(fake as unknown as Parameters<typeof finiteProgramCompetitionDiagnostics>[0])).toThrow(
      'Foreign',
    );
    const f = fixture(),
      competition = await f.create();
    const options = Object.defineProperty({}, 'decisionAllowance', {
      get() {
        calls++;
        throw Error('Unexpected allocation getter');
      },
    });
    await expect(competition.advance(options)).rejects.toThrow('cannot execute getters');
    expect(calls).toBe(0);
    expect(ports.runWorld).not.toHaveBeenCalled();
  });

  it('ranks by the same private published P0 price rather than proof cost, app count or a cheaper unpublished witness', async () => {
    const f = fixture({ prices: [12, 5] }),
      competition = await f.create();
    await competition.advance();
    await competition.advance();
    const result = competition.finish();
    expect(result.status).toBe('published-prefix');
    if (result.status !== 'published-prefix') throw Error('Expected a checked prefix publication');
    expect(result.composition.ordinal).toBe(1);
    expect(result.price.cost).toBe(5);
    expect(result.publication.cost).toBe(5);
    expect(result.selection?.objective).toBe('captured-ground-rule-count-v1');
    expect(result.selection?.score).toBe(5);
    expect(result.view.coverage.proof).toEqual({ optimized: 0, open: 2 });
    expect(result.view.coverage.finiteGlobalOptimality).toBe('not-certified');
    expect(result.view.coverage.currentTeachingCost).toBe('not-certified');
    expect(competition.finish()).toBe(result);
    expect(f.producer.cancel).toHaveBeenCalledTimes(1);
  });

  it('keeps a pending producer cursor resumable without creating a new wallet or treating it as unsupported', async () => {
    const f = fixture({ paused: true }),
      competition = await f.create();
    expect((await competition.advance()).state).toBe('pending');
    expect(ports.runWorld).not.toHaveBeenCalled();
    await competition.grant({ inspections: 128 });
    expect((await competition.advance()).rows).toHaveLength(1);
    expect(ports.createRun).toHaveBeenCalledTimes(1);
    expect(ports.ledgers).toHaveLength(1);
    expect(f.producer.grant).toHaveBeenCalledTimes(1);
    expect(f.producer.grant).toHaveBeenCalledWith({ inspections: 128 });
  });

  it('serializes a cumulative grant against advance and finish across the shared acquisition await', async () => {
    const f = fixture({ paused: true }),
      competition = await f.create();
    const acquire = ports.acquire.getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    ports.acquire.mockImplementationOnce(async (...args) => {
      await gate;
      return acquire(...args);
    });
    const granting = competition.grant({ inspections: 128 });
    try {
      expect(f.producer.grant).not.toHaveBeenCalled();
      await expect(competition.advance()).rejects.toThrow('only one composition');
      expect(() => competition.finish()).toThrow('active native world or acquisition');
    } finally {
      release();
    }
    await granting;
    expect(ports.createRun).toHaveBeenCalledTimes(1);
    expect(f.producer.grant).toHaveBeenCalledTimes(1);
    expect(f.producer.grant).toHaveBeenCalledWith({ inspections: 128 });
  });

  it('rejects a copied materialization with the same question, numeric area and request key before native work', async () => {
    const f = fixture(),
      originalMaterialize = f.materialize.getMockImplementation()!;
    f.materialize.mockImplementation((handle) => {
      const result = originalMaterialize(handle);
      return { ...result, task: { ...result.task } };
    });
    const competition = await f.create(),
      view = await competition.advance();
    expect(view.state).toBe('binding-changed');
    expect(view.reason).toContain('does not belong');
    expect(ports.runWorld).not.toHaveBeenCalled();
    expect(competition.finish().status).toBe('inconclusive');
  });

  it('checks the original query again after a progress callback changes method or replaces the whole input', async () => {
    for (const replace of [false, true]) {
      const f = fixture({ count: 1 });
      const request = {
        ...f.request,
        onProgress: () => {
          if (replace) request.input = { ...request.input };
          else f.original.method = 'traces';
        },
      };
      const created = await createFiniteProgramCompetition(request);
      if (created.status !== 'ready') throw Error(created.reason);
      const view = await created.competition.advance();
      expect(view.state).toBe('binding-changed');
      expect(created.competition.finish().status).toBe('inconclusive');
      vi.clearAllMocks();
    }
  });

  it('rejects a different candidate/store/native-plan tuple even when its public value and P0 price agree', async () => {
    const f = fixture({ count: 1 }),
      competition = await f.create();
    await competition.advance();
    const [world, old] = [...f.observations][0];
    // The wire values agree, but the new object is not the wire paired with this private receipt.
    f.observations.set(world, { ...old, programView: { ...old.programView!, store: { ...old.programView!.store } } });
    const result = competition.finish();
    expect(result.status).toBe('inconclusive');
    expect(result.view.stop?.phase).toBe('native');
    expect(result.view.reason).toContain('differs from its current private receipt');
  });

  it('preserves a native observation cutoff outside ReplayResult and returns an inconclusive prefix', async () => {
    const f = fixture({ count: 1 }),
      competition = await f.create();
    await competition.advance();
    ports.worldView.mockReturnValue({ status: 'inconclusive', reason: 'Source observation budget stopped' });
    const result = competition.finish();
    expect(result.status).toBe('inconclusive');
    expect(result.view.stop).toEqual({ phase: 'native', reason: 'Source observation budget stopped' });
    expect(result.view.coverage.publication.checked).toBe(1);
  });

  it('does not turn an exhausted retained prefix into complete generation or a finite global optimum', async () => {
    const f = fixture({ count: 1, prefix: true }),
      competition = await f.create();
    const view = await competition.advance();
    expect(view.state).toBe('exhausted');
    const result = competition.finish();
    expect(result.status).toBe('published-prefix');
    expect(result.view.coverage.upstreamSeeds).toBe('prefix');
    expect(result.view.coverage.areaContinuations).toBe('prefix');
    expect(result.view.coverage.finiteGlobalOptimality).toBe('not-certified');
  });

  it('retains actual attempt diagnostics on a retention cutoff without resetting the shared ledger', async () => {
    const f = fixture(),
      competition = await f.create({ retention: { retained: 1 } });
    await competition.advance();
    const view = await competition.advance();
    expect(view.state).toBe('inconclusive');
    expect(view.rows).toHaveLength(2);
    expect(view.rows[1].retention).toBe('stopped');
    expect(view.retained.candidates).toBe(1);
    expect(ports.ledgers).toHaveLength(1);
    expect(competition.finish().status).toBe('published-prefix');
  });

  it('preserves a typed shared accounting stop without starting another world or losing the display incumbent', async () => {
    const f = fixture(),
      competition = await f.create();
    await competition.advance();
    const before = ports.worldView.mock.calls.length;
    ports.charge.mockReturnValue({ status: 'inconclusive', code: 'capacity', reason: 'Shared acquisition traversal capacity', view: {} });
    const view = await competition.advance();
    expect(view.state).toBe('inconclusive');
    expect(view.stop).toEqual({ phase: 'runtime', reason: 'capacity: Shared acquisition traversal capacity' });
    expect(view.incumbent?.publication.solution.answerTex).toBe('1');
    expect(ports.runWorld).toHaveBeenCalledTimes(1);
    expect(ports.worldView).toHaveBeenCalledTimes(before);
    expect(competition.finish().status).toBe('inconclusive');
  });

  it('invalidates the original binding when the authentic accounting hook refuses its producer source', async () => {
    const f = fixture(),
      competition = await f.create();
    await competition.advance();
    const observations = ports.worldView.mock.calls.length;
    ports.charge.mockReturnValue({
      status: 'unsupported',
      code: 'acquisition-not-current',
      reason: 'Original producer source changed',
      view: {},
    });
    const stopped = await competition.advance();
    expect(stopped.state).toBe('binding-changed');
    expect(stopped.stop?.phase).toBe('source');
    expect(stopped.incumbent?.publication.solution.answerTex).toBe('1');
    expect(ports.invalidate).toHaveBeenCalledWith(ports.context.mock.results[0].value);
    expect(await competition.advance()).toMatchObject({ state: 'binding-changed' });
    expect(competition.finish()).toMatchObject({ status: 'inconclusive', view: { state: 'binding-changed' } });
    expect(ports.runWorld).toHaveBeenCalledTimes(1);
    expect(ports.worldView).toHaveBeenCalledTimes(observations);
  });

  it('never freshly adopts a publication after the common deadline', async () => {
    const f = fixture({ count: 1 }),
      competition = await f.create();
    await competition.advance();
    const before = ports.worldView.mock.calls.length;
    expect(competition.view().incumbent).toBe(competition.view().incumbent);
    expect(competition.view().incumbent?.publication.solution).toBe(competition.view().incumbent?.publication.solution);
    f.expire();
    const result = competition.finish();
    expect(result.status).toBe('inconclusive');
    expect(result.view.incumbent?.publication.solution.answerTex).toBe('1');
    expect(result.view.incumbent?.authority).toBe('checked-original-request-snapshot');
    expect(ports.worldView).toHaveBeenCalledTimes(before);
    expect(competition.view().rows[0].native?.publication?.cost).toBe(9);
  });

  it('retains the first genuine returned publication as display data when the post-return live guard expires', async () => {
    const f = fixture({ count: 1 }),
      competition = await f.create();
    const originalRun = ports.runWorld.getMockImplementation()!;
    ports.runWorld.mockImplementation(async (...args) => {
      const result = await originalRun(...args);
      f.expire();
      return result;
    });
    const view = await competition.advance();
    expect(view.state).toBe('inconclusive');
    expect(view.incumbent).toBeUndefined();
    expect(view.lastReturnedPublication?.composition.ordinal).toBe(0);
    expect(view.lastReturnedPublication?.publication.solution.answerTex).toBe('1');
    expect(ports.worldView).not.toHaveBeenCalled();
    const result = competition.finish();
    expect(result.status).toBe('inconclusive');
    expect(result.view.lastReturnedPublication?.publication.authority).toBe('checked-request-snapshot');
    expect(result.view.coverage.finiteGlobalOptimality).toBe('not-certified');
  });

  it('ignores a late native reply after cancellation and never offers it to the common policy', async () => {
    const f = fixture({ count: 1 }),
      competition = await f.create();
    const originalRun = ports.runWorld.getMockImplementation()!;
    let release!: () => void, entered!: () => void;
    const enteredWorld = new Promise<void>((resolve) => {
      entered = resolve;
    });
    ports.runWorld.mockImplementation(async (...args) => {
      const blocked = new Promise<void>((resolve) => {
        release = resolve;
      });
      entered();
      await blocked;
      return originalRun(...args);
    });
    const pending = competition.advance();
    await enteredWorld;
    competition.cancel();
    release();
    const view = await pending;
    expect(view.state).toBe('cancelled');
    expect(view.lastReturnedPublication).toBeUndefined();
    expect(view.incumbent).toBeUndefined();
    expect(view.retained.candidates).toBe(0);
    expect(ports.worldView).not.toHaveBeenCalled();
    expect(competition.finish().status).toBe('inconclusive');
  });

  it('refuses route commitments by presence and unsupported methods before producer work', async () => {
    for (const input of [
      { slots: {}, route: null },
      { slots: {}, route: false },
      { slots: {}, method: 'traces' },
    ]) {
      const f = fixture();
      const result = await createFiniteProgramCompetition({ ...f.request, input: input as SolveInput });
      expect(result.status).toBe('unsupported');
      expect(ports.createProducer).not.toHaveBeenCalled();
    }
  });

  it('refuses a qualified query at the native run boundary before producer acquisition', async () => {
    const f = fixture();
    const unsupported = { ...f.request, run: { ...f.request.run, goalContract: 'qualified-section-area' } };
    const result = await createFiniteProgramCompetition(unsupported as unknown as Parameters<typeof createFiniteProgramCompetition>[0]);
    expect(result.status).toBe('unsupported');
    expect(ports.createProducer).not.toHaveBeenCalled();
    expect(ports.ledgers).toHaveLength(0);
  });
});
