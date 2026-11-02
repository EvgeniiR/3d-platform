/** Actual ordinary angle proofs; coordinates are an independent test oracle, never proof authority. */
import { expect } from 'vitest';
import type { Scene } from '../../model/types';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { auditPublishedSolution, retainedEvidence } from '../claim/presentationFinalize';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { holds } from '../claim/truth';
import type { LineRef } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { angleMethodPolicy } from './methodPolicy';
import { prepareAngle } from './prepare';
import { ANGLE_RULES } from './registry';
import { solvePreparedAngle } from './solve';

export function lineAngleInput(scene: Scene, first: LineRef, second: LineRef) {
  return {
    ...assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1: [...first], l2: [...second] } }),
    method: 'synthetic' as const,
  };
}
export function proveOrdinaryLines(scene: Scene, first: LineRef, second: LineRef, forbidden: readonly string[] = []) {
  const rules = forbidden.length ? ANGLE_RULES.filter((rule) => !forbidden.includes(rule.id)) : ANGLE_RULES;
  const task = prepareAngle('angle-lines', lineAngleInput(scene, first, second));
  if (task.status !== 'ready') throw Error(`Angle source: ${task.status}:${task.reason}`);
  const result = solvePreparedAngle(task, { rules });
  if (result.status !== 'proved') throw Error(`Angle proof: ${result.status}:${'reason' in result ? result.reason : ''}`);
  const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!.outputs[result.proof.root.output];
  expect(root.kind).toBe('angle');
  expect(holds(result.snapshot, root)).toBe(true);
  expect(
    replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: angleMethodPolicy(result.snapshot, task.question, 'geometry'),
    }).ok,
  ).toBe(true);
  expect(auditPublishedSolution(result.solution, retainedEvidence(result.proof, result.rendered, result.snapshot)).gaps).toEqual([]);
  return result;
}
export function assertRetainedAngleEvidence(result: ReturnType<typeof proveOrdinaryLines>) {
  for (const app of result.proof.applications) {
    const store = { ...result.store };
    delete store[app.id];
    expect(
      replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
        context: result.proof.context,
        goalPolicy: { id: 'retained-target', accept: (_snapshot, proof) => proof.root.fact === result.proof.root.fact },
      }).ok,
    ).toBe(false);
  }
}
