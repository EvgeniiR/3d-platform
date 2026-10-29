import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { Scene } from '../../model/types';
import { replay } from '../claim/replay';
import { factShape } from '../claim/factShape';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { MetricSpine } from '../planning/metricDemands';
import { withTechniques } from '../planning/techniques/registry';
import * as prerequisites from '../planning/metricPrerequisites';
import * as strategies from './strategies';
import * as fallbacks from './goalConstructions';
import { prepareMeasure as prepareWithConstructionContexts } from './prepare';
import { withMetricGoalConstructions } from '../planning/metricGoalConstructions';
// These contracts isolate the existing fixed-domain producer; auxiliary worlds have their own production contracts.
const prepareMeasure: typeof prepareWithConstructionContexts = (...args) =>
  withMetricGoalConstructions(false, () => prepareWithConstructionContexts(...args));
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import type { MeasureKind } from './types';

afterEach(() => vi.restoreAllMocks());
function disableWholeMeasureProducers() {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
}
function forbidLegacyLeaves() {
  for (const method of ['ensureLength', 'orthogonal', 'normal', 'membership'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error(`Legacy ${method} called`);
    });
}
function prepare(kind: MeasureKind, scene: Scene, points: string[]) {
  const task = withTechniques([], () =>
    prepareMeasure(
      kind,
      assembleSolveInput({
        scene,
        taskKind: kind,
        slots: { [kind === 'triangle-area' ? 'tri' : 'tetra']: points },
      }),
    ),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans).toHaveLength(1);
  return task;
}

