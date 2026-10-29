import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { withCompetitionScope } from '../claim/competitionScope';
import { sectionPreparationRequest } from './preparationRequest';
import { prepareSection } from './prepare';
import { createSectionPlanAcquisition } from './planAcquisition';
import { prepareSectionAreaGoalGraph } from './areaGoalGraphSolve';
import { withLegacySectionArea } from './metricAreaGoalGraph';
import { prepareSectionShared } from './sharedPreparation';
import { solvePreparedSection } from './solve';
import * as boundaries from './sourceTraceSectionStrategies';
import { createMetricGoalGraphCompiler } from '../planning/metricGoalGraph';
import { SECTION_RULES } from './registry';
import * as capabilities from '../planning/structure/metricGoalCapabilities';

const input = () =>
  assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '5' }), taskKind: 'section', slots: { plane: ['B', 'D', 'A1'] } });
afterEach(() => vi.restoreAllMocks());
it('shares source and identical boundary work across consumers, retaining independent leases and full debits', () => {
  const run = vi.spyOn(boundaries, 'sourceTraceSectionBoundaries');
  withCompetitionScope({ id: 'section-request', preparations: new Map() }, () => {
    const original = input();
    const first = withLegacySectionArea(false, () => prepareSection(original, 'section', []));
    const opened = createSectionPlanAcquisition(original, [], { profile: 'section-area-cooperative-factors-v1' });
    if (first.status !== 'ready' || opened.status !== 'ready') throw Error('Missing preparations');
    expect(run).toHaveBeenCalledTimes(1);
    const request = sectionPreparationRequest(original, 'section');
    expect(request.accounting()).toMatchObject({ admissions: 1, boundaryRuns: 1, boundaryLeases: 2 });
    expect(opened.acquisition.progress().upstream[0]).toEqual(first.generation!.find((stage) => stage.id === 'boundary'));
    opened.acquisition.cancel();
    expect(solvePreparedSection(first).status).toBe('proved');
    // The one-boundary experimental language has a distinct resource envelope and fresh compiler lease.
    const graph = prepareSectionAreaGoalGraph(original, { expansionDepth: 4 });
    expect(graph.status).toBe('ready');
    expect(run).toHaveBeenCalledTimes(2);
    expect(sectionPreparationRequest(original, 'section').boundaries()).toBe(request.boundaries());
    expect(request.accounting().boundaryWork).toBeGreaterThan(0);
    const other = sectionPreparationRequest({ ...original, method: 'traces' }, 'section');
    expect(other.source).not.toBe(request.source);
    other.boundaries();
    expect(run).toHaveBeenCalledTimes(3);
    const capped = request.boundaries({ maxStates: 0 });
    expect(capped.stats.capHit).toBe(true);
    expect(request.boundaries({ maxStates: 0 })).toBe(capped);
    expect(request.boundaries().stats.limits.states).toBe(128);
    expect(run).toHaveBeenCalledTimes(4);
    request.boundaries({ maxStates: 1 });
    request.boundaries({ maxStates: 2 });
    expect(request.accounting()).toMatchObject({ boundaryRetained: 4, boundaryRetentionOmissions: 1 });
  });
});
it('does not reuse stale input or transfer a frontier to a different request map', () => {
  const original = input(),
    preparations = new Map<string, unknown>();
  const first = withCompetitionScope({ id: 'first', preparations }, () => sectionPreparationRequest(original, 'section'));
  first.boundaries();
  const copy = withCompetitionScope({ id: 'second', preparations: new Map() }, () => sectionPreparationRequest(original, 'section'));
  expect(copy.accounting().boundaryRuns).toBe(0);
  const counterfeit = new Map<string, unknown>([['identity:section-source-boundaries:section', new WeakMap([[original, { ...first }]])]]);
  expect(() =>
    withCompetitionScope({ id: 'copied-facade', preparations: counterfeit }, () => sectionPreparationRequest(original, 'section')),
  ).toThrow('Foreign section preparation request');
  const foreign = input();
  const transplanted = new Map<string, unknown>([['identity:section-source-boundaries:section', new WeakMap([[foreign, first]])]]);
  expect(() =>
    withCompetitionScope({ id: 'another-source', preparations: transplanted }, () => sectionPreparationRequest(foreign, 'section')),
  ).toThrow('Foreign section preparation request');
  original.scene!.points[0].name = 'Changed';
  expect(() => first.source).toThrow();
  expect(() => withCompetitionScope({ id: 'first-again', preparations }, () => sectionPreparationRequest(original, 'section'))).toThrow();
});
it('enrolls each section compiler snapshot once and rebinds method graphs without repeating boundary acquisition', () => {
  const inspect = vi.spyOn(capabilities, 'inspectMetricGoalCapability');
  const run = vi.spyOn(boundaries, 'sourceTraceSectionBoundaries');
  const original = input();
  const first = prepareSectionShared({ ...original, method: 'synthetic' }, 'section');
  const before = run.mock.calls.length;
  const second = prepareSectionShared({ ...original, method: 'traces' }, 'section');
  expect(run.mock.calls.length).toBe(before);
  if (first.status !== 'ready' || second.status !== 'ready') throw Error('Missing methods');
  expect(inspect.mock.calls.filter(([snapshot]) => snapshot === first.plans.find((plan) => plan.goalGraph)!.snapshot)).toHaveLength(2);
  // One observation per independently compiled context, rather than validation plus compilation in each.
  expect(second.plans.filter((plan) => plan.goalGraph).every((plan) => plan.goalGraph!.context.method === 'traces')).toBe(true);
  expect(solvePreparedSection(second).status).toBe('proved');
  const calls = inspect.mock.calls.length;
  expect(prepareSectionShared({ ...original, method: 'traces' }, 'section')).toBe(second);
  expect(inspect.mock.calls.length).toBe(calls);
});

it('keeps graph budgets, seeds and publisher contexts independent when reusing enrollment', () => {
  const task = withLegacySectionArea(false, () => prepareSection(input(), 'section', []));
  if (task.status !== 'ready') throw Error('Missing metric section');
  const plan = task.plans[0],
    compiler = createMetricGoalGraphCompiler(plan.snapshot, task.context);
  const program = {
    roots: [{ kind: 'triangle-area-sq' as const, triangle: ['B', 'D', 'A1'] as const }],
    publisher: plan.goalGraph!.publisher,
    domain: { id: 'enrollment-reuse-test', expansionDepth: 4 },
  };
  const capped = compiler.compile(program, SECTION_RULES, [], { work: 0 });
  const complete = compiler.compile(program, SECTION_RULES);
  expect(capped.graph.enumeration).toBe('bounded');
  expect(complete.graph.enumeration).toBe('complete');
  expect(complete.graph.alternatives.some((alternative) => alternative.binding.kind === 'area.heron')).toBe(true);
  const otherPublisher = compiler.compile({ ...program, publisher: { ...program.publisher, id: 'another-consumer' } }, SECTION_RULES);
  expect(otherPublisher.graph.namespace).not.toBe(complete.graph.namespace);
  const seeded = compiler.compile(program, SECTION_RULES, plan.goalGraph!.seeds);
  expect(seeded.graph.program).not.toBe(complete.graph.program);
  expect(seeded.graph.seeds.length).toBeGreaterThan(0);
});
