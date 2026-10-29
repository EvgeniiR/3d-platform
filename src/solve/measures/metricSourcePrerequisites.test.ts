/** Held-over source modes use open checked prerequisites in the same ordinary measure path. */
import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { MetricSpine } from '../planning/metricDemands';
import { withTechniques } from '../planning/techniques/registry';
import { withMetricGoalConstructions } from '../planning/metricGoalConstructions';
import * as strategies from './strategies';
import * as fallback from './goalConstructions';
import { prepareMeasure } from './prepare';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import type { Scene } from '../../model/types';
import type { MeasureKind } from './types';
import type { RuleRegistry } from '../claim/types';
import * as sourcePrograms from '../planning/metricSourcePrerequisites';
import * as sourceDomains from '../planning/structure/metricSourceCapabilities';
afterEach(() => vi.restoreAllMocks());
function prepare(scene: Scene, kind: MeasureKind, points: string[]) {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallback, 'constructMeasureGoals').mockReturnValue([]);
  for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error('Imperative metric leaf');
    });
  const task = withTechniques([], () =>
    withMetricGoalConstructions(false, () =>
      prepareMeasure(kind, assembleSolveInput({ scene, taskKind: kind, slots: { [kind === 'triangle-area' ? 'tri' : 'tetra']: points } })),
    ),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans).toHaveLength(1);
  expect(task.plans[0].goalGraph!.seeds).toEqual([]);
  expect(task.generation?.some((stage) => stage.id === 'metric-source-domain')).toBe(true);
  return task;
}
it.each([
  ['2', '5', 'triangle-area', ['A', 'B', 'D'], '12'],
  ['3/2', '7', 'triangle-area', ['D', 'B', 'A'], '243/64'],
  ['2', '5', 'tetrahedron-volume', ['A', 'B', 'D', 'A1'], '100/3'],
] as [string, string, MeasureKind, string[], string][])(
  'replays regular-ring altitude ancestry %s/%s %s',
  (a, h, kind, points, squared) => {
    const scene = templateScene('prism', { n: '6', a, h }),
      original = structuredClone(scene);
    const task = prepare(scene, kind, points),
      result = solvePreparedMeasure(task);
    expect(result.status, 'reason' in result ? result.reason : result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.squared).toEqual(parseExact(squared));
    const altitude = result.proof.applications.find((app) => app.rule === 'regular.side-altitude');
    expect(altitude).toBeDefined();
    expect(altitude!.outputs.map((claim) => claim.kind)).toEqual(['orthogonal-directions', 'length-sq']);
    expect(
      replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
        goalPolicy: measureGoalPolicy(result.snapshot, task.question),
      }).ok,
    ).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
    expect(scene).toEqual(original);
  },
);
it.each([['triangle-area', ['A', 'B', 'O'], '3']] as [MeasureKind, string[], string][])(
  'retains an admitted regular centre for %s',
  (kind, points, squared) => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '5' });
    scene.points.push({ id: 'O', name: 'TeacherO', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
    const task = prepare(scene, kind, points),
      result = solvePreparedMeasure(task);
    expect(result.status, 'reason' in result ? result.reason : result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.squared).toEqual(parseExact(squared));
    for (const rule of ['regular.centre', 'regular.radius'])
      expect(task.plans[0].goalGraph!.alternatives.some((row) => row.binding.kind === rule)).toBe(true);
    expect(result.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'division' && claim.point === 'O'))).toBe(
      true,
    );
    expect(result.derivation.gaps).toEqual([]);
  },
);

it.each([
  ['triangle-area', ['A', 'B', 'C'], '27'],
  ['tetrahedron-volume', ['A', 'B', 'C', 'A1'], '75'],
] as [MeasureKind, string[], string][])('retains admitted SAS source and height prerequisites for %s', (kind, points, squared) => {
  const scene = templateScene('general-prism', { a: '3', b: '4', angle: '60', baseMode: 'sas', h: '5', verticalMode: 'height', foot: 'A' });
  const task = prepare(scene, kind, points),
    result = solvePreparedMeasure(task);
  expect(result.status, 'reason' in result ? result.reason : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact(squared));
  expect(result.proof.applications.some((app) => app.rule === 'length.cosine')).toBe(true);
  expect(
    replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
});

it('keeps a checked missing-leg continuation when inverse-dimension producers are unavailable', () => {
  const task = prepare(templateScene('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' }), 'triangle-area', [
    'A',
    'B',
    'C1',
  ]);
  const rules = MEASURE_RULES.map((rule) => (rule.id === 'inverse.box-edge' ? { ...rule, check: () => null } : rule));
  const result = solvePreparedMeasure(task, { rules });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact('360'));
  expect(result.proof.applications.some((app) => app.rule === 'inverse.box-edge')).toBe(false);
  expect(
    replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
});
it.each(['domain', 'catalogue'] as const)('keeps %s interruption separate from final graph enumeration', (phase) => {
  if (phase === 'domain') {
    const original = sourceDomains.metricSourceCapabilities;
    vi.spyOn(sourceDomains, 'metricSourceCapabilities').mockImplementation((snapshot) => original(snapshot, { work: 0 }));
  } else {
    const original = sourcePrograms.metricSourcePrerequisites;
    vi.spyOn(sourcePrograms, 'metricSourcePrerequisites').mockImplementationOnce((snapshot, context, rules, _limits, normals) =>
      original(snapshot, context, rules, { work: 0, outputs: 0 }, normals),
    );
  }
  const task = prepare(templateScene('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' }), 'triangle-area', [
    'A',
    'B',
    'C1',
  ]);
  expect(task.generation).toContainEqual(expect.objectContaining({ id: `metric-source-${phase}`, capHit: true }));
  expect(task.plans[0].goalGraph!.enumeration).toBe('complete');
  const result = solvePreparedMeasure(task);
  expect(result.status).not.toBe('proved');
  expect('solution' in result).toBe(false);
});
it('does not promote coordinate-normal observations when the original perpendicularity checkers refuse', () => {
  const task = prepare(templateScene('prism', { n: '6', a: '2', h: '5' }), 'tetrahedron-volume', ['A', 'B', 'D', 'A1']);
  const rules: RuleRegistry = MEASURE_RULES.map((rule) => ({
    ...rule,
    check(snapshot, binding, premises) {
      const checked = rule.check(snapshot, binding, premises);
      return checked?.outputs.some((claim) => claim.kind === 'orthogonal-directions' || claim.kind === 'line-perp-plane') ? null : checked;
    },
  }));
  expect(solvePreparedMeasure(task, { rules }).status).not.toBe('proved');
});
