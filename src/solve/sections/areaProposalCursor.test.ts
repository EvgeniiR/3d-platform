import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { freezeSnapshot, immutable, semanticPlaneId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import type { Triple } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { createSectionAreaProposalCursor, type SectionAreaProposalCursor } from './areaProposalCursor';
import { generateSectionAreaProposals } from './goalGeneration';
import {
  createSectionPlanAcquisition,
  ownsSectionPlanMaterialization,
  sectionPlanAcquisitionSourceFrame,
  sectionPlanAcquisitionAccounting,
} from './planAcquisition';
import { createSectionWorldInterner, prepareSectionSource, SECTION_RETAINED_WORLD_BYTES, SectionWorldCacheCapacity } from './prepare';
import { inventoryFixture, sectionInput } from './prepare.testSupport';
import { routeKey } from '../routes';
import { SECTION_AREA_PLANNERS } from './registry';
import { sourceTraceSectionBoundaryPlans } from './sourceTraceSectionStrategies';

function tiny() {
  const scene = templateScene('cube', { a: '2' }),
    triple: Triple = ['A', 'B1', 'D1'];
  const record = { triple },
    plane = semanticPlaneId(record),
    initial = createFigureSnapshot(scene, triple, { [plane]: record }, {});
  if (!initial) throw Error('Missing original source');
  const { id: _id, ...data } = initial;
  const base = freezeSnapshot({
    ...data,
    admission: { ...initial.admission!, question: { kind: 'section', plane: { refs: triple } } },
    section: { kind: 'section', plane, goalCorners: [] },
  });
  const context = proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false });
  const seed = sourceTraceSectionBoundaryPlans({ base, context, question: { kind: 'section', plane } })[0];
  if (!seed) throw Error('Missing tiny declared boundary');
  return { base, seed: immutable(seed) };
}
function finish(cursor: SectionAreaProposalCursor, supply: number) {
  let receipt = cursor.progress();
  for (let at = 0; at < 30_000 && receipt.state === 'running'; at++) receipt = cursor.advance(supply);
  expect(receipt.state).toBe('naturally-exhausted');
  return receipt;
}
function originalInput() {
  const entry = findLibraryTask('school-box-diagonal-section');
  if (!entry) throw Error('Missing real box task');
  const loaded = loadLibraryTask(entry);
  if (!loaded.ok) throw Error(loaded.error);
  return {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
}

it('preserves the exact old96 prefix, mathematical recipes and old construction debit count', () => {
  const source = prepareSectionSource(originalInput(), 'section');
  if (source.status !== 'ready') throw Error(source.status);
  const seed = sourceTraceSectionBoundaryPlans({ base: source.base, context: source.context, question: source.question })[0];
  const result = generateSectionAreaProposals(source.base, seed);
  expect(result.generation).toMatchObject({ generated: 96, examined: 277, planBudget: 96, constructionBudgetPerFamily: 256, capHit: true });
  const digests = result.plans.map((recipe) => ({
    id: recipe.id,
    recipeDigest: createHash('sha256').update(stableKey(recipe)).digest('hex'),
  }));
  // Independent prepare-only P6 inventory from the unchanged e2bc producer; no theorem search or proof fixture.
  expect(createHash('sha256').update(JSON.stringify(digests)).digest('hex')).toBe(
    'f92439cd20cc77d9c8ba2bdc0de5f77e05a7c1327b48d1092a02d92e474eef48',
  );
});

it('has identical ordered factors and cumulative paid work across micro supplies, including rejected geometry', () => {
  const { base, seed } = tiny();
  const results = [1, 7, 64].map((supply) => {
    const cursor = createSectionAreaProposalCursor(base, [seed], {
      profile: 'section-area-cooperative-factors-v1',
      seedCoverage: 'complete',
    });
    const receipt = finish(cursor, supply);
    expect(receipt.paid.inspections).toBeGreaterThan(receipt.paid.constructions[0].reduce((a, b) => a + b, 0));
    expect(receipt.areaExhausted).toBe(true);
    expect(receipt.retention.compositions).toBeGreaterThan(0);
    return { paid: receipt.paid, factors: stableKey(cursor.factors()) };
  });
  expect(results[1]).toEqual(results[0]);
  expect(results[2]).toEqual(results[0]);
});

it('resumes one unpaid checkpoint after monotone grants without redoing work or replacing prefix handles', () => {
  const { base, seed } = tiny();
  const cursor = createSectionAreaProposalCursor(base, [seed], {
    profile: 'section-area-cooperative-factors-v1',
    seedCoverage: 'prefix',
    allowance: { inspections: 0, states: 0, constructionsPerFamily: 0, compositions: 0 },
  });
  expect(cursor.advance(0).paid.inspections).toBe(0);
  const stopped = cursor.advance(1);
  expect(stopped.state).toBe('allowance-paused');
  expect(cursor.advance(64).paid).toEqual(stopped.paid);
  cursor.grant({ inspections: 2000, states: 2000, constructionsPerFamily: 256, compositions: 1 });
  let receipt = cursor.advance(64);
  while (receipt.state === 'running') receipt = cursor.advance(64);
  expect(receipt.state).toBe('allowance-paused');
  const handle = cursor.factors().compositions[0].handle,
    before = receipt.paid.inspections;
  cursor.grant({ compositions: 100, constructionsPerFamily: 512 });
  const exhausted = finish(cursor, 7);
  expect(exhausted.paid.inspections).toBeGreaterThan(before);
  expect(cursor.factors().compositions[0].handle).toBe(handle);
  expect(exhausted.generation).toBe('prefix');
  expect(exhausted.seedCoverage).toBe('prefix');
  expect(() => cursor.grant({ inspections: 1 })).toThrow('cumulative');
  const recipe = cursor.materialize(handle);
  expect(recipe.status).toBe('ready');
  cursor.cancel();
  expect(cursor.factors().compositions).toHaveLength(0);
  expect(() => cursor.materialize(handle)).toThrow('Foreign');
});

it('resumes the real193-prefix input to natural221 composition closure and materializes a source-valid exact recipe', () => {
  const input = originalInput();
  const opened = createSectionPlanAcquisition(input, SECTION_AREA_PLANNERS, {
    profile: 'section-area-cooperative-factors-v1',
    ceilings: { inspections: 100_000, states: 10_000, constructionsPerFamily: 2048, compositions: 2048 },
    allowance: { inspections: 100_000, states: 10_000, constructionsPerFamily: 256, compositions: 96 },
  });
  if (opened.status !== 'ready') throw Error(opened.status);
  const cursor = opened.acquisition;
  let receipt = cursor.advance(128);
  for (let at = 0; at < 500 && receipt.state === 'running'; at++) receipt = cursor.advance(128);
  expect(receipt.state).toBe('allowance-paused');
  const before = cursor.factors(),
    old = receipt.area.paid;
  expect(before.compositions.length).toBeGreaterThan(0);
  cursor.grant({ compositions: 2048, constructionsPerFamily: 2048 });
  receipt = cursor.advance(128);
  for (let at = 0; at < 500 && receipt.state === 'running'; at++) receipt = cursor.advance(128);
  expect(receipt.state).toBe('naturally-exhausted');
  expect(receipt.area.retention.compositions).toBe(221);
  expect(receipt.area.retention.worlds).toBe(9);
  expect(receipt.area).toMatchObject({ areaExhausted: true, generation: 'complete', scope: 'area-continuations-of-declared-seeds' });
  expect(receipt.area.paid.inspections).toBeGreaterThan(old.inspections);
  expect(cursor.factors().compositions[0].handle).toBe(before.compositions[0].handle);
  const descriptor = cursor.factors().compositions[0];
  const selected = cursor.materialize(descriptor.handle);
  expect(selected.status).toBe('ready');
  if (selected.status !== 'ready') throw Error(selected.reason);
  expect(SECTION_AUTHORITY.validate(selected.task.plans[0].snapshot)).toBe(true);
  expect(selected.task.plans[0].recipe.id).toBe(descriptor.id);
  expect(selected.task.plans).toHaveLength(1);
  expect(selected.task.generation!.some(({ capHit }) => capHit)).toBe(true);
  console.info(
    'Resumed real section acquisition',
    JSON.stringify({
      area: receipt.area,
      constructors: cursor.progress().constructors,
      materializedSnapshot: selected.task.plans[0].snapshot.id,
      sourceCapture: 'not-acquired',
      proofOptimum: 'not-queried',
    }),
  );
  input.scene!.points[0].name = 'Changed after acquired prefix';
  expect(cursor.progress().state).toBe('interrupted');
  expect(cursor.materialize(descriptor.handle)).toEqual({ status: 'pending', reason: 'source' });
});

it('normalizes accelerated boundary goal-corner obligations before exact terminal storage', () => {
  const source = prepareSectionSource(sectionInput(), 'section');
  if (source.status !== 'ready') throw Error(source.status);
  const original = inventoryFixture({ base: source.base, context: source.context, question: source.question })[0];
  const recipe = immutable({
    ...original,
    demands: [
      {
        binding: {
          kind: 'section.boundary' as const,
          plane: original.question.plane,
          cycle: original.cycle,
          placements: original.goalCorners,
          faces: [],
        },
        facts: [],
      },
    ],
  });
  expect(recipe.goalCorners.length).toBeGreaterThan(0);
  const cursor = createSectionAreaProposalCursor(
    source.base,
    [],
    {
      profile: 'section-area-cooperative-factors-v1',
      seedCoverage: 'complete',
    },
    [recipe],
  );
  const receipt = finish(cursor, 1);
  expect(receipt.retention.compositions).toBe(1);
  const result = cursor.materialize(cursor.factors().compositions[0].handle);
  if (result.status !== 'ready') throw Error(result.reason);
  expect(result.recipe.demands[0].facts).toEqual(recipe.goalCorners.map(({ point, edge }) => ({ kind: 'on-line', point, line: edge })));
});

it('releases unreachable continuation state at a hard ceiling while preserving the checked proposal prefix', () => {
  const { base, seed } = tiny();
  const another = immutable({
    ...seed,
    id: `${seed.id}.other-world`,
    planes: { ...seed.planes, extra: { triple: ['A', 'B1', 'D1'] as const } },
  });
  const cursor = createSectionAreaProposalCursor(
    base,
    [seed],
    {
      profile: 'section-area-cooperative-factors-v1',
      seedCoverage: 'complete',
      ceilings: { compositions: 1 },
    },
    [seed, another],
  );
  let receipt = cursor.advance(64);
  while (receipt.state === 'running') receipt = cursor.advance(64);
  expect(receipt.state).toBe('ceiling-bounded');
  expect(receipt.pending).toBe('compositions');
  expect(receipt.workingState).toMatchObject({
    residentFamilySlots: 0,
    residentStreams: 0,
    pendingRecipeBytesEstimate: 0,
    pendingFactorBytes: 0,
  });
  const descriptor = cursor.factors().compositions[0];
  expect(cursor.materialize(descriptor.handle).status).toBe('ready');
  expect(cursor.grant({}).pending).toBe('compositions');
  expect(cursor.advance(64).state).toBe('ceiling-bounded');
  expect(cursor.factors().compositions).toHaveLength(1);
});

it('retains only complete programs matching an authored route and refuses a missing route', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '2' }), taskKind: 'section', slots: { plane: ['A', 'B1', 'D1'] } }),
    method: 'synthetic' as const,
    route: { kind: 'traces' as const, sections: [] },
  };
  const opened = createSectionPlanAcquisition(
    input,
    (args) => {
      const seed = sourceTraceSectionBoundaryPlans({ ...args, route: undefined })[0];
      return [
        { ...seed, id: 'foreign-route', route: { kind: 'traces' as const, sections: [['A', 'B', 'C']] } },
        { ...seed, id: 'authored-route', route: input.route },
      ];
    },
    { profile: 'section-area-cooperative-factors-v1' },
  );
  if (opened.status !== 'ready') throw Error(opened.status);
  opened.acquisition.advance(64);
  const factors = opened.acquisition.factors();
  expect(factors.compositions.length).toBeGreaterThan(0);
  expect(factors.headers.every((header) => !!header.route && routeKey(header.route) === routeKey(input.route))).toBe(true);
  const first = opened.acquisition.materialize(factors.compositions[0].handle);
  expect(first.status).toBe('ready');
  if (first.status === 'ready') expect(first.task.plans[0].recipe.id).toBe('authored-route');
  opened.acquisition.cancel();
  const missing = createSectionPlanAcquisition(
    input,
    (args) => sourceTraceSectionBoundaryPlans({ ...args, route: undefined }).map((seed) => ({ ...seed, route: undefined })),
    {
      profile: 'section-area-cooperative-factors-v1',
    },
  );
  expect(missing).toEqual({ status: 'outside-framework', reason: 'route' });
});

