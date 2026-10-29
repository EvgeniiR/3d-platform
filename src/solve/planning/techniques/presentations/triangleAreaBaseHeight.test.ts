import { measurePlanId } from '../../../measures/ruleDemands';
import { expect, it } from 'vitest';
import { templateScene } from '../../../../test/scenes';
import { assembleSolveInput } from '../../../../tasks/taskSolveInput';
import { prepareMeasure } from '../../../measures/prepare';
import { solvePreparedMeasure } from '../../../measures/solve';
import { withMetricGoalConstructions } from '../../metricGoalConstructions';
import { withDisabledRecipes } from '../legacy';
import { TECHNIQUES, withTechniques } from '../registry';
import { presentationView } from '../presentationView';
import { triangleAreaBaseHeight } from './triangleAreaBaseHeight';

it('preserves published height evidence and dependency coverage regardless of independent source order', () => {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'B' } });
  const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['A', 'C', 'M'] } });
  const bare = withTechniques([], () => prepareMeasure('triangle-area', input));
  const legacy = bare.status === 'ready' ? bare.plans.map((plan) => measurePlanId(plan)) : [];
  const task = withMetricGoalConstructions(false, () =>
    withTechniques(
      TECHNIQUES.filter((technique) => technique.id === 'area.triangle.plane-altitude'),
      () => withDisabledRecipes(legacy, () => prepareMeasure('triangle-area', input)),
    ),
  );
  if (task.status !== 'ready') throw Error(task.status);
  const outcome = solvePreparedMeasure(task);
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.derivation.gaps).toEqual([]);
  const proof = outcome.proof;
  expect(outcome.solution.steps.length).toBeLessThanOrEqual(7);
  const primitive = proof.applications.filter((app) => app.rule === 'pyramid.height-direction' || app.rule === 'pyramid.stated-height');
  expect(primitive.length).toBeGreaterThan(0);
  const free = proof.applications.find((app) => app.premises.length === 0 && app.introduces.length === 0)!;
  const reordered = { ...proof, applications: [free, ...proof.applications.filter((app) => app !== free)] };
  for (const orderedProof of [proof, reordered]) {
    const view = presentationView(orderedProof, { rows: () => 0 });
    // Separate semantic events here; the ordinary publication above independently enforces note and row limits.
    const stages = triangleAreaBaseHeight.match({ ...view, join: (stages) => stages.map((stage) => [...stage]) })!;
    expect(stages).not.toBeNull();
    const owner = new Map(stages.flatMap((stage, at) => stage.map((id) => [id, at] as const)));
    expect(stages.flat().sort()).toEqual(proof.applications.map((app) => app.id).sort());
    for (const source of primitive) {
      const consumers = proof.applications.filter((app) => app.premises.some((ref) => ref.app === source.id));
      expect(consumers.length).toBeGreaterThan(0);
      for (const consumer of consumers) expect(owner.get(source.id)!).toBeLessThanOrEqual(owner.get(consumer.id)!);
    }
    for (const app of proof.applications)
      for (const parent of app.premises) expect(owner.get(parent.app)!).toBeLessThanOrEqual(owner.get(app.id)!);
  }
});
