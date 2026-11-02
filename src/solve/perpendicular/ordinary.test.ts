import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { resolveScene } from '../../model/resolveScene';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import type { InferenceSupportRef } from '../claim/inferenceExtraction';
import { liveFixtureSupports } from '../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { stableKey } from '../claim/identity';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { preparePerpendicularSource } from './prepare';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { PERPENDICULAR_RULES } from './registry';
import type { PerpendicularKind } from './types';
import type { Scene } from '../../model/types';

function checked(
  scene: Scene,
  kind: PerpendicularKind,
  slots: Readonly<Record<string, readonly string[]>>,
  rules: typeof PERPENDICULAR_RULES = PERPENDICULAR_RULES,
) {
  const resolved = resolveScene(scene);
  const point = (id: string) => ({
    id,
    name: scene.points.find((point) => point.id === id)!.name,
    position: resolved.byId.get(id)!.position!,
  });
  const task = preparePerpendicularSource(kind, {
    scene,
    slots: Object.fromEntries(Object.entries(slots).map(([field, points]) => [field, points.map(point)])),
    method: 'synthetic',
  });
  expect(task.status).toBe('ready');
  if (task.status !== 'ready') throw Error(task.reason);
  const workspace = createExtensibleInferenceWorkspace(
    task.source,
    task.context,
    rules,
    FIGURE_AUTHORITY,
    undefined,
    rules
      .filter((rule) =>
        [
          'source.admit',
          'definition.box',
          'definition.prism',
          'definition.regular-base',
          'definition.octahedron',
          'pyramid.height-direction',
          'pyramid.stated-height',
        ].includes(rule.id),
      )
      .map((rule) => rule.check),
  );
  const search = createIncrementalSearch({
    workspace,
    roots: [task.goal],
    authority: FIGURE_AUTHORITY,
    registry: rules,
    context: task.context,
    discover: ordinaryDiscovery,
  });
  while (search.diagnostics().state === 'running') search.resume(64);
  expect(search.roots().length, stableKey(search.diagnostics())).toBeGreaterThan(0);
  let support: InferenceSupportRef | undefined;
  for (const candidate of liveFixtureSupports(workspace, search.roots(), {
    depth: 32,
  }))
    if (candidate) {
      support = candidate;
      break;
    }
  expect(support).toBeDefined();
  const concrete = workspace.materialize(support!);
  const original = replay(workspace.snapshot, concrete.candidate, concrete.store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, {
    context: task.context,
  });
  expect(original.ok, !original.ok ? original.error : '').toBe(true);
  if (!original.ok) throw Error(original.error);
  return { task, workspace, search, concrete, proof: original.proof };
}

it.each(['1/3', '2', 'sqrt(2)'])('uses the same open perpendicular criteria at exact cube size %s', (a) => {
  const scene = templateScene('cube', { a });
  for (const [kind, slots] of [
    ['prove-lines-perpendicular', { l1: ['A', 'B'], l2: ['C', 'C1'] }],
    ['prove-line-plane-perpendicular', { line: ['A', 'A1'], plane: ['A', 'B', 'C'] }],
    ['prove-planes-perpendicular', { plane1: ['A', 'B', 'C'], plane2: ['A', 'B', 'B1'] }],
  ] as const)
    checked(scene, kind, slots);
});

it('acquires an independent authored midpoint by need for the tetrahedron opposite-edge criterion', () => {
  const scene = templateScene('tetrahedron', { a: '4' });
  scene.points.push({ id: 'TeacherM', name: 'TeacherM', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  // The altitude of an equilateral face needs no midpoint from the statement; the criterion through the authored one is checked without that rule.
  const rules = PERPENDICULAR_RULES.filter((rule) => rule.id !== 'regular.side-altitude');
  const { workspace, proof, concrete, task } = checked(scene, 'prove-lines-perpendicular', { l1: ['A', 'B'], l2: ['C', 'D'] }, rules);
  expect(task.source.points.TeacherM).toBeUndefined();
  expect(workspace.snapshot.points.TeacherM).toMatchObject({ origin: 'given', name: 'TeacherM' });
  expect(proof.applications.some((app) => app.rule === 'metric.isosceles-altitude')).toBe(true);
  expect(proof.applications.some((app) => app.rule === 'perpendicular.two-directions')).toBe(true);
  const removed = rules.map((rule) => (rule.id === 'metric.isosceles-altitude' ? { ...rule, check: () => null } : rule));
  expect(
    replay(workspace.snapshot, concrete.candidate, concrete.store, removed, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
  ).toBe(false);
});
