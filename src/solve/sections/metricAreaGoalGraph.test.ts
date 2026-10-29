import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection } from './prepare';
import { solvePreparedSection } from './solve';
import { SECTION_RULES } from './registry';
import { stableKey } from '../claim/identity';
import { compileMetricSectionAreaGraph, withLegacySectionArea } from './metricAreaGoalGraph';
import { MetricSpine } from '../planning/metricDemands';
afterEach(() => vi.restoreAllMocks());
it('enrolls three independent authored carriers while retaining native section proposals', () => {
  const scene = templateScene('tetrahedron', { a: '6' });
  for (const [id, a, b] of [
    ['M', 'A', 'B'],
    ['N', 'B', 'C'],
    ['K', 'C', 'D'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
  const task = prepareSection(assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }), 'section', []);
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.generation).toContainEqual(
    expect.objectContaining({
      id: 'section-metric-source-domain',
      capHit: false,
      generated: 3,
      reasons: { 'enrolled-definition-closure': 1 },
    }),
  );
  expect(task.plans.length).toBeGreaterThan(0);
  expect(task.plans.every((plan) => !plan.goalGraph)).toBe(true);
});

it.each([
  ['triangle', ['B', 'D', 'A1'], '769/4'],
  ['quadrilateral', ['A', 'C', 'A1'], '625'],
] as [string, string[], string][])('publishes a native %s through boundary and open metric fans', (_kind, plane, squared) => {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' }),
    original = structuredClone(scene);
  vi.spyOn(MetricSpine.prototype, 'ensureLength').mockImplementation(() => {
    throw Error('Legacy metric leaf');
  });
  const task = withLegacySectionArea(false, () =>
    prepareSection(assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane } }), 'section', []),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans.length).toBeGreaterThan(0);
  expect(task.plans.every((plan) => plan.goalGraph)).toBe(true);
  const result = solvePreparedSection(task);
  expect(result.status, JSON.stringify('reason' in result ? result.reason : null)).toBe('proved');
  if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
  expect(result.squaredArea).toEqual(parseExact(squared));
  for (const rule of ['section.boundary', 'section.area-fan', 'section.area-goal'])
    expect(result.proof.applications.some((app) => app.rule === rule)).toBe(true);
  expect(result.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'triangle-area-sq'))).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  expect(
    replay(result.snapshot, result.candidate, result.store, SECTION_RULES, { goalCorners: 0, auxiliaries: 8 }, SECTION_AUTHORITY, {
      context: task.context,
      goalPolicy: sectionGoalPolicy(result.snapshot, task.context),
    }).ok,
  ).toBe(true);
  expect(scene).toEqual(original);
});

it.each([
  ['3', '4', '5', '1', '2', '625', 'H', 'forward'],
  ['2', '3', '4', '3', '1', '208', 'Renamed', 'reverse'],
])('sums unequal positive interior sectors %s/%s/%s', (a, b, c, m, n, squared, point, orientation) => {
  const scene = templateScene('box', { a, b, c });
  scene.points.push({
    id: point,
    name: point,
    role: 'aux',
    def: { kind: 'ratio', a: orientation === 'forward' ? 'A' : 'C1', b: orientation === 'forward' ? 'C1' : 'A', m, n },
  });
  vi.spyOn(MetricSpine.prototype, 'ensureLength').mockImplementation(() => {
    throw Error('Legacy metric leaf');
  });
  const task = withLegacySectionArea(false, () =>
    prepareSection(
      assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', point] } }),
      'section',
      [],
    ),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(
    task.plans.flatMap((plan) =>
      plan.goalGraph!.alternatives.filter((alternative) => alternative.binding.kind === 'section.area-interior-fan'),
    ).length,
  ).toBeGreaterThan(0);
  const rules = SECTION_RULES.map((rule) => (rule.id === 'section.area-fan' ? { ...rule, check: () => null } : rule));
  const result = solvePreparedSection(task, { rules });
  expect(result.status, JSON.stringify('reason' in result ? result.reason : null)).toBe('proved');
  if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
  expect(result.squaredArea).toEqual(parseExact(squared));
  const fan = result.proof.applications.find((app) => app.binding.kind === 'section.area-interior-fan')!;
  expect(fan).toBeDefined();
  expect(fan.premises).toHaveLength(6);
  const sectors = result.proof.applications.flatMap((app) => app.outputs).filter((claim) => claim.kind === 'triangle-area-sq');
  expect(new Set(sectors.map((claim) => stableKey(claim.value))).size).toBeGreaterThan(1);
  expect(result.proof.applications.some((app) => app.rule === 'section.division-solve')).toBe(true);
  expect(result.proof.applications.some((app) => app.rule === 'incidence.affine')).toBe(true);
  expect(
    replay(result.snapshot, result.candidate, result.store, rules, { goalCorners: 0, auxiliaries: 8 }, SECTION_AUTHORITY, {
      context: task.context,
      goalPolicy: sectionGoalPolicy(result.snapshot, task.context),
    }).ok,
  ).toBe(true);
  expect(
    task.plans.flatMap((plan) => plan.goalGraph!.alternatives.filter((alternative) => alternative.binding.kind === 'section.area-fan'))
      .length,
  ).toBeGreaterThan(1);
  expect(result.derivation.gaps).toEqual([]);
});

it('requires checked boundary and triangle evidence and refuses a stale graph context', () => {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  const task = withLegacySectionArea(false, () =>
    prepareSection(
      assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['B', 'D', 'A1'] } }),
      'section',
      [],
    ),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  const withoutBoundary = SECTION_RULES.map((rule) => (rule.id === 'section.boundary' ? { ...rule, check: () => null } : rule));
  expect(solvePreparedSection(task, { rules: withoutBoundary }).status).not.toBe('proved');
  const withoutAreas = SECTION_RULES.map((rule) => (rule.id.startsWith('area.') ? { ...rule, check: () => null } : rule));
  expect(solvePreparedSection(task, { rules: withoutAreas }).status).not.toBe('proved');
  const stale = { ...task, plans: task.plans.map((plan) => ({ ...plan, goalGraph: { ...plan.goalGraph!, snapshot: 'stale' } })) };
  expect(solvePreparedSection(stale)).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
  const incompatible: typeof task = {
    ...task,
    context: { ...task.context, chapter: task.context.chapter === 'planimetry' ? 'perpendicularity' : 'planimetry' },
  };
  expect(solvePreparedSection(incompatible)).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
});

it('reports graph work truncation independently of the admitted boundary', () => {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  const task = withLegacySectionArea(false, () =>
    prepareSection(
      assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
      'section',
      [],
    ),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  const plan = task.plans[0];
  const capped = compileMetricSectionAreaGraph(
    plan.snapshot,
    task.context,
    { ...plan.recipe, demands: plan.goalGraph!.seeds },
    SECTION_RULES,
    { work: 0 },
  );
  expect(capped.goalGraph.enumeration).toBe('bounded');
  expect(capped.generation.find((stage) => stage.id === 'section-metric-graph')?.capHit).toBe(true);
  expect(SECTION_AUTHORITY.validate(plan.snapshot)).toBe(true);
  const interrupted = solvePreparedSection({ ...task, plans: [{ ...plan, goalGraph: capped.goalGraph }], generation: capped.generation });
  expect(interrupted).toMatchObject({ status: 'not-found', reason: 'budget' });
});
