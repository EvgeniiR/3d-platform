import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { ordinarySourceChecks } from './ordinarySourceChecks';
import { FIGURE_AUTHORITY } from './figureSources';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { preparePointLine } from '../pointLine/prepare';
import { preparePointPlane } from '../pointPlane/prepare';
import { prepareSkew } from '../skew/prepare';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { POINT_PLANE_RULES } from './pointPlaneRegistry';
import { SKEW_RULES } from '../skew/registry';
import type { OrdinaryFamilyTask } from '../claim/ordinaryFamily';
import type { RuleRegistry } from '../claim/types';

function check(task: OrdinaryFamilyTask, rules: RuleRegistry, value?: string) {
  const workspace = createExtensibleInferenceWorkspace(
    task.source,
    task.context,
    rules,
    FIGURE_AUTHORITY,
    undefined,
    ordinarySourceChecks(rules),
  );
  const search = createIncrementalSearch({
    workspace,
    roots: [task.goal!],
    context: task.context,
    registry: rules,
    authority: FIGURE_AUTHORITY,
    discover: ordinaryDiscovery,
    limits: { work: 12288, depth: 32, auxiliaries: 3 },
  });
  while (search.diagnostics().state === 'running') search.resume(64);
  expect(
    search.roots().length,
    JSON.stringify({
      state: search.diagnostics().state,
      caps: search.diagnostics().caps,
      pending: search
        .diagnostics()
        .unresolved.map((goal) => goal.kind)
        .slice(0, 30),
    }),
  ).toBeGreaterThan(0);
  const root = workspace.facts[search.roots()[0]];
  if (value !== undefined) expect(root).toMatchObject({ value: parseExact(value) });
  return { root, workspace, search };
}
it('derives a tetrahedron point-line distance from declared original inverse theorems', () => {
  const task = preparePointLine({
    ...assembleSolveInput({ scene: templateScene('tetrahedron', { a: '4' }), slots: { point: ['A'], line: ['B', 'C'] } }),
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.status);
  check(task.ordinary, POINT_LINE_RULES, '12');
});
it('derives a normal-section cube distance without a prepared native plan', () => {
  const task = preparePointPlane({
    ...assembleSolveInput({ scene: templateScene('cube', { a: '6' }), slots: { point: ['A'], plane: ['B', 'D', 'C1'] } }),
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.status);
  check(task.ordinary, POINT_PLANE_RULES, '12');
});
it('derives an independent-volume box distance from open area and tetrahedron goals', () => {
  const task = preparePointPlane({
    ...assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '12' }), slots: { point: ['A'], plane: ['B', 'D', 'A1'] } }),
    method: 'volume',
  });
  if (task.status !== 'ready') throw Error(task.status);
  check(task.ordinary, POINT_PLANE_RULES, '72/13');
});
it('derives an opposite-edge tetrahedron distance through the common perpendicular', () => {
  const task = prepareSkew({
    ...assembleSolveInput({ scene: templateScene('tetrahedron', { a: '6' }), slots: { l1: ['A', 'B'], l2: ['C', 'D'] } }),
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.status);
  check(task.ordinary, SKEW_RULES, '18');
});
it('derives a crossed-face cube line distance under the original rule language', () => {
  const task = prepareSkew({
    ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] } }),
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.status);
  check(task.ordinary, SKEW_RULES, '16/3');
});
it('derives a normal-carrier foot segment from the original checked division and metric rules', () => {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'H', name: 'TeacherH', role: 'aux', def: { kind: 'foot-line', point: 'A1', a: 'A', b: 'C1' } });
  const task = preparePointLine({ ...assembleSolveInput({ scene, slots: { point: ['H'], line: ['A', 'C1'] } }), method: 'synthetic' });
  if (task.status !== 'ready') throw Error(task.status);
  check({ ...task.ordinary, goal: { kind: 'length-sq', segment: ['A', 'H'] } }, POINT_LINE_RULES, '12');
});
it('derives equal plane distances along a checked parallel connector from the original registered theorem', () => {
  const task = preparePointPlane({
    ...assembleSolveInput({ scene: templateScene('cube', { a: '5' }), slots: { point: ['A'], plane: ['D', 'C', 'C1'] } }),
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.status);
  const { root } = check(
    { ...task.ordinary, goal: { kind: 'equal-plane-distances', first: 'A', second: 'B', plane: task.question.plane } },
    POINT_PLANE_RULES,
  );
  expect(root).toMatchObject({ kind: 'equal-plane-distances', first: 'A', second: 'B', plane: task.question.plane });
});
