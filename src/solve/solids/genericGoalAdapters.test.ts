/** Fresh public search and independent replay with every specialized planner disabled. */
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { addPoint } from '../../model/sceneObjects';
import { withPolyhedron, polyhedronId } from '../../model/polyhedra';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareSolid } from './prepare';
import { solvePreparedSolid, solidGoalPolicy } from './solve';
import { SOLID_RULES } from './registry';
import { preparePosition } from '../positions/prepare';
import { solvePreparedPosition, positionGoalPolicy } from '../positions/solve';
import { POSITION_ADAPTER_RULES } from '../positions/registry';
import { preparePartVolume } from '../parts/prepare';
import { solvePreparedPartVolume, partGoalPolicy } from '../parts/solve';
import { PART_RULES } from '../parts/registry';
import { partSourceAuthority } from '../parts/authority';

it('proves a whole volume from independently generated source base and normal carriers', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' }),
    input = { ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} }), method: 'synthetic' as const };
  const task = prepareSolid('solid-volume', input, []);
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans.every((p) => p.recipe.id.startsWith('goal.solid.'))).toBe(true);
  const outcome = solvePreparedSolid({ ...task, plans: task.plans.slice(0, 1) });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  expect('squared' in outcome.value && radEq(outcome.value.squared, parseExact('900'))).toBe(true);
  const store = Object.fromEntries(outcome.proof.applications.map((app) => [app.id, app]));
  expect(
    replay(
      outcome.snapshot,
      { root: outcome.proof.root, applications: outcome.proof.applications.map((app) => app.id) },
      store,
      SOLID_RULES,
      undefined,
      FIGURE_AUTHORITY,
      {
        context: task.context,
        goalPolicy: solidGoalPolicy(outcome.snapshot, task.question),
      },
    ),
  ).toMatchObject({ ok: true });
});
it('proves native parallel lines through generic source direction and face exclusion witnesses', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' }),
    input = {
      ...assembleSolveInput({ scene, taskKind: 'prove-lines-parallel', slots: { l1: ['A', 'B'], l2: ['D', 'C'] } }),
      method: 'synthetic' as const,
    };
  const task = preparePosition('prove-lines-parallel', input, { planners: [], concurrencyPlanners: [] });
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans.every((p) => p.recipe.id.startsWith('goal.position.'))).toBe(true);
  const outcome = solvePreparedPosition({ ...task, plans: task.plans.slice(0, 1) }, { rules: POSITION_ADAPTER_RULES });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  const store = Object.fromEntries(outcome.proof.applications.map((app) => [app.id, app]));
  expect(
    replay(
      outcome.snapshot,
      { root: outcome.proof.root, applications: outcome.proof.applications.map((app) => app.id) },
      store,
      POSITION_ADAPTER_RULES,
      undefined,
      FIGURE_AUTHORITY,
      {
        context: task.context,
        goalPolicy: positionGoalPolicy(outcome.snapshot, task.question),
      },
    ),
  ).toMatchObject({ ok: true });
});
it('proves an ordered selected-volume ratio from authored common-apex divisions', () => {
  let scene = templateScene('box', { a: '2', b: '3', c: '5' });
  for (const [name, a, b, t] of [
    ['M', 'A', 'B', '1/2'],
    ['N', 'A', 'D', '1/3'],
    ['K', 'A', 'A1', '1/4'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
  const small = ['A', 'M', 'N', 'K'],
    whole = ['A', 'B', 'D', 'A1'];
  scene = withPolyhedron(withPolyhedron(scene, small), whole);
  const input = {
    scene,
    method: 'synthetic' as const,
    slots: {},
    targetSlots: { numerator: polyhedronId(small), denominator: polyhedronId(whole) },
  };
  const task = preparePartVolume('solid-volume-ratio', input, []);
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans.every((p) => p.recipe.id.startsWith('goal.parts.'))).toBe(true);
  const outcome = solvePreparedPartVolume({ ...task, plans: task.plans.slice(0, 1) });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  expect('ratio' in outcome.value && radEq(outcome.value.ratio, parseExact('1/24'))).toBe(true);
  const store = Object.fromEntries(outcome.proof.applications.map((app) => [app.id, app]));
  expect(
    replay(
      outcome.snapshot,
      { root: outcome.proof.root, applications: outcome.proof.applications.map((app) => app.id) },
      store,
      PART_RULES,
      undefined,
      partSourceAuthority(task.question),
      {
        context: task.context,
        goalPolicy: partGoalPolicy(outcome.snapshot, task.question),
      },
    ),
  ).toMatchObject({ ok: true });
});

it.each([
  ['pyramid', { n: '4', a: '2', h: '3' }, '16'],
  ['tetrahedron', { a: '2' }, '8/9'],
  ['prism', { n: '6', a: '2', h: '3' }, '972'],
] as const)('generates a whole %s volume without its specialized planner', (family, dimensions, squared) => {
  const scene = templateScene(family, dimensions),
    input = { ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} }), method: 'synthetic' as const };
  const task = prepareSolid('solid-volume', input, []);
  if (task.status !== 'ready') throw Error(task.reason);
  const outcome = solvePreparedSolid({ ...task, plans: task.plans.slice(0, 1) });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  expect('squared' in outcome.value && radEq(outcome.value.squared, parseExact(squared))).toBe(true);
  expect(outcome.generation?.length).toBeGreaterThan(0);
});
it.each([
  ['prove-line-plane-parallel', { line: ['A', 'A1'], plane: ['B', 'C', 'C1'] }],
  ['prove-planes-parallel', { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'C1'] }],
] as const)('generates %s from source face directions', (kind, slots) => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' }),
    input = {
      ...assembleSolveInput({
        scene,
        taskKind: kind,
        slots: Object.fromEntries(Object.entries(slots).map(([key, points]) => [key, [...points]])),
      }),
      method: 'synthetic' as const,
    };
  const task = preparePosition(kind, input, { planners: [], concurrencyPlanners: [] });
  if (task.status !== 'ready') throw Error(task.reason);
  const outcome = solvePreparedPosition({ ...task, plans: task.plans.slice(0, 1) }, { rules: POSITION_ADAPTER_RULES });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  expect(outcome.generation?.length).toBeGreaterThan(0);
});

