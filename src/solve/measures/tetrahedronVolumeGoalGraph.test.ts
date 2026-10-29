import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { Scene } from '../../model/types';
import { replay } from '../claim/replay';
import type { ApplicationStore, EvidenceRef, RuleRegistry } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withTechniques } from '../planning/techniques/registry';
import * as wholeArea from '../planning/techniques/imperativeTriangleArea';
import * as strategies from './strategies';
import * as fallbacks from './goalConstructions';
import { prepareMeasure } from './prepare';
import { createMeasureCompetitionRequest, measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import { solve } from '../solvers';
import { compileTetrahedronVolumeGoalGraph } from '../planning/tetrahedronVolumeGoalGraph';
import * as volumeCompiler from '../planning/tetrahedronVolumeGoalGraph';
import { MetricSpine } from '../planning/metricDemands';

afterEach(() => vi.restoreAllMocks());
function disableWholeMeasureProducers() {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
  vi.spyOn(wholeArea, 'appendTriangleArea').mockImplementation(() => {
    throw Error('Whole-area builder called');
  });
}
function prepareResult(scene: Scene, tetra: string[]) {
  return withTechniques([], () =>
    prepareMeasure(
      'tetrahedron-volume',
      assembleSolveInput({
        scene,
        taskKind: 'tetrahedron-volume',
        slots: { tetra },
      }),
    ),
  );
}
function prepare(scene: Scene, tetra: string[]) {
  const task = prepareResult(scene, tetra);
  if (task.status !== 'ready') throw Error(task.reason);
  return task;
}
function ancestry(store: ApplicationStore, ref: EvidenceRef): string[] {
  const app = store[ref.app];
  return [app.rule, ...app.premises.flatMap((premise) => ancestry(store, premise))];
}

describe('ordinary composed tetrahedron volume', () => {
  it.each([
    ['box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'C', 'C1'], '25'],
    ['box', { a: '3', b: '4', c: '7' }, ['D', 'C', 'B', 'B1'], '196'],
    ['prism', { n: '3', a: '4', h: '6' }, ['A', 'B', 'C', 'A1'], '192'],
  ] as [string, Record<string, string>, string[], string][])(
    'publishes %s %j %j through open area and checked height subgoals',
    (id, params, tetra, squared) => {
      disableWholeMeasureProducers();
      const task = prepare(templateScene(id, params), tetra);
      expect(task.plans).toHaveLength(1);
      const outcome = solvePreparedMeasure(task);
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.value.squared).toEqual(parseExact(squared));
      expect(outcome.solution.answerTex.length).toBeGreaterThan(0);
      const root = outcome.store[outcome.candidate.root.app];
      expect(root.rule).toBe('volume.base-height');
      expect(root.premises.map((ref) => outcome.store[ref.app].outputs[ref.output].kind)).toEqual([
        'triangle-area-sq',
        'in-plane',
        'in-plane',
        'in-plane',
        'in-plane',
        'line-perp-plane',
        'length-sq',
      ]);
      expect(ancestry(outcome.store, root.premises[0]).some((rule) => rule.startsWith('area.'))).toBe(true);
      expect(
        replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: measureGoalPolicy(outcome.snapshot, task.question),
        }).ok,
      ).toBe(true);
    },
  );
});

