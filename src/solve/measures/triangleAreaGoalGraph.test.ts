import { measureAuxiliaries } from './ruleDemands';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withTechniques } from '../planning/techniques/registry';
import * as strategies from './strategies';
import * as fallbacks from './goalConstructions';
import * as wholeArea from '../planning/techniques/imperativeTriangleArea';
import { prepareMeasure as prepareWithConstructionContexts } from './prepare';
import { withMetricGoalConstructions } from '../planning/metricGoalConstructions';
// These contracts isolate the existing fixed-domain producer; auxiliary worlds have their own production contracts.
const prepareMeasure: typeof prepareWithConstructionContexts = (...args) =>
  withMetricGoalConstructions(false, () => prepareWithConstructionContexts(...args));
import { createMeasureCompetitionRequest, measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import { compileTriangleAreaGoalGraph } from '../planning/triangleAreaGoalGraph';
import * as triangleCompiler from '../planning/triangleAreaGoalGraph';
import { MetricSpine } from '../planning/metricDemands';

afterEach(() => vi.restoreAllMocks());
function prepare(id: string, params: Record<string, string>, triangle: string[]) {
  return withTechniques([], () =>
    prepareMeasure(
      'triangle-area',
      assembleSolveInput({
        scene: templateScene(id, params),
        taskKind: 'triangle-area',
        slots: { tri: triangle },
      }),
    ),
  );
}
function disableWholeAreaProducers() {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
  vi.spyOn(wholeArea, 'appendTriangleArea').mockImplementation(() => {
    throw Error('Whole-area builder called');
  });
}

describe('ordinary goal-driven triangle area', () => {
  it('compiles the final admitted area world once with no imperative metric requests', () => {
    disableWholeAreaProducers();
    const calls = vi.spyOn(triangleCompiler, 'compileTriangleAreaGoalGraph');
    for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership'] as const)
      vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
        throw Error('Imperative metric request');
      });
    const task = prepare('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' }, ['A', 'B', 'C1']);
    if (task.status !== 'ready') throw Error(task.reason);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(task.plans[0].goalGraph!.seeds).toEqual([]);
    expect(solvePreparedMeasure(task).status).toBe('proved');
  });

  it('reports interrupted graph enumeration without refreshing it in a second compilation', () => {
    disableWholeAreaProducers();
    const compile = triangleCompiler.compileTriangleAreaGoalGraph;
    const calls = vi
      .spyOn(triangleCompiler, 'compileTriangleAreaGoalGraph')
      .mockImplementationOnce((snapshot, context, triangle, registry, seeds) =>
        compile(snapshot, context, triangle, registry, seeds, { work: 0 }),
      );
    const task = prepare('box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'C1']);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(task).toMatchObject({ status: 'outside-framework', reason: 'generation-budget' });
    if (task.status !== 'outside-framework') throw Error(task.status);
    expect(task.generation).toContainEqual(expect.objectContaining({ id: 'triangle-area-goal-graph', generated: 0, capHit: true }));
    expect(calls.mock.results[0].value.graph).toMatchObject({ enumeration: 'bounded', alternatives: [], roots: [], caps: ['work'] });
    expect('plans' in task).toBe(false);
    expect('solution' in task).toBe(false);
  });

  it('shares value-free obligations but refuses foreign snapshots and coordinate-only right angles', () => {
    disableWholeAreaProducers();
    const task = prepare('box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'C1']);
    const changed = prepare('box', { a: '3', b: '4', c: '7' }, ['A', 'B', 'C1']);
    if (task.status !== 'ready' || changed.status !== 'ready') throw Error('Expected admitted boxes');
    const plan = task.plans[0],
      graph = plan.goalGraph!;
    expect(new Set(graph.nodes.map((node) => node.id)).size).toBe(graph.nodes.length);
    expect(graph.nodes.every(({ goal }) => !('value' in goal))).toBe(true);
    expect(graph.nodes.some((node) => graph.alternatives.filter((alternative) => alternative.premises.includes(node.id)).length > 1)).toBe(
      true,
    );
    expect(measureAuxiliaries(plan)).toEqual({});
    expect(graph.namespace).not.toBe(changed.plans[0].goalGraph!.namespace);
    expect(() => createMeasureCompetitionRequest({ ...task, plans: [{ ...plan, snapshot: changed.plans[0].snapshot }] })).toThrow(
      'another snapshot',
    );
    const result = solvePreparedMeasure(task);
    if (result.status !== 'proved') throw Error(result.status);
    expect(
      replay(changed.plans[0].snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
      }).ok,
    ).toBe(false);
    // Realization still sees all the true right angles, but none becomes a school premise without a producer.
    const unsupported = solvePreparedMeasure(task, {
      rules: MEASURE_RULES.map((rule) => ({
        ...rule,
        check(snapshot, binding, premises) {
          const checked = rule.check(snapshot, binding, premises);
          return checked?.outputs.some((claim) => claim.kind === 'orthogonal-directions') ? null : checked;
        },
      })),
    });
    expect(unsupported.status).toBe('not-found');
    expect('solution' in unsupported).toBe(false);
  });

  it.each([
    ['box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'C1'], '34'],
    ['box', { a: '3', b: '4', c: '7' }, ['D', 'C', 'B1'], '585/4'],
    ['cube', { a: '4' }, ['A', 'C', 'B1'], '192'],
    ['box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' }, ['A', 'B', 'C1'], '360'],
  ] as [string, Record<string, string>, string[], string][])(
    'publishes and independently replays %s %j %j without an area recipe',
    (id, params, triangle, squared) => {
      disableWholeAreaProducers();
      const task = prepare(id, params, triangle);
      expect(task.status).toBe('ready');
      if (task.status !== 'ready') throw Error(task.reason);
      expect(task.plans).toHaveLength(1);
      const graph = task.plans[0].goalGraph!;
      expect(graph.roots).toHaveLength(1);
      expect(graph.nodes.find((node) => node.id === graph.roots[0])?.goal).toEqual({ kind: 'triangle-area-sq', triangle });
      expect(graph.alternatives.some((alternative) => alternative.binding.kind === 'area.heron')).toBe(true);
      expect(graph.alternatives.some((alternative) => alternative.binding.kind === 'metric.pythagoras')).toBe(true);
      const outcome = solvePreparedMeasure(task);
      expect(outcome.status, 'error' in outcome ? outcome.error : JSON.stringify('stats' in outcome ? outcome.stats : outcome.status)).toBe(
        'proved',
      );
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.value.squared).toEqual(parseExact(squared));
      expect(outcome.solution.answerTex.length).toBeGreaterThan(0);
      expect(outcome.proof.applications.some((app) => ['metric.pythagoras', 'metric.pythagoras-leg'].includes(app.rule))).toBe(true);
      expect(
        replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: measureGoalPolicy(outcome.snapshot, task.question),
        }).ok,
      ).toBe(true);
    },
  );

  it('retains formula rivals and never turns missing prerequisites or exhausted search into a proof', () => {
    disableWholeAreaProducers();
    const task = prepare('box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'C1']);
    if (task.status !== 'ready') throw Error(task.reason);
    const plan = task.plans[0],
      graph = plan.goalGraph!;
    const roots = graph.alternatives.filter((alternative) => alternative.target === graph.roots[0]);
    expect(new Set(roots.map((alternative) => alternative.binding.kind))).toEqual(
      new Set(['area.right-triangle', 'area.base-altitude', 'area.equilateral', 'area.heron']),
    );
    // Each formula can finish through the same ordinary replay/publication path; neither wins by being emitted first.
    for (const formula of ['area.right-triangle', 'area.base-altitude', 'area.heron']) {
      const rival = solvePreparedMeasure(task, {
        rules: MEASURE_RULES.map((rule) => (rule.id.startsWith('area.') && rule.id !== formula ? { ...rule, check: () => null } : rule)),
      });
      expect(rival.status).toBe('proved');
      if (rival.status !== 'proved') throw Error(rival.status);
      expect(rival.value.squared).toEqual(parseExact('34'));
      expect(rival.proof.applications.find((app) => app.id === rival.proof.root.app)?.rule).toBe(formula);
    }
    const missingLeg = solvePreparedMeasure(task, {
      rules: MEASURE_RULES.map((rule) =>
        rule.id === 'metric.pythagoras'
          ? {
              ...rule,
              check(snapshot, binding, premises) {
                if (binding.kind === 'metric.pythagoras' && [binding.a, binding.b].sort().join(',') === 'B,C1') return null;
                return rule.check(snapshot, binding, premises);
              },
            }
          : rule,
      ),
    });
    expect(missingLeg.status).toBe('proved');
    if (missingLeg.status !== 'proved') throw Error(missingLeg.status);
    expect(missingLeg.proof.applications.some((app) => app.rule === 'metric.pythagoras-leg')).toBe(true);
    expect(missingLeg.value.squared).toEqual(parseExact('34'));
    const withoutSources = solvePreparedMeasure(task, {
      rules: MEASURE_RULES.map((rule) => (rule.id === 'source.admit' ? { ...rule, check: () => null } : rule)),
    });
    expect(withoutSources.status).toBe('not-found');
    const capped = compileTriangleAreaGoalGraph(plan.snapshot, task.context, ['A', 'B', 'C1'], MEASURE_RULES, [], { work: 0 });
    expect(capped.graph.enumeration).toBe('bounded');
    expect(capped.graph.roots).toEqual([]);
    const exhausted = solvePreparedMeasure(task, { limits: { proposals: 0 } });
    expect(exhausted.status).toBe('not-found');
    expect('solution' in exhausted).toBe(false);
    expect(solvePreparedMeasure({ ...task, context: { ...task.context, method: 'volume' } }).status).toBe('outside-framework');
    const restricted = withTechniques([], () =>
      prepareMeasure('triangle-area', {
        ...assembleSolveInput({
          scene: templateScene('box', { a: '2', b: '3', c: '5' }),
          taskKind: 'triangle-area',
          slots: { tri: ['A', 'B', 'C1'] },
        }),
        curriculum: { provenance: 'explicit', chapters: ['foundations'] },
      }),
    );
    expect(restricted).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    const restrictedGraph = compileTriangleAreaGoalGraph(
      plan.snapshot,
      { ...task.context, curriculum: { provenance: 'explicit', chapters: ['foundations'] } },
      ['A', 'B', 'C1'],
      MEASURE_RULES,
    ).graph;
    expect(restrictedGraph.domain.ruleIds).not.toContain('area.heron');
    expect(restrictedGraph.alternatives).toEqual([]);
    expect(restrictedGraph.enumeration).toBe('complete');
    expect('plans' in restricted).toBe(false);
    expect('solution' in restricted).toBe(false);
  });
});