it.each(['1/3', '2/5'])('generates triangular-face parallelism from authored equal shares %s', (t) => {
  let scene = templateScene('tetrahedron', { a: '6' });
  for (const [name, a, b] of [
    ['M', 'A', 'B'],
    ['N', 'A', 'C'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'prove-lines-parallel', slots: { l1: ['M', 'N'], l2: ['B', 'C'] } }),
    method: 'synthetic' as const,
  };
  const task = preparePosition('prove-lines-parallel', input, { planners: [], concurrencyPlanners: [] });
  if (task.status !== 'ready') throw Error(task.reason);
  const outcome = solvePreparedPosition({ ...task, plans: task.plans.slice(0, 1) }, { rules: POSITION_ADAPTER_RULES });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  expect(outcome.proof.applications.some((app) => app.rule === 'section.thales-converse')).toBe(true);
});
it('reports supported but omitted formula candidates as a generation budget observation', async () => {
  const { generateSolidGoals } = await import('./goalGeneration');
  const scene = templateScene('box', { a: '2', b: '3', c: '5' }),
    input = { ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} }), method: 'synthetic' as const };
  const task = prepareSolid('solid-volume', input, []);
  if (task.status !== 'ready') throw Error(task.reason);
  const generated = generateSolidGoals(
    { base: task.plans[0].snapshot, question: task.question, context: task.context },
    { candidates: 0, auxiliaries: 3 },
  );
  expect(generated.plans).toHaveLength(0);
  expect(generated.generation.unsearched).toBeGreaterThan(0);
});

it('generates an absolute selected-part volume from a proved parent and an authored partition', () => {
  let scene = templateScene('box', { a: '2', b: '3', c: '5' });
  for (const [name, a, b, t] of [
    ['M', 'A', 'B', '1/2'],
    ['N', 'A', 'D', '1/3'],
    ['K', 'A', 'A1', '1/4'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
  const small = ['A', 'M', 'N', 'K'];
  scene = withPolyhedron(scene, small);
  const input = { scene, method: 'synthetic' as const, slots: {}, targetSlots: { body: polyhedronId(small) } };
  const task = preparePartVolume('solid-volume', input, []);
  if (task.status !== 'ready') throw Error(task.reason);
  const outcome = solvePreparedPartVolume({ ...task, plans: task.plans.slice(0, 1) });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  expect('squared' in outcome.value && radEq(outcome.value.squared, parseExact('25/576'))).toBe(true);
  expect(outcome.proof.applications.some((app) => app.rule === 'volume.part-scale')).toBe(true);
});

it('generates concurrency for midpoint carriers in an affine tetrahedron inside a box', () => {
  let scene = templateScene('box', { a: '2', b: '3', c: '5' });
  for (const [name, a, b] of [
    ['M', 'A', 'B'],
    ['N', 'A', 'D'],
    ['K', 'A', 'A1'],
    ['P', 'B', 'D'],
    ['Q', 'B', 'A1'],
    ['R', 'D', 'A1'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'prove-segments-concurrent', slots: { s1: ['M', 'R'], s2: ['N', 'Q'], s3: ['K', 'P'] } }),
    method: 'synthetic' as const,
  };
  const task = preparePosition('prove-segments-concurrent', input, { planners: [], concurrencyPlanners: [] });
  if (task.status !== 'ready') throw Error(task.reason);
  const outcome = solvePreparedPosition({ ...task, plans: task.plans.slice(0, 1) }, { rules: POSITION_ADAPTER_RULES });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  const store = Object.fromEntries(outcome.proof.applications.map((app) => [app.id, app]));
  expect(
    replay(
      outcome.snapshot,
      { root: outcome.proof.root, applications: outcome.proof.applications.map((app) => app.id) },
      store,
      POSITION_ADAPTER_RULES,
      undefined,
      FIGURE_AUTHORITY,
      { context: task.context, goalPolicy: positionGoalPolicy(outcome.snapshot, task.question) },
    ),
  ).toMatchObject({ ok: true });
});

it('generates octahedron volume from source-admitted square bipyramid partitions', () => {
  const scene = templateScene('octahedron', { a: '2' }),
    input = { ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} }), method: 'synthetic' as const };
  const task = prepareSolid('solid-volume', input, []);
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.plans.length).toBeGreaterThan(1);
  const outcome = solvePreparedSolid({ ...task, plans: task.plans.slice(0, 1) });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  expect('squared' in outcome.value && radEq(outcome.value.squared, parseExact('128/9'))).toBe(true);
});

it('derives a selected regular-tetrahedron volume from its independent native height', () => {
  const scene = templateScene('tetrahedron', { a: '2' }),
    input = { scene, method: 'synthetic' as const, slots: {}, targetSlots: { body: 'figure' } };
  const task = preparePartVolume('solid-volume', input, []);
  if (task.status !== 'ready') throw Error(task.reason);
  const outcome = solvePreparedPartVolume({ ...task, plans: task.plans.slice(0, 1) });
  if (outcome.status !== 'proved')
    throw Error(`${outcome.status}:${'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : ''}`);
  expect('squared' in outcome.value && radEq(outcome.value.squared, parseExact('8/9'))).toBe(true);
});
