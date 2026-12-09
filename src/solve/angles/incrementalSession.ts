/** Angle source requests feed the shared resident ordinary session. */
import { createOrdinaryFamilySession, ordinaryFamilySession } from '../claim/ordinaryFamilySession';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { angleArgument } from './argument';
import { INCREMENTAL_ANGLE_PLAN } from './incrementalCapability';
import type { PreparedAngleTask } from './types';
import type { AngleSolveOptions } from './solve';

export function angleSessionRequest(task: PreparedAngleTask, options: AngleSolveOptions) {
  if (!task.incremental) throw Error('Missing original angle source');
  const { goal, ...argument } = angleArgument(task.question, task.context.method, task.incremental.source, options.rules);
  return {
    task: {
      owner: INCREMENTAL_ANGLE_PLAN,
      source: task.incremental.source,
      context: task.context,
      question: task.question,
      goal,
    },
    ...argument,
    limits: options.limits,
    stableChecks: ordinarySourceChecks(argument.rules),
  };
}
export function createIncrementalAngleSession(task: PreparedAngleTask, options: AngleSolveOptions) {
  return createOrdinaryFamilySession(angleSessionRequest(task, options));
}
export function incrementalAngleSession(task: PreparedAngleTask, options: AngleSolveOptions) {
  return ordinaryFamilySession(angleSessionRequest(task, options));
}
