import { expect, it } from 'vitest';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { prepareAngle } from '../angles/prepare';
import { incrementalAngleSession } from '../angles/incrementalSession';
import { ANGLE_RULES } from '../angles/registry';
import { solve } from '../solvers';
import { resetRetainedSolverState } from './retainedState';
import type { Scene } from '../../model/types';

const input = (scene: Scene) => ({
  ...assembleSolveInput({ scene, slots: { plane1: ['S', 'A', 'B'], plane2: ['S', 'B', 'D'] } }),
  method: 'synthetic' as const,
});
const withMidpoint = () => {
  const scene = structuredClone(incrementalGeometryFixtures[0].input().scene!);
  scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  return scene;
};
const owner = (scene: Scene) => {
  const task = prepareAngle('angle-planes', input(scene));
  if (task.status !== 'ready' || !task.incremental) throw Error('Missing incremental source');
  return incrementalAngleSession(task, { rules: ANGLE_RULES });
};

it('keeps a resident session between solves of one source and discards it on reset, so a later file starts as in a fresh process', () => {
  const scene = withMidpoint();
  const first = owner(scene);
  expect(owner(scene)).toBe(first);
  resetRetainedSolverState();
  expect(owner(scene)).not.toBe(first);
});

it('publishes the authored point that an added definition makes of a point the resident proof generated, with no reset between the solves', () => {
  resetRetainedSolverState();
  const plain = incrementalGeometryFixtures[0].input().scene!;
  expect(solve('angle-planes', input(plain)).ok).toBe(true);
  const result = solve('angle-planes', input(withMidpoint()));
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked publication');
  expect(result.diagnostics.snapshot!.points.K).toMatchObject({ origin: 'given', name: 'K' });
});
