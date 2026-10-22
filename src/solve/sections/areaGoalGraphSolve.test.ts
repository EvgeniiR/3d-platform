import { afterEach, expect, it, vi } from 'vitest';
import { SYMBOL_SCALE } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import * as publicPresentation from '../publicPresentation';
import { MetricSpine } from '../planning/metricDemands';
import { canonicalFaces } from '../solveInputFaces';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSectionAreaGoalGraph, solveSectionAreaGoalGraph } from './areaGoalGraphSolve';
import { compileSectionAreaGoalGraph } from './areaGoalGraph';
import { sectionGoalPolicy } from './goalPolicy';
import { extendNativeSectionAreaRecipes } from './nativeSectionAreaStrategies';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { solvePreparedSection } from './solve';

afterEach(() => vi.restoreAllMocks());
const input = () => ({
  ...assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '12' }),
    taskKind: 'section',
    slots: { target: ['figure'], plane: ['B', 'D', 'A1'] },
  }),
  method: 'synthetic' as const,
  scale: SYMBOL_SCALE,
});
const options = { expansionDepth: 4, graphLimits: { work: 10000, goals: 512, alternatives: 1024 } };
function diagonalInput() {
  const task = LIBRARY.find((entry) => entry.id === 'school-box-diagonal-section')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  return canonicalFaces({
    ...assembleSolveInput({
      scene: loaded.loaded.scene,
      taskKind: task.kind,
      slots: loaded.loaded.slots,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    }),
    method: 'synthetic',
  });
}