describe('composed alternatives and boundary evidence', () => {
  it('preserves renamed source roles and restores cubic scales through the ordinary public boundary', () => {
    disableWholeMeasureProducers();
    for (const scale of [
      { kind: 'symbol', symbol: 'a' },
      { kind: 'unit', unit: 'cm' },
    ] as const) {
      const scene = templateScene('box', { a: '2', b: '3', c: '5' });
      const ids = new Map(scene.points.map((point, index) => [point.id, `corner-${7 - index}`]));
      scene.points.forEach((point, index) => {
        point.id = ids.get(point.id)!;
        point.name = `Teacher${index}`;
      });
      scene.points.reverse();
      const result = withTechniques([], () =>
        solve('tetrahedron-volume', {
          ...assembleSolveInput({
            scene,
            taskKind: 'tetrahedron-volume',
            slots: { tetra: ['A', 'B', 'C', 'C1'].map((id) => ids.get(id)!) },
            scale,
          }),
          method: 'synthetic',
          scale,
        }),
      );
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) throw Error(result.error);
      expect(result.solution.answerTex.replace(/\s/g, '')).toContain('=5');
      expect(result.solution.answerTex).toContain('^{3}');
      expect(result.solution.answerTex).toContain(scale.kind === 'symbol' ? 'a^{3}' : '^{3}');
    }
  });

  it('reports an unsupported admitted-foot domain without claiming a mathematical impossibility', () => {
    disableWholeMeasureProducers();
    const task = prepareResult(templateScene('cube', { a: '4' }), ['A', 'C', 'B1', 'D1']);
    if (task.status !== 'outside-framework') throw Error(task.status);
    expect(task.generation).toContainEqual(expect.objectContaining({ id: 'tetra-volume-roles', generated: 0, capHit: false }));
    expect(task).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    expect('plans' in task).toBe(false);
    expect('solution' in task).toBe(false);
  });

  it('retains bases and area formulas until complete volume proofs consume their exact producers', () => {
    disableWholeMeasureProducers();
    const task = prepare(templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B', 'C', 'C1']);
    const graph = task.plans[0].goalGraph!;
    const roles = graph.alternatives.filter((row) => row.target === graph.roots[0]);
    const apexes = [...new Set(roles.flatMap((row) => (row.binding.kind === 'volume.base-height' ? [row.binding.apex] : [])))];
    expect(apexes.length).toBeGreaterThan(1);
    for (const role of roles) {
      const area = graph.nodes.find((node) => node.id === role.premises[0])!;
      expect(area.goal.kind).toBe('triangle-area-sq');
      expect(graph.alternatives.filter((row) => row.target === area.id).some((row) => row.binding.kind === 'area.heron')).toBe(true);
      // A base vertex serving as the foot retains both membership roles in the ordered conjunction.
      expect(role.premises).toHaveLength(7);
      if (role.binding.kind === 'volume.base-height' && role.binding.base.includes(role.binding.foot))
        expect(role.premises.slice(1, 4)).toContain(role.premises[4]);
    }
    for (const apex of apexes)
      for (const formula of ['area.right-triangle', 'area.heron']) {
        const rules: RuleRegistry = MEASURE_RULES.map((rule) => ({
          ...rule,
          check(snapshot, binding, premises) {
            if (binding.kind === 'volume.base-height' && binding.apex !== apex) return null;
            if (rule.id.startsWith('area.') && rule.id !== formula) return null;
            return rule.check(snapshot, binding, premises);
          },
        }));
        const result = solvePreparedMeasure(task, { rules });
        expect(
          result.status,
          JSON.stringify({ apex, formula, result: result.status, stats: 'stats' in result ? result.stats : undefined }),
        ).toBe('proved');
        if (result.status !== 'proved') throw Error(result.status);
        expect(result.value.squared).toEqual(parseExact('25'));
        const root = result.store[result.candidate.root.app];
        expect(root.binding.kind === 'volume.base-height' && root.binding.apex).toBe(apex);
        const areaRef = root.premises[0];
        expect(result.store[areaRef.app].rule).toBe(formula);
        if (formula === 'area.heron') expect(ancestry(result.store, areaRef).some((rule) => rule === 'metric.pythagoras')).toBe(true);
        expect(
          replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
            context: task.context,
            goalPolicy: measureGoalPolicy(result.snapshot, task.question),
          }).ok,
        ).toBe(true);
        const missingArea = { ...result.store };
        delete missingArea[areaRef.app];
        expect(
          replay(result.snapshot, result.candidate, missingArea, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
        ).toBe(false);
      }
  });

  it('keeps exact realization separate from missing normal or metric evidence and rejects stale sources', () => {
    disableWholeMeasureProducers();
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    const task = prepare(scene, ['A', 'B', 'C', 'C1']);
    for (const missing of ['line-perp-plane', 'length-sq']) {
      const result = solvePreparedMeasure(task, {
        rules: MEASURE_RULES.map((rule) => ({
          ...rule,
          check(snapshot, binding, premises) {
            const checked = rule.check(snapshot, binding, premises);
            return checked?.outputs.some((claim) => claim.kind === missing) ? null : checked;
          },
        })),
      });
      expect(result.status).toBe('not-found');
      expect('solution' in result).toBe(false);
    }
    const changed = prepare(templateScene('box', { a: '3', b: '4', c: '7' }), ['A', 'B', 'C', 'C1']);
    expect(() => createMeasureCompetitionRequest({ ...task, plans: [{ ...task.plans[0], snapshot: changed.plans[0].snapshot }] })).toThrow(
      'another snapshot',
    );
    const result = solvePreparedMeasure(task);
    if (result.status !== 'proved') throw Error(result.status);
    expect(
      replay(changed.plans[0].snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
      }).ok,
    ).toBe(false);
    const restricted = solvePreparedMeasure({
      ...task,
      context: { ...task.context, curriculum: { provenance: 'explicit', chapters: ['foundations'] } },
    });
    expect(restricted.status).toBe('not-found');
    const exhausted = solvePreparedMeasure(task, { limits: { proposals: 0 } });
    expect(exhausted.status).toBe('not-found');
    expect('solution' in exhausted).toBe(false);
  });

  it('compiles the final volume world once without imperative prerequisite builders', () => {
    disableWholeMeasureProducers();
    const calls = vi.spyOn(volumeCompiler, 'compileTetrahedronVolumeGoalGraph');
    for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership'] as const)
      vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
        throw Error('Imperative metric request');
      });
    const task = prepare(templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B', 'C', 'C1']);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(task.plans[0].goalGraph!.seeds).toEqual([]);
    expect(solvePreparedMeasure(task).status).toBe('proved');
  });

  it('retains role and graph caps separately in the single compilation', () => {
    disableWholeMeasureProducers();
    const sourceTask = prepare(templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B', 'C', 'C1']);
    const compile = volumeCompiler.compileTetrahedronVolumeGoalGraph;
    const calls = vi
      .spyOn(volumeCompiler, 'compileTetrahedronVolumeGoalGraph')
      .mockImplementationOnce((snapshot, context, tetra, registry, seeds) =>
        compile(snapshot, context, tetra, registry, seeds, {}, { work: 0 }),
      );
    const task = prepareResult(templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B', 'C', 'C1']);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(task).toMatchObject({ status: 'outside-framework', reason: 'generation-budget' });
    if (task.status !== 'outside-framework') throw Error(task.status);
    expect(task.generation).toContainEqual(expect.objectContaining({ id: 'tetra-volume-roles', generated: 0, capHit: true }));
    expect(task.generation).toContainEqual(expect.objectContaining({ id: 'tetra-volume-goal-graph', generated: 0, capHit: false }));
    expect(calls.mock.results[0].value.graph.enumeration).toBe('complete');
    expect('plans' in task).toBe(false);
    const plan = sourceTask.plans[0];
    const boundedRoles = compileTetrahedronVolumeGoalGraph(
      plan.snapshot,
      sourceTask.context,
      ['A', 'B', 'C', 'C1'],
      MEASURE_RULES,
      [],
      {},
      { roles: 0 },
    );
    expect(boundedRoles.roleGeneration.capHit).toBe(true);
    expect(boundedRoles.graph.alternatives.filter((row) => row.target === boundedRoles.graph.roots[0])).toEqual([]);
    const boundedGraph = compileTetrahedronVolumeGoalGraph(plan.snapshot, sourceTask.context, ['A', 'B', 'C', 'C1'], MEASURE_RULES, [], {
      work: 0,
    });
    expect(boundedGraph.graph.enumeration).toBe('bounded');
    expect(boundedGraph.roleGeneration.capHit).toBe(false);
    vi.mocked(volumeCompiler.compileTetrahedronVolumeGoalGraph).mockImplementationOnce((snapshot, context, tetra, registry, seeds) =>
      compile(snapshot, context, tetra, registry, seeds, { work: 0 }),
    );
    const interrupted = prepareResult(templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B', 'C', 'C1']);
    if (interrupted.status !== 'outside-framework') throw Error(interrupted.status);
    expect(interrupted.generation).toContainEqual(expect.objectContaining({ id: 'tetra-volume-goal-graph', capHit: true }));
    expect(interrupted).toMatchObject({ status: 'outside-framework', reason: 'generation-budget' });
    expect(calls.mock.results.at(-1)!.value.graph.enumeration).toBe('bounded');
    expect('plans' in interrupted).toBe(false);
  });
});