describe('native graph prerequisites in ordinary measures', () => {
  it.each([
    ['triangle-area', 'box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'C1'], '34'],
    ['triangle-area', 'box', { a: '3', b: '4', c: '7' }, ['D', 'C', 'B1'], '585/4'],
    ['triangle-area', 'prism', { n: '3', a: '4', h: '6' }, ['A', 'B', 'C1'], '192'],
    ['tetrahedron-volume', 'box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'C', 'C1'], '25'],
    ['tetrahedron-volume', 'prism', { n: '3', a: '4', h: '6' }, ['A', 'B', 'C', 'A1'], '192'],
  ] as [MeasureKind, string, Record<string, string>, string[], string][])(
    'publishes %s over %s %j without any compatibility metric helper',
    (kind, id, params, points, squared) => {
      disableWholeMeasureProducers();
      forbidLegacyLeaves();
      const scene = templateScene(id, params);
      // Vary point identity and presentation independently of the source's mathematical capabilities.
      const names = new Map(scene.points.map((point, index) => [point.id, `native-${scene.points.length - index}`]));
      scene.points.forEach((point, index) => {
        point.id = names.get(point.id)!;
        point.name = `Teacher${index}`;
      });
      scene.points.reverse();
      const task = prepare(
        kind,
        scene,
        points.map((point) => names.get(point)!),
      );
      const graph = task.plans[0].goalGraph!;
      expect(graph.seeds).toEqual([]);
      expect(graph.domain.id).toMatch(/admitted-metric-source-productions-v1/);
      const result = solvePreparedMeasure(task);
      expect(result.status, 'stats' in result ? JSON.stringify(result.stats) : result.status).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.value.squared).toEqual(parseExact(squared));
      expect(result.solution.answerTex.length).toBeGreaterThan(0);
      expect(result.derivation.gaps).toEqual([]);
      expect(
        replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: measureGoalPolicy(result.snapshot, task.question),
        }).ok,
      ).toBe(true);
      if (kind === 'triangle-area') {
        const rules = new Set(result.proof.applications.map((app) => app.rule));
        for (const required of ['incidence.line-in-plane', 'perpendicular.plane-direction', 'metric.pythagoras'] as const)
          expect(rules.has(required)).toBe(true);
        const incidence = result.proof.applications.find((app) => app.rule === 'incidence.line-in-plane')!;
        const missing = { ...result.store };
        delete missing[incidence.id];
        expect(
          replay(result.snapshot, result.candidate, missing, MEASURE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
        ).toBe(false);
      } else {
        const root = result.store[result.candidate.root.app];
        expect(root.rule).toBe('volume.base-height');
        expect(result.store[root.premises[0].app].outputs[root.premises[0].output].kind).toBe('triangle-area-sq');
      }
      const declarations = result.proof.applications.filter((app) => ['definition.box', 'definition.prism'].includes(app.rule));
      expect(declarations).toHaveLength(1);
      expect(declarations[0].outputs.length).toBeGreaterThan(1);
    },
  );

  it('keeps original measures as leaves and discovers a missing leg through alternative non-source lengths', () => {
    disableWholeMeasureProducers();
    forbidLegacyLeaves();
    const task = prepare('triangle-area', templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B', 'C1']);
    const graph = task.plans[0].goalGraph!;
    const measured = new Set(
      Object.values(task.plans[0].snapshot.sources)
        .filter(({ claim }) => claim.kind === 'length-sq')
        .map(({ claim }) => factShape(claim)),
    );
    for (const node of graph.nodes.filter(({ goal }) => measured.has(factShape(goal)))) {
      const producers = graph.alternatives.filter(({ target }) => target === node.id);
      expect(producers.length).toBeGreaterThan(0);
      expect(producers.every(({ binding }) => binding.kind === 'source.admit')).toBe(true);
    }
    const length = graph.nodes.find(({ goal }) => goal.kind === 'length-sq' && [...goal.segment].sort().join(',') === 'B,C1')!;
    const alternatives = graph.alternatives.filter((row) => row.target === length.id);
    expect(new Set(alternatives.map((row) => row.binding.kind))).toContain('metric.pythagoras');
    expect(new Set(alternatives.map((row) => row.binding.kind))).toContain('metric.pythagoras-leg');
    const rules = MEASURE_RULES.map((rule) =>
      rule.id === 'metric.pythagoras'
        ? {
            ...rule,
            check(
              snapshot: Parameters<typeof rule.check>[0],
              binding: Parameters<typeof rule.check>[1],
              premises: Parameters<typeof rule.check>[2],
            ) {
              if (binding.kind === 'metric.pythagoras' && [binding.a, binding.b].sort().join(',') === 'B,C1') return null;
              return rule.check(snapshot, binding, premises);
            },
          }
        : rule,
    );
    const result = solvePreparedMeasure(task, { rules });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.squared).toEqual(parseExact('34'));
    expect(result.proof.applications.some((app) => app.rule === 'metric.pythagoras-leg')).toBe(true);
    expect(replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok).toBe(
      true,
    );
  });

  it('does not turn coordinate truth into source evidence and preserves independent catalogue truncation', () => {
    disableWholeMeasureProducers();
    forbidLegacyLeaves();
    const original = prerequisites.nativeMetricPrerequisites;
    vi.spyOn(prerequisites, 'nativeMetricPrerequisites').mockImplementationOnce((snapshot, context, registry) =>
      original(snapshot, context, registry, { work: 0, outputs: 0 }),
    );
    const task = prepare('triangle-area', templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B', 'C1']);
    expect(task.generation).toContainEqual(expect.objectContaining({ id: 'triangle-area-prerequisites', capHit: true }));
    expect(task.generation).toContainEqual(expect.objectContaining({ id: 'triangle-area-goal-graph', capHit: false }));
    const unsupported = solvePreparedMeasure(task, {
      rules: MEASURE_RULES.map((rule) => ({
        ...rule,
        check(snapshot, binding, premises) {
          const checked = rule.check(snapshot, binding, premises);
          return checked?.outputs.some((claim) => claim.kind === 'orthogonal-directions' || claim.kind === 'line-perp-plane')
            ? null
            : checked;
        },
      })),
    });
    expect(unsupported.status).toBe('not-found');
    expect('solution' in unsupported).toBe(false);
  });

  it('derives inverse dimensions through open source productions without compatibility leaves', () => {
    disableWholeMeasureProducers();
    const ensure = vi.spyOn(MetricSpine.prototype, 'ensureLength');
    const scene = templateScene('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' });
    const task = prepare('triangle-area', scene, ['A', 'B', 'C1']);
    expect(ensure).not.toHaveBeenCalled();
    expect(task.plans[0].goalGraph!.seeds).toEqual([]);
    const result = solvePreparedMeasure(task);
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.squared).toEqual(parseExact('360'));
    expect(
      replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
    ).toBe(true);
  });
});