it('competes and publishes one public native section with the existing finalizer and fresh replay', () => {
  const publish = vi.spyOn(publicPresentation, 'presentPublicSolution');
  const ensure = vi.spyOn(MetricSpine.prototype, 'ensureLength').mockImplementation(() => {
    throw Error('No selected metric tail');
  });
  const result = solveSectionAreaGoalGraph(input(), options);
  ensure.mockRestore();
  expect(result.outcome.status, 'reason' in result.outcome ? result.outcome.reason : result.outcome.status).toBe('proved');
  if (result.outcome.status !== 'proved') throw Error(result.outcome.status);
  const outcome = result.outcome;
  expect(radEq(outcome.squaredArea, parseExact('936'))).toBe(true);
  expect(outcome.candidates?.available).toBe(1);
  expect(outcome.attempts).toHaveLength(1);
  expect(result.graph?.publisher.goalPolicy).toBe(sectionGoalPolicy(outcome.snapshot, outcome.proof.context).id);
  expect(publish).toHaveBeenCalledTimes(1);
  expect(result.publicSolution?.answerTex).toContain('6\\sqrt{26}');
  expect(result.publicSolution?.answerTex).toContain('a^{2}');
  expect(result.publicSolution?.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
  expect(result.publicSolution?.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
  const checked = replay(
    outcome.snapshot,
    { root: outcome.proof.root, applications: outcome.proof.applications.map((app) => app.id) },
    outcome.store,
    SECTION_RULES,
    { auxiliaries: 3, goalCorners: 0 },
    SECTION_AUTHORITY,
    { context: outcome.proof.context, goalPolicy: sectionGoalPolicy(outcome.snapshot, outcome.proof.context) },
  );
  expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);

  // Compare the existing imperative native recipe in exactly this admitted snapshot, without preparing formula siblings.
  const prepared = prepareSectionAreaGoalGraph(input(), options);
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const recipe = extendNativeSectionAreaRecipes(prepared.task.plans[0].snapshot, prepared.task.context, prepared.construction)[0];
  expect(recipe).toBeDefined();
  expect(stableKey(recipe.auxiliaries)).toBe(stableKey(prepared.construction.auxiliaries));
  // The old tail retains additional names for the same native plane carriers. Both programs
  // receive their union before compilation, so the comparison has one exact snapshot identity.
  const { id: _previousId, ...snapshotInput } = prepared.task.plans[0].snapshot;
  const snapshot = freezeSnapshot({
    ...snapshotInput,
    planes: { ...recipe.planes, ...prepared.task.plans[0].snapshot.planes },
  });
  const task = {
    ...prepared.task,
    plans: [{ ...prepared.task.plans[0], snapshot, recipe }],
    generation: [],
  };
  const commonGraph = compileSectionAreaGoalGraph({
    snapshot,
    context: task.context,
    publisher: {
      ...prepared.compiled.graph.publisher,
      goalPolicy: sectionGoalPolicy(snapshot, task.context).id,
      presentation: createSectionRenderPolicy([snapshot]).id,
    },
    registry: SECTION_RULES,
    construction: prepared.construction.demands,
    cycle: prepared.construction.cycle,
    expansionDepth: options.expansionDepth,
    limits: options.graphLimits,
  });
  const compared = solvePreparedSection(task, { goalGraph: commonGraph });
  const baseline = solvePreparedSection(task);
  expect(compared.status).toBe('proved');
  if (compared.status !== 'proved' || compared.kind !== 'section') throw Error(compared.status);
  expect(baseline.status).toBe('proved');
  if (baseline.status !== 'proved' || baseline.kind !== 'section') throw Error(baseline.status);
  expect(baseline.snapshot.id).toBe(compared.snapshot.id);
  expect(radEq(baseline.squaredArea, compared.squaredArea)).toBe(true);
  expect(radEq(compared.squaredArea, outcome.squaredArea)).toBe(true);
  expect(baseline.selection?.objective).toBe(compared.selection?.objective);
  expect(baseline.candidates?.available).toBe(1);
}, 15000);

it('rejects foreign context, publisher and checker ownership before searching', () => {
  const prepared = prepareSectionAreaGoalGraph(input(), options);
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const { compiled, task } = prepared;
  const solve = (goalGraph = compiled) => solvePreparedSection(task, { goalGraph });
  const invalid = [
    { ...compiled, graph: { ...compiled.graph, publisher: { ...compiled.graph.publisher, goalPolicy: 'foreign' } } },
    { ...compiled, graph: { ...compiled.graph, publisher: { ...compiled.graph.publisher, presentation: 'foreign' } } },
    { ...compiled, graph: { ...compiled.graph, context: { ...compiled.graph.context, method: 'traces' as const } } },
    { ...compiled, registry: compiled.registry.map((rule, at) => (at ? rule : { ...rule, check: () => null })) },
    {
      ...compiled,
      registry: compiled.registry.map((rule) =>
        rule.boundDiscovery ? { ...rule, boundDiscovery: { ...rule.boundDiscovery, *propose() {} } } : rule,
      ),
    },
  ];
  for (const program of invalid) expect(solve(program)).toEqual({ status: 'outside-framework', reason: 'configuration' });
  const mutableRegistry = SECTION_RULES.map((rule) => ({
    ...rule,
    boundDiscovery: rule.boundDiscovery && { ...rule.boundDiscovery },
  }));
  const mutable = prepareSectionAreaGoalGraph(input(), { ...options, rules: mutableRegistry });
  if (mutable.status !== 'ready') throw Error(mutable.status);
  const mutated = mutableRegistry.find((rule) => rule.boundDiscovery && mutable.compiled.registry.some((c) => c.id === rule.id))!;
  mutated.boundDiscovery!.propose = function* () {};
  expect(solvePreparedSection(mutable.task, { goalGraph: mutable.compiled, rules: mutableRegistry })).toEqual({
    status: 'outside-framework',
    reason: 'configuration',
  });
  expect(
    solvePreparedSection(
      { ...task, plans: [...task.plans, { ...task.plans[0], recipe: { ...task.plans[0].recipe, id: 'rival' } }] },
      { goalGraph: compiled },
    ),
  ).toEqual({ status: 'outside-framework', reason: 'configuration' });
});

it('retains an exhausted compiler budget as incomplete search and does not publish', () => {
  const publish = vi.spyOn(publicPresentation, 'presentPublicSolution');
  const result = solveSectionAreaGoalGraph(input(), { expansionDepth: 4, graphLimits: { work: 0 } });
  expect(result.graph?.enumeration).toBe('bounded');
  expect(result.outcome.status).toBe('not-found');
  if (result.outcome.status !== 'not-found') throw Error(result.outcome.status);
  expect(result.outcome.reason).toBe('budget');
  expect(result.publicSolution).toBeUndefined();
  expect(publish).not.toHaveBeenCalled();
});

it('publishes the original diagonal section through one graph at ordinary search limits', () => {
  const source = diagonalInput();
  expect(source.chapter).toBe('perpendicularity');
  const ensure = vi.spyOn(MetricSpine.prototype, 'ensureLength').mockImplementation(() => {
    throw Error('No metric recipe generation');
  });
  const result = solveSectionAreaGoalGraph(source, { ...options, expansionDepth: 5 });
  ensure.mockRestore();
  expect(result.outcome.status, 'reason' in result.outcome ? result.outcome.reason : result.outcome.status).toBe('proved');
  if (result.outcome.status !== 'proved') throw Error(result.outcome.status);
  const outcome = result.outcome;
  expect(radEq(outcome.squaredArea, parseExact('3600'))).toBe(true);
  expect(result.publicSolution?.answerTex).toBe('S = 60');
  expect(outcome.candidates?.available).toBe(1);
  expect(outcome.attempts).toHaveLength(1);
  expect(outcome.attempts[0].allocatedLimits.combinations).toBe(8192);
  expect(outcome.attempts[0].allocatedLimits.proposals).toBe(24576);
  expect(outcome.proof.applications.some((app) => app.rule === 'section.area-rectangle')).toBe(true);
  expect(outcome.proof.applications.every((app) => !app.introduces.length)).toBe(true);
  expect(result.graph?.domain.id).toBe('section-fans-one-chord-rectangles-v2');
  expect(result.graph?.domain.expansionDepth).toBe(5);
  expect(result.graph?.stats.examined).toBeLessThanOrEqual(options.graphLimits.work);
}, 15000);

it('keeps the diagonal graph and an existing native recipe on one snapshot and objective', () => {
  const prepared = prepareSectionAreaGoalGraph(diagonalInput(), { ...options, expansionDepth: 5 });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const recipe = extendNativeSectionAreaRecipes(prepared.task.plans[0].snapshot, prepared.task.context, prepared.construction)[0];
  if (!recipe) throw Error('Missing native recipe');
  const { id: _previousId, ...snapshotInput } = prepared.task.plans[0].snapshot;
  const snapshot = freezeSnapshot({
    ...snapshotInput,
    planes: { ...recipe.planes, ...prepared.task.plans[0].snapshot.planes },
  });
  const task = { ...prepared.task, plans: [{ ...prepared.task.plans[0], snapshot, recipe }], generation: [] };
  const compiled = compileSectionAreaGoalGraph({
    snapshot,
    context: task.context,
    publisher: {
      ...prepared.compiled.graph.publisher,
      goalPolicy: sectionGoalPolicy(snapshot, task.context).id,
      presentation: createSectionRenderPolicy([snapshot]).id,
    },
    registry: SECTION_RULES,
    construction: prepared.construction.demands,
    cycle: prepared.construction.cycle,
    expansionDepth: 5,
    limits: options.graphLimits,
  });
  const graph = solvePreparedSection(task, { goalGraph: compiled });
  const baseline = solvePreparedSection(task);
  if (graph.status !== 'proved' || graph.kind !== 'section') throw Error(graph.status);
  if (baseline.status !== 'proved' || baseline.kind !== 'section') throw Error(baseline.status);
  expect(graph.snapshot.id).toBe(baseline.snapshot.id);
  expect(graph.attempts[0].allocatedLimits).toEqual(baseline.attempts[0].allocatedLimits);
  expect(graph.selection?.objective).toBe(baseline.selection?.objective);
  expect(graph.selection!.score).toBeLessThanOrEqual(baseline.selection!.score);
  expect(radEq(graph.squaredArea, baseline.squaredArea)).toBe(true);
  expect(graph.candidates?.available).toBe(1);
  expect(baseline.candidates?.available).toBe(1);
  expect(compiled.graph.enumeration).toBe('bounded');
  expect(graph.search).toBe('bounded');
}, 15000);

it('retains all rectangle traversals over shared corner goals and reports the default compiler frontier', () => {
  const prepared = prepareSectionAreaGoalGraph(diagonalInput(), { ...options, expansionDepth: 5 });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const { graph } = prepared.compiled;
  const shapes = graph.alternatives.filter((a) => a.binding.kind === 'section.shape' && a.binding.property === 'rectangle');
  expect(new Set(shapes.map((a) => stableKey(a.binding))).size).toBe(8);
  expect(new Set(shapes.map((a) => a.target)).size).toBe(1);
  expect(new Set(shapes.map((a) => a.premises[2])).size).toBe(4);
  expect(graph.alternatives.some((a) => a.binding.kind === 'section.area-fan')).toBe(true);
  expect(graph.alternatives.some((a) => a.binding.kind === 'section.area-partition')).toBe(true);
  const bounded = prepareSectionAreaGoalGraph(diagonalInput(), { expansionDepth: 5 });
  if (bounded.status !== 'ready') throw Error(bounded.status);
  expect(bounded.compiled.graph.limits).toEqual({ work: 256, goals: 64, alternatives: 256 });
  expect(bounded.compiled.graph.enumeration).toBe('bounded');
  expect(bounded.compiled.graph.caps).toContain('goals');
  expect(bounded.compiled.graph.nodes.length).toBeLessThanOrEqual(64);
});
