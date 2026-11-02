import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { publishPointPlaneSemanticArgument, pointPlaneSemanticRenderPolicy } from '../pointPlane/publish';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { retainedOrdinaryWitness } from './ordinaryWitness.testSupport';
import { preparePointPlane } from '../pointPlane/prepare';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';

it('keeps native point-plane ownership across independent retained search slices', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['C1'], plane: ['A', 'B', 'C'] } }),
    method: 'synthetic' as const,
  };
  const task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.status);
  const witness = retainedOrdinaryWitness(task.ordinary, POINT_PLANE_RULES);
  const snapshot = witness.owner.workspace.snapshot;
  const checked = replay(snapshot, witness.candidate, witness.store, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
    context: task.context,
    goalPolicy: pointPlaneMethodPolicy(snapshot, task.question, 'geometry'),
  });
  expect(checked.ok).toBe(true);
  if (!checked.ok) throw Error(checked.error);
  const root = checked.proof.applications.find((app) => app.id === checked.proof.root.app)!.outputs[checked.proof.root.output];
  if (root.kind !== 'distance-sq') throw Error('Distance root expected');
  expect(root.value).toEqual(parseExact('16'));
  const plan = buildRenderPlan(snapshot, checked.proof, POINT_PLANE_RULES, { policy: pointPlaneSemanticRenderPolicy });
  const result = publishPointPlaneSemanticArgument(snapshot, checked.proof, POINT_PLANE_RULES, task.question, plan);
  expect(result.derivation.gaps).toEqual([]);
  expect(result.solution.steps.length).toBeGreaterThan(0);
});