it('resumes the real cube family checkpoint256 and reaches the same257 frontier without losing its branch', () => {
  const entry = findLibraryTask('cube-section-hexagon');
  if (!entry) throw Error('Missing real cube task');
  const loaded = loadLibraryTask(entry);
  if (!loaded.ok) throw Error(loaded.error);
  const source = prepareSectionSource(
    { ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }), method: 'synthetic' },
    'section',
  );
  if (source.status !== 'ready') throw Error(source.status);
  const seed = immutable(sourceTraceSectionBoundaryPlans({ base: source.base, context: source.context, question: source.question })[0]);
  // The eager source frontier includes all current metric continuations; its debit remains separate from the paused cursor.
  expect(generateSectionAreaProposals(source.base, seed).generation).toMatchObject({ generated: 29, examined: 494, capHit: true });
  const open = (constructionsPerFamily: number) =>
    createSectionAreaProposalCursor(source.base, [seed], {
      profile: 'section-area-cooperative-factors-v1',
      seedCoverage: 'prefix',
      ceilings: { constructionsPerFamily: 257 },
      allowance: { constructionsPerFamily },
    });
  const resumed = open(256);
  let receipt = resumed.advance(64);
  for (let at = 0; at < 5000 && receipt.state === 'running'; at++) receipt = resumed.advance(64);
  expect(receipt, JSON.stringify(receipt)).toMatchObject({ state: 'allowance-paused', pending: 'constructionsPerFamily' });
  expect(Math.max(...receipt.paid.constructions.flat())).toBe(256);
  const prefix = resumed.factors(),
    paid = receipt.paid;
  expect(resumed.advance(64).paid).toEqual(paid);
  resumed.grant({ constructionsPerFamily: 257 });
  receipt = resumed.advance(64);
  for (let at = 0; at < 5000 && receipt.state === 'running'; at++) receipt = resumed.advance(64);
  expect(Math.max(...receipt.paid.constructions.flat())).toBe(257);
  expect(receipt.state).toBe('ceiling-bounded');
  expect(receipt.generation).toBe('prefix');
  expect(
    resumed
      .factors()
      .compositions.slice(0, prefix.compositions.length)
      .map((item) => item.handle),
  ).toEqual(prefix.compositions.map((item) => item.handle));
  const uninterrupted = open(257);
  let direct = uninterrupted.advance(64);
  for (let at = 0; at < 5000 && direct.state === 'running'; at++) direct = uninterrupted.advance(64);
  expect(direct.paid).toEqual(receipt.paid);
  expect(stableKey(uninterrupted.factors())).toBe(stableKey(resumed.factors()));
  resumed.cancel();
  uninterrupted.cancel();
});

