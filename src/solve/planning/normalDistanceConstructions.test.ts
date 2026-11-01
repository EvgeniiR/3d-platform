import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { preparePointPlane } from '../pointPlane/prepare';
import { solvePreparedPointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withWitnessRules } from './ordinaryWitness.testSupport';
import { createOrdinaryFamilySession } from '../claim/ordinaryFamily';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';

const request = (a: string, point = 'A', plane = ['B', 'D', 'A1']) => ({
  ...assembleSolveInput({ scene: templateScene('cube', { a }), slots: { point: [point], plane } }),
  method: 'synthetic' as const,
});

it('does not construct a coincident duplicate when a source foot already meets the distance obligation', () => {
  const task = preparePointPlane(request('6', 'C1', ['C', 'B', 'A']));
  if (task.status !== 'ready') throw Error(task.status);
  const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.checkedProof.applications.flatMap(({ introduces }) => introduces)).toEqual([]);
});

it('retains no normal-projection proof when the shape no longer certifies its diagonal directions', () => {
  const task = preparePointPlane(request('6'));
  if (task.status !== 'ready') throw Error(task.status);
  const rules = POINT_PLANE_RULES.filter(({ id }) => id !== 'square.diagonal-directions');
  const result = withWitnessRules('missing-normal-diagonal', ['incidence.normal-projection'], () =>
    solvePreparedPointPlane(task, { rules }),
  );
  expect(result.status).toBe('not-found');
  expect('solution' in result).toBe(false);
});

it('reports an interrupted construction inspection without inferring the missing incidence', () => {
  const task = preparePointPlane(request('6'));
  if (task.status !== 'ready') throw Error(task.status);
  const owner = createOrdinaryFamilySession({
    task: task.ordinary,
    rules: POINT_PLANE_RULES,
    authority: FIGURE_AUTHORITY,
    stableChecks: ordinarySourceChecks(POINT_PLANE_RULES),
    limits: { proposals: 0 },
  });
  owner.advance(1);
  expect(owner.supports).toEqual([]);
  expect(owner.diagnostics().agenda).toMatchObject({ state: 'bounded', work: 0 });
  expect(Object.values(owner.workspace.snapshot.points).every(({ origin }) => origin === 'given')).toBe(true);
});

it('keeps original source records untouched before ordinary acquisition begins', () => {
  const input = request('6');
  const before = structuredClone(input.scene);
  const task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.status);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  expect(task.source.admission?.scene).toEqual(input.scene);
  expect(input.scene).toEqual(before);
});
