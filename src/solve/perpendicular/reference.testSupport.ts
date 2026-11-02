/** Original authored scenes and real source-bound ordinary certificates. */
import { expect } from 'vitest';
import { radToPlain } from '../../math/format';
import { vEq } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { PerpendicularReferenceQuestion } from '../bench/references.future';
import { PERPENDICULAR_FIXTURES, type Phase4Fixture } from '../bench/references.phase4-fixtures';
import { preparePerpendicular } from './prepare';
import { PERPENDICULAR_RULES } from './registry';
import { perpendicularGoalPolicy, solvePreparedPerpendicular } from './solve';
import type { PreparedPerpendicularTask } from './types';

export function originalSceneInput(fixture: Phase4Fixture, question: PerpendicularReferenceQuestion) {
  if (!fixture.source.template) throw new Error('Reference fixture has no authored template');
  const [a, b, c] = fixture.source.dimensions.map(radToPlain);
  const scene = templateScene(fixture.source.template, { a, b, c });
  // Preserve native roles while using the independently retained original identities.
  const names = fixture.source.native;
  for (const point of scene.points) point.id = names[point.id as keyof typeof names];
  const slots: Record<string, string[]> =
    question.kind === 'prove-lines-perpendicular'
      ? { l1: [...question.first], l2: [...question.second] }
      : question.kind === 'prove-line-plane-perpendicular'
        ? { line: [...question.line], plane: [...question.plane] }
        : { plane1: [...question.first], plane2: [...question.second] };
  const input = assembleSolveInput({ scene, slots });
  for (const point of input.allPoints!) expect(vEq(point.position, fixture.points[point.id]), point.id).toBe(true);
  return { ...input, method: 'synthetic' as const };
}

export function readyReference(fixtureId: string, question: PerpendicularReferenceQuestion) {
  const fixture = PERPENDICULAR_FIXTURES.find((f) => f.id === fixtureId)!;
  const input = originalSceneInput(fixture, question),
    task = preparePerpendicular(question.kind, input);
  if (task.status !== 'ready') throw new Error(JSON.stringify(task));
  return { fixture, input, task };
}

/** Obtain the actual ordinary certificate; source preparation supplies no completed chain. */
export function referenceCertificate(task: PreparedPerpendicularTask) {
  const result = solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES });
  expect(result.status, JSON.stringify({ status: result.status, stats: 'stats' in result ? result.stats : undefined })).toBe('proved');
  if (result.status !== 'proved') throw new Error(result.status);
  return {
    ...result,
    options: { context: task.context, goalPolicy: perpendicularGoalPolicy(result.snapshot, task.question) },
    proposalWork: result.stats.proposals,
  };
}
