import { expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { replay } from './claim/replay';
import { prepareMeasure } from './measures/prepare';
import { MEASURE_RULES } from './measures/registry';
import { measureGoalPolicy, solvePreparedMeasure } from './measures/solve';
import { preparePointPlane } from './pointPlane/prepare';
import { pointPlaneMethodPolicy } from './pointPlane/pointPlaneMethodPolicy';
import { solvePreparedPointPlane } from './pointPlane/solve';
import { FIGURE_AUTHORITY } from './rules/figureSources';
import { POINT_PLANE_RULES } from './rules/pointPlaneRegistry';
import { prepareOrdinarySection } from './sections/ordinary';
import { SECTION_RULES } from './sections/registry';
import { sectionGoalPolicy } from './sections/goalPolicy';
import { solvePreparedSection } from './sections/solve';
import { SECTION_AUTHORITY } from './rules/sectionSources';

it('publishes an ordinary measure against its authenticated source and original target policy', () => {
  const input = assembleSolveInput({
      scene: templateScene('cube', { a: '4' }),
      taskKind: 'triangle-area',
      slots: { tri: ['A', 'B', 'C'] },
    }),
    task = prepareMeasure('triangle-area', input);
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedMeasure(task);
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  if (!task.source) throw Error('The original source is required');
  expect(result.value.squared).toEqual(parseExact('64'));
  expect(result.proof.snapshot).toBe(result.snapshot.id);
  expect(result.solution.steps.length).toBeGreaterThan(0);
  expect(
    replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, {}, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
});

it('keeps point-plane certificates and final publication on the checked snapshot', () => {
  const input = assembleSolveInput({
      scene: templateScene('general-tetrahedron', { a: '3', b: '4', h: '6', angle: '90', foot: 'A' }),
      taskKind: 'distance-point-plane',
      slots: { point: ['A'], plane: ['B', 'C', 'D'] },
    }),
    task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('144/29'));
  expect(result.checkedProof.snapshot).toBe(result.snapshot.id);
  expect(result.solution.steps.length).toBeGreaterThan(0);
  const root = result.applications[result.proof.root.app].outputs[result.proof.root.output];
  if (root.kind !== 'distance-sq') throw Error('Expected distance root');
  expect(
    replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, {}, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: pointPlaneMethodPolicy(result.snapshot, root, result.argumentPlan),
    }).ok,
  ).toBe(true);
});

it('rebuilds ordinary section publication and task-order rendering for the authenticated source', () => {
  const input = assembleSolveInput({
      scene: templateScene('cube', { a: '4' }),
      taskKind: 'section',
      slots: { target: ['figure'], plane: ['B', 'D', 'A1'] },
    }),
    task = prepareOrdinarySection(input, 'section');
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedSection(task);
  expect(result.status, 'error' in result ? result.error : 'reason' in result ? result.reason : result.status).toBe('proved');
  if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
  expect(result.squaredArea).toEqual(parseExact('192'));
  expect(result.presentation).toBe('task-order');
  expect(result.proof.snapshot).toBe(result.snapshot.id);
  expect(result.solution.steps.length).toBeGreaterThan(0);
  expect(
    replay(result.snapshot, result.candidate, result.store, SECTION_RULES, { goalCorners: 0, auxiliaries: 8 }, SECTION_AUTHORITY, {
      context: task.context,
      goalPolicy: sectionGoalPolicy(result.snapshot, task.context),
    }).ok,
  ).toBe(true);
});
