import { tetrahedronBasePlanes } from '../planning/tetrahedronVolumeGoalGraph';
import { measureAuxiliaries, measureRuleDemands } from './ruleDemands';
import { stableKey } from '../claim/identity';
import { structuralIndex } from '../planning/structure';
import { createFigureSnapshot } from '../rules/figureSources';
import { tetrahedronVolumeBaseHeight } from '../planning/techniques/tetrahedronVolume';
import { radEq, radMul, radMulRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vLenSq, vSub, vTriple } from '../../math/vec3';
import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withTechniques, TECHNIQUES } from '../planning/techniques/registry';
import { withDisabledRecipes } from '../planning/techniques/legacy';
import { withMetricGoalConstructions } from '../planning/metricGoalConstructions';
import { MetricSpine } from '../planning/metricDemands';
import { prepareMeasure } from './prepare';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { MEASURE_RULES } from './registry';
import * as strategies from './strategies';
import * as fallbacks from './goalConstructions';
import type { MeasureKind } from './types';

afterEach(() => vi.restoreAllMocks());
it.each([
  ['area.triangle.right-legs', 'box', { a: '3', b: '4', c: '7' }, ['A', 'B', 'C1']],
  ['area.triangle.right-legs', 'box', { a: '2', b: '5', c: '3' }, ['D', 'C', 'B1']],
  ['area.triangle.equilateral', 'cube', { a: '3' }, ['A', 'C', 'B1']],
  ['area.triangle.isosceles-median', 'cube', { a: '6' }, ['B', 'D', 'K']],
  ['area.triangle.three-perpendiculars', 'box', { a: '4', b: '3', c: '12' }, ['B', 'D', 'C1']],
  ['area.triangle.altitude', 'pyramid', { n: '4', a: '4', h: '3', origin: 'center' }, ['A', 'C', 'M']],
  ['area.triangle.plane-altitude', 'pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, ['A', 'C', 'M']],
  ['volume.tetra.base-height', 'pyramid', { n: '6', a: '2', h: '3', origin: 'center' }, ['S', 'A', 'C', 'E']],
] as [string, string, Record<string, string>, string[]][])('%s remains an ordinary open proof', (id, template, params, points) => {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
  for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership', 'probe'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error('Closed metric builder called');
    });
  const scene = templateScene(template, params);
  if (points.includes('K')) scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } });
  if (points.includes('M')) scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'B' } });
  const kind: MeasureKind = points.length === 4 ? 'tetrahedron-volume' : 'triangle-area';
  const input = assembleSolveInput({ scene, taskKind: kind, slots: { [points.length === 4 ? 'tetra' : 'tri']: points } });
  const prepared = withMetricGoalConstructions(false, () =>
    withTechniques(
      TECHNIQUES.filter((t) => t.id === id),
      () => withDisabledRecipes(['graph.*'], () => prepareMeasure(kind, input)),
    ),
  );
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  expect(prepared.plans.every((p) => !!p.plan && !p.recipe && p.goalGraph.seeds.length === 0)).toBe(true);
  const outcome = solvePreparedMeasure(prepared);
  expect(outcome.status).toBe('proved');
  if (outcome.status !== 'proved') return;
  const positions = input.slots[points.length === 4 ? 'tetra' : 'tri'].map((point) => point.position);
  const [a, b, c, d] = positions;
  const triple = d ? vTriple(vSub(b, a), vSub(c, a), vSub(d, a)) : null;
  const oracle = triple ? radMulRat(radMul(triple, triple), rat(1, 36)) : radMulRat(vLenSq(vCross(vSub(b, a), vSub(c, a))), rat(1, 4));
  expect(radEq(outcome.value.squared, oracle)).toBe(true);
  expect(outcome.solution.steps.length).toBeGreaterThan(0);
  if (id.includes('median')) {
    expect(
      prepared.plans.some((plan) => plan.goalGraph!.alternatives.some((alt) => alt.binding.kind === 'metric.isosceles-altitude')),
    ).toBe(true);
    const root = outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)!;
    if (root.binding.kind !== 'area.base-altitude') {
      expect(root.binding.kind).toBe('area.heron');
    } else {
      const { vertex, foot } = root.binding;
      expect(
        outcome.proof.applications.some((app) =>
          app.outputs.some((claim) => claim.kind === 'length-sq' && claim.segment.includes(vertex) && claim.segment.includes(foot)),
        ),
      ).toBe(true);
    }
    expect(outcome.proof.applications.some((app) => app.rule.startsWith('metric.'))).toBe(true);
  }
  if (id.includes('three-perpendiculars') || id.includes('plane-altitude'))
    expect(outcome.proof.applications.some((app) => app.rule === 'area.heron')).toBe(false);
  if (kind === 'tetrahedron-volume') {
    const app = outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)!;
    expect(app.rule).toBe('volume.base-height');
    expect(outcome.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'triangle-area-sq'))).toBe(true);
  }
  expect(
    replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: prepared.context,
      goalPolicy: measureGoalPolicy(outcome.snapshot, prepared.question),
    }).ok,
  ).toBe(true);
});