it('charges a combined identity-shared world cache before admission and preserves valid terminal handles on capacity', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '2' }), taskKind: 'section', slots: { plane: ['A', 'B1', 'D1'] } }),
    method: 'synthetic' as const,
  };
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.status);
  const recipe = immutable(sourceTraceSectionBoundaryPlans({ base: source.base, context: source.context, question: source.question })[0]);
  const other = immutable({
    ...recipe,
    id: `${recipe.id}.other-plane`,
    planes: { ...recipe.planes, extra: { triple: ['A', 'B1', 'D1'] as const } },
  });
  const measured = createSectionWorldInterner(source, { retainedBytes: SECTION_RETAINED_WORLD_BYTES });
  const first = measured.plan(recipe),
    firstBytes = measured.accounting().retainedBytes!;
  const second = measured.plan(other);
  expect(first.snapshot).not.toBe(second.snapshot);
  expect(first.snapshot.points.A).toBe(second.snapshot.points.A);
  expect(first.snapshot.sources).toEqual(second.snapshot.sources);
  expect(measured.accounting().retainedBytes).toBeLessThan(
    measured.accounting().snapshotBytesEstimate + measured.accounting().auditBytesEstimate,
  );
  const bounded = createSectionWorldInterner(source, { retainedBytes: firstBytes });
  const retained = bounded.plan(recipe);
  const before = bounded.accounting().retainedBytes;
  for (let retry = 0; retry < 2; retry++) {
    expect(() => bounded.plan(other)).toThrow(SectionWorldCacheCapacity);
    expect(bounded.accounting().retainedBytes).toBe(before);
    expect(bounded.plan(recipe).snapshot).toBe(retained.snapshot);
  }
  const opened = createSectionPlanAcquisition(input, () => [recipe], {
    profile: 'section-area-cooperative-factors-v1',
    retainedWorldBytes: 0,
  });
  if (opened.status !== 'ready') throw Error(opened.status);
  opened.acquisition.advance(64);
  const handle = opened.acquisition.factors().compositions[0].handle;
  expect(opened.acquisition.materialize(handle)).toMatchObject({ status: 'capacity', reason: 'world-cache', ceilingBytes: 0 });
  expect(opened.acquisition.factors().compositions[0].handle).toBe(handle);
  expect(opened.acquisition.progress().constructors.retainedBytes).toBe(0);
  opened.acquisition.cancel();
  measured.release();
  bounded.release();
});

