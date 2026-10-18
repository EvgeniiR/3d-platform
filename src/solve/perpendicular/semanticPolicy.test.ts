import { describe, expect, it } from 'vitest';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import type { Application, Claim, RuleBinding } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { PERPENDICULAR_RULES } from './registry';
import { perpendicularGoalPolicy, solvePreparedPerpendicular } from './solve';
import { preparePerpendicular } from './prepare';

describe('semantic perpendicular proof obligations', () => {
  it('accepts an independently replayed parallel transfer through an alternative native edge outside the declared recipe', () => {
    const snapshot = createFigureSnapshot(
      templateScene('box', { a: '2', b: '3', c: '4' }),
      ['A', 'B', 'A1'],
      { base: { triple: ['A', 'B', 'C'] } },
      {},
    )!;
    const applications: Application[] = [];
    function add(binding: RuleBinding, premises: readonly Claim[]) {
      const rule = PERPENDICULAR_RULES.find((rule) => rule.id === binding.kind)!;
      const checked = rule.check(snapshot, binding, premises);
      expect(checked).not.toBeNull();
      const refs = premises.map((claim) => {
        for (const producer of applications) {
          const output = producer.outputs.findIndex((actual) => factKey(actual) === factKey(claim));
          if (output >= 0) return ref(producer, output);
        }
        throw new Error('Missing actual theorem premise');
      });
      const app = application(snapshot, binding, refs, checked!.outputs, checked!.introduces);
      applications.push(app);
      return app;
    }
    add({ kind: 'definition.box', source: 'figure' }, []);
    add({ kind: 'parallel.perpendicular-transfer', first: ['A1', 'D1'], second: ['B', 'C'], normal: ['A', 'A1'] }, [
      { kind: 'parallel-directions', first: ['A1', 'D1'], second: ['B', 'C'] },
      { kind: 'orthogonal-directions', first: ['A1', 'D1'], second: ['A', 'A1'] },
    ]);
    const graph = candidate(applications);
    const checked = replay(snapshot, graph.candidate, graph.store, PERPENDICULAR_RULES, {}, FIGURE_AUTHORITY, {
      context: PILOT_PROOF_CONTEXT,
      goalPolicy: perpendicularGoalPolicy(snapshot, { kind: 'prove-lines-perpendicular', first: ['A', 'A1'], second: ['B', 'C'] }),
    });
    expect(checked.ok).toBe(true);
    for (const app of applications) {
      const { [app.id]: _removed, ...incomplete } = graph.store;
      expect(
        replay(snapshot, graph.candidate, incomplete, PERPENDICULAR_RULES, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
      ).toBe(false);
    }
  });
  it('solves a semantically admitted task when every accelerator demand is removed', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    const task = preparePerpendicular(
      'prove-lines-perpendicular',
      assembleSolveInput({ scene, slots: { l1: ['A', 'A1'], l2: ['A', 'B'] } }),
    );
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') return;
    const generic = { ...task, plans: task.plans.map((plan) => ({ ...plan, recipe: { ...plan.recipe, demands: [], ruleIds: [] } })) };
    const found = solvePreparedPerpendicular(generic, { rules: PERPENDICULAR_RULES });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.applications.map((app) => app.rule)).toContain('definition.box');
    expect(found.proof.context.method).toBe('synthetic');
  });
});
