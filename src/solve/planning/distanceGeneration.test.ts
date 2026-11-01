import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { retainedOrdinaryWitness, publishOrdinaryWitness } from './ordinaryWitness.testSupport';
import { preparePointPlane } from '../pointPlane/prepare';
import { solvePreparedPointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';

it('keeps native point-plane ownership across independent retained search slices', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['C1'], plane: ['A', 'B', 'C'] } }),
    method: 'synthetic' as const,
  };
  const task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.status);
  const witness = retainedOrdinaryWitness(task.ordinary, POINT_PLANE_RULES);
  const result = publishOrdinaryWitness(task.ordinary, witness, () => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }));
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('16'));
  expect(result.derivation.gaps).toEqual([]);
});