it('binds materialized tasks to the original source and issued terminal through pauses and lifetime changes', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '2' }), taskKind: 'section', slots: { plane: ['A', 'B1', 'D1'] } }),
    method: 'synthetic' as const,
  };
  const open = () => {
    const result = createSectionPlanAcquisition(input, (args) => sourceTraceSectionBoundaryPlans(args), {
      profile: 'section-area-cooperative-factors-v1',
      ceilings: { compositions: 1 },
    });
    if (result.status !== 'ready') throw Error(result.status);
    let progress = result.acquisition.advance(64);
    for (let at = 0; at < 100 && progress.state === 'running'; at++) progress = result.acquisition.advance(64);
    expect(progress.state).toBe('ceiling-bounded');
    const handle = result.acquisition.factors().compositions[0].handle;
    const selected = result.acquisition.materialize(handle);
    if (selected.status !== 'ready') throw Error(selected.reason);
    return { owner: result.acquisition, task: selected.task, handle };
  };
  const first = open(),
    second = open();
  expect(first.task.input).toBe(sectionPlanAcquisitionSourceFrame(first.owner).input);
  expect(first.task.question).toBe(sectionPlanAcquisitionSourceFrame(first.owner).question);
  expect(first.task.context).toBe(sectionPlanAcquisitionSourceFrame(first.owner).context);
  expect(Object.isFrozen(sectionPlanAcquisitionSourceFrame(first.owner))).toBe(true);
  expect(ownsSectionPlanMaterialization(first.owner, first.task, first.handle)).toBe(true);
  expect(ownsSectionPlanMaterialization(first.owner, immutable(structuredClone(first.task)), first.handle)).toBe(false);
  expect(ownsSectionPlanMaterialization(first.owner, first.task, JSON.parse(JSON.stringify(first.handle)))).toBe(false);
  expect(ownsSectionPlanMaterialization(first.owner, first.task, second.handle)).toBe(false);
  let calls = 0;
  const foreign = Object.defineProperty({}, 'input', {
    get: () => {
      calls++;
      return first.task.input;
    },
  });
  expect(ownsSectionPlanMaterialization(first.owner, foreign as typeof first.task, first.handle)).toBe(false);
  expect(ownsSectionPlanMaterialization(first.owner, foreign as typeof first.task, undefined as unknown as typeof first.handle)).toBe(
    false,
  );
  expect(
    ownsSectionPlanMaterialization(first.owner, immutable(structuredClone(first.task)), undefined as unknown as typeof first.handle),
  ).toBe(false);
  expect(calls).toBe(0);
  const fake = {
    sourceFrame: () => {
      calls++;
      return sectionPlanAcquisitionSourceFrame(first.owner);
    },
    ownsMaterialization: () => {
      calls++;
      return true;
    },
  };
  expect(ownsSectionPlanMaterialization(fake as unknown as typeof first.owner, first.task, first.handle)).toBe(false);
  expect(() => sectionPlanAcquisitionSourceFrame(fake as unknown as typeof first.owner)).toThrow('Foreign');
  expect(calls).toBe(0);
  second.owner.cancel();
  expect(ownsSectionPlanMaterialization(second.owner, second.task, second.handle)).toBe(false);
  expect(second.owner.materialize(second.handle)).toEqual({ status: 'pending', reason: 'cancelled' });
  input.scene!.points[0].name = 'Changed original source';
  expect(ownsSectionPlanMaterialization(first.owner, first.task, first.handle)).toBe(false);
  expect(first.owner.progress().state).toBe('interrupted');
});

