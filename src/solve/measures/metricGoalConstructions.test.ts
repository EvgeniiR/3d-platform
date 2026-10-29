import { measureAuxiliaries } from './ruleDemands';
import { setAppLocale } from '../../i18n/locale';
import { inspectMetricGoalCapability } from '../planning/structure/metricGoalCapabilities';
import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY, createFigureSnapshot } from '../rules/figureSources';
import { withTechniques } from '../planning/techniques/registry';
import { MetricSpine } from '../planning/metricDemands';
import * as strategies from './strategies';
import * as fallback from './goalConstructions';
import { prepareMeasure } from './prepare';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import { metricGoalConstructionContexts } from '../planning/metricGoalConstructions';
import type { Scene } from '../../model/types';
import type { MeasureKind, PreparedMeasureTask } from './types';
import type { RuleRegistry } from '../claim/types';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});
function prepare(scene: Scene, kind: MeasureKind, points: string[]) {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallback, 'constructMeasureGoals').mockReturnValue([]);
  for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error('Legacy metric helper');
    });
  const task = withTechniques([], () =>
    prepareMeasure(kind, assembleSolveInput({ scene, taskKind: kind, slots: { [kind === 'triangle-area' ? 'tri' : 'tetra']: points } })),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans.every((plan) => plan.goalGraph?.seeds.length === 0)).toBe(true);
  return task;
}
function proof(task: PreparedMeasureTask, squared: string, rules: RuleRegistry = MEASURE_RULES) {
  const result = solvePreparedMeasure(task, { rules });
  expect(
    result.status,
    JSON.stringify({
      status: result.status,
      reason: 'reason' in result ? result.reason : null,
      rejected: 'finalizationRejected' in result ? result.finalizationRejected : null,
    }),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact(squared));
  expect(result.derivation.gaps).toEqual([]);
  expect(
    replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
  expect(result.proof.applications.some((app) => app.introduces.length > 0)).toBe(true);
  return result;
}
it.each([
  ['6', '4', '576'],
  ['4', '3', '64'],
])('constructs a missing square base centre for volume %s/%s', (a, h, squared) => {
  const scene = templateScene('pyramid', { n: '4', a, h });
  const original = structuredClone(scene);
  const task = prepare(scene, 'tetrahedron-volume', ['S', 'A', 'B', 'C']);
  expect(task.plans.filter((plan) => Object.keys(measureAuxiliaries(plan)).length)).toHaveLength(2);
  const result = proof(task, squared);
  expect(result.proof.applications.some(({ rule }) => rule === 'square.centre' || rule === 'regular.centre')).toBe(true);
  for (const rule of ['construction.midpoint', 'pyramid.height-direction', 'pyramid.stated-height'])
    expect(
      result.proof.applications.some((app) => app.rule === rule),
      `${rule}: ${result.proof.applications.map(({ rule }) => rule).join(',')}`,
    ).toBe(true);
  expect(scene).toEqual(original);
  const sibling = task.plans.find((plan) => Object.keys(measureAuxiliaries(plan)).length && plan.snapshot.id !== result.snapshot.id)!;
  expect(
    replay(sibling.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
  ).toBe(false);
  const midpoint = result.proof.applications.find((app) => app.binding.kind === 'construction.midpoint')!;
  if (midpoint.binding.kind !== 'construction.midpoint') throw Error('Missing definition');
  const unavailable = midpoint.binding.point;
  proof(
    task,
    squared,
    MEASURE_RULES.map((rule) => ({
      ...rule,
      check(snapshot, binding, premises) {
        if (binding.kind === 'construction.midpoint' && binding.point === unavailable) return null;
        return rule.check(snapshot, binding, premises);
      },
    })),
  );
});
it.each([
  ['tetrahedron', { a: '4' }, '48'],
  ['prism', { n: '3', a: '6', h: '5' }, '243'],
] as [string, Record<string, string>, string][])('constructs a triangle foot and derives its metric on %s', (id, params, squared) => {
  const scene = templateScene(id, params);
  if (id === 'prism') {
    setAppLocale('en');
    scene.points.forEach((point, index) => {
      point.name = `Teacher${index}`;
    });
  }
  const original = structuredClone(scene);
  const task = prepare(scene, 'triangle-area', ['A', 'B', 'C']);
  const rules = MEASURE_RULES.map((rule) =>
    ['area.heron', 'area.equilateral', 'area.right-triangle'].includes(rule.id) ? { ...rule, check: () => null } : rule,
  );
  const result = proof(task, squared, rules);
  for (const rule of ['construction.foot-line', 'metric.foot-line-lengths', 'area.base-altitude'])
    expect(
      result.proof.applications.some((app) => app.rule === rule),
      `${rule}: ${result.proof.applications.map(({ rule }) => rule).join(',')}`,
    ).toBe(true);
  expect(scene).toEqual(original);
  const absent = solvePreparedMeasure(task, {
    rules: rules.map((rule) => (rule.id === 'metric.foot-line-lengths' ? { ...rule, check: () => null } : rule)),
  });
  expect(absent.status).toBe('not-found');
});
it('bounds the command-wide construction envelope and keeps definition worlds distinct', () => {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
  const base = createFigureSnapshot(scene, ['S', 'A', 'B', 'C'], {}, {})!;
  const question = { kind: 'tetrahedron-volume' as const, tetra: ['S', 'A', 'B', 'C'] as const };
  const both = metricGoalConstructionContexts(base, question);
  expect(both.contexts).toHaveLength(2);
  expect(inspectMetricGoalCapability(both.contexts[0], { depth: 0 }).generation.reasons).toEqual({
    'definition-depth': 1,
  });
  expect(new Set(both.contexts.map((context) => context.id)).size).toBe(2);
  expect(metricGoalConstructionContexts(base, question).contexts.map((context) => context.id)).toEqual(
    both.contexts.map((context) => context.id),
  );
  expect(Object.values(base.points).every((record) => record.origin === 'given')).toBe(true);
  for (const limits of [
    { work: 0, contexts: 8, auxiliaries: 1, depth: 1 },
    { work: 32, contexts: 0, auxiliaries: 1, depth: 1 },
    { work: 32, contexts: 8, auxiliaries: 0, depth: 1 },
    { work: 32, contexts: 8, auxiliaries: 1, depth: 0 },
  ]) {
    const limited = metricGoalConstructionContexts(base, question, limits);
    expect(limited.contexts).toEqual([]);
    expect(limited.generation.capHit).toBe(true);
  }
});