it('requires the original metric evidence, curriculum, and search resources', () => {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '7' }),
    taskKind: 'triangle-area',
    slots: { tri: ['A', 'B', 'C1'] },
  });
  const prepare = (restricted = false) =>
    withMetricGoalConstructions(false, () =>
      withTechniques(
        TECHNIQUES.filter((t) => t.id === 'area.triangle.right-legs'),
        () =>
          withDisabledRecipes(['graph.*'], () =>
            prepareMeasure(
              'triangle-area',
              restricted ? { ...input, curriculum: { provenance: 'explicit', chapters: ['foundations'] } } : input,
            ),
          ),
      ),
    );
  const task = prepare();
  if (task.status !== 'ready') throw Error(task.reason);
  expect(solvePreparedMeasure(task, { limits: { proposals: 0 } }).status).not.toBe('proved');
  expect(
    solvePreparedMeasure(task, {
      rules: MEASURE_RULES.map((rule) =>
        ['metric.pythagoras', 'metric.pythagoras-leg'].includes(rule.id) ? { ...rule, check: () => null } : rule,
      ),
    }).status,
  ).not.toBe('proved');
  const restricted = prepare(true);
  expect(restricted.status === 'ready' ? solvePreparedMeasure(restricted).status : restricted.status).not.toBe('proved');
});

it('keeps alternative base-area construction worlds independent of proposal order', () => {
  const scene = templateScene('pyramid', { n: '6', a: '2', h: '3', origin: 'center' });
  const snapshot = createFigureSnapshot(scene, ['S', 'A', 'B', 'C'], {}, {})!;
  const index = structuralIndex(snapshot);
  const goal = { kind: 'tetra-volume' as const, tetra: ['S', 'A', 'B', 'C'] as const };
  const roles = [...tetrahedronVolumeBaseHeight.roles(goal, index)];
  const declare = (role: (typeof roles)[number]) => tetrahedronVolumeBaseHeight.propose(goal, role, index, { spend: () => true });
  const forward = roles.map((role) => stableKey(declare(role)));
  const reverse = [...roles]
    .reverse()
    .map((role) => stableKey(declare(role)))
    .reverse();
  expect(reverse).toEqual(forward);
  const worlds = roles.map(declare).filter((proposal) => proposal !== null);
  expect(new Set(worlds.map((proposal) => stableKey(proposal.auxiliaries))).size).toBeGreaterThan(1);
  expect(worlds.every((proposal) => Object.keys(proposal.auxiliaries).length <= 2)).toBe(true);
});

it('retains constructed base-area worlds and compatible bare heights within ordinary role and world limits', () => {
  vi.spyOn(strategies, 'planMeasure').mockReturnValue([]);
  vi.spyOn(fallbacks, 'constructMeasureGoals').mockReturnValue([]);
  const prepare = (template: string, params: Record<string, string>, tetra: string[]) => {
    const input = assembleSolveInput({ scene: templateScene(template, params), taskKind: 'tetrahedron-volume', slots: { tetra } });
    return withMetricGoalConstructions(false, () =>
      withTechniques([tetrahedronVolumeBaseHeight], () =>
        withDisabledRecipes(['graph.*'], () => prepareMeasure('tetrahedron-volume', input)),
      ),
    );
  };
  const pyramid = prepare('pyramid', { n: '6', a: '2', h: '3', origin: 'center' }, ['S', 'A', 'B', 'C']);
  if (pyramid.status !== 'ready') throw Error(pyramid.status);
  expect(pyramid.plans.length).toBeLessThanOrEqual(2);
  const construction = pyramid.plans.find((plan) => Object.keys(measureAuxiliaries(plan)).length === 2);
  expect(construction).toBeDefined();
  expect(construction!.goalGraph!.alternatives.some((alt) => alt.binding.kind === 'metric.isosceles-altitude')).toBe(true);
  expect(solvePreparedMeasure(pyramid).status).toBe('proved');
  const box = prepare('box', { a: '2', b: '3', c: '5' }, ['A', 'B', 'D', 'A1']);
  if (box.status !== 'ready') throw Error(box.status);
  const bare = box.plans.find((plan) => Object.keys(measureAuxiliaries(plan)).length === 0)!;
  const apices = new Set(
    measureRuleDemands(bare).flatMap((demand) => (demand.binding.kind === 'volume.base-height' ? [demand.binding.apex] : [])),
  );
  expect(apices).toEqual(new Set(['B', 'D', 'A1']));
  for (const plane of Object.keys(tetrahedronBasePlanes(['A', 'B', 'D', 'A1']))) expect(bare.snapshot.planes).toHaveProperty(plane);
  expect(solvePreparedMeasure(box).status).toBe('proved');
});