it('reads authentic historical acquisition counters without source checks or supplied facade callbacks', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '2' }), taskKind: 'section', slots: { plane: ['A', 'B1', 'D1'] } }),
    method: 'synthetic' as const,
  };
  const opened = createSectionPlanAcquisition(input, [], { profile: 'section-area-cooperative-factors-v1' });
  if (opened.status !== 'ready') throw Error(opened.status);
  const owner = opened.acquisition;
  owner.advance(3);
  const before = sectionPlanAcquisitionAccounting(owner)!;
  expect(Object.isFrozen(before)).toBe(true);
  expect(Object.isFrozen(before.area.paid)).toBe(true);
  expect(sectionPlanAcquisitionAccounting(owner)?.guard).toEqual(before.guard);
  let calls = 0;
  const fake = {
    progress: () => {
      calls++;
      return before;
    },
  };
  expect(sectionPlanAcquisitionAccounting(fake as unknown as typeof owner)).toBeUndefined();
  expect(sectionPlanAcquisitionAccounting({ ...owner })).toBeUndefined();
  expect(
    sectionPlanAcquisitionAccounting(
      new Proxy(owner, {
        get: () => {
          calls++;
          return before;
        },
      }),
    ),
  ).toBeUndefined();
  expect(calls).toBe(0);
  input.scene!.points[0].name = 'Changed before source authentication';
  expect(() => sectionPlanAcquisitionSourceFrame(owner)).toThrow('changed');
  const failed = sectionPlanAcquisitionAccounting(owner)!;
  expect(failed.state).toBe('interrupted');
  expect(failed.guard.work).toBeGreaterThan(before.guard.work);
  expect(failed.area.paid).toEqual(before.area.paid);
  expect(sectionPlanAcquisitionAccounting(owner)?.guard).toEqual(failed.guard);
  const freshInput = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '2' }), taskKind: 'section', slots: { plane: ['A', 'B1', 'D1'] } }),
    method: 'synthetic' as const,
  };
  const second = createSectionPlanAcquisition(freshInput, [], { profile: 'section-area-cooperative-factors-v1' });
  if (second.status !== 'ready') throw Error(second.status);
  second.acquisition.advance(3);
  const paid = sectionPlanAcquisitionAccounting(second.acquisition)!.area.paid;
  second.acquisition.cancel();
  expect(sectionPlanAcquisitionAccounting(second.acquisition)).toMatchObject({ state: 'cancelled', area: { paid } });
  expect(() => sectionPlanAcquisitionSourceFrame(second.acquisition)).toThrow('cancelled');
  expect(sectionPlanAcquisitionAccounting(second.acquisition)?.area.paid).toEqual(paid);
});
