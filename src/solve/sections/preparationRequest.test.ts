import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { withCompetitionScope } from '../claim/competitionScope';
import { sectionPreparationRequest } from './preparationRequest';
import { prepareSection } from './prepare';
import { withLegacySectionArea } from './metricAreaGoalGraph';
import { createMetricGoalGraphCompiler } from '../planning/metricGoalGraph';
import { SECTION_RULES } from './registry';

const input = () =>
  assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '5' }), taskKind: 'section', slots: { plane: ['B', 'D', 'A1'] } });
afterEach(() => vi.restoreAllMocks());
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
