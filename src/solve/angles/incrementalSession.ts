/** Compatibility entry points delegate to the source-owned common family session. */
import { createOrdinaryFamilySession, ordinaryFamilySession } from '../claim/ordinaryFamilySession';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { INCREMENTAL_ANGLE_PLAN } from './incrementalCapability';
import type { PreparedAngleTask } from './types';
import type { AngleSolveOptions } from './solve';

export function incrementalSourceChecks(options: Pick<AngleSolveOptions, 'rules'>) {
  return ordinarySourceChecks(options.rules);
}
export function angleSessionRequest(task: PreparedAngleTask, options: AngleSolveOptions) {
  if (!task.incremental) throw Error('Missing original angle source');
  return {
    task: {
      owner: INCREMENTAL_ANGLE_PLAN,
      source: task.incremental.source,
      context: task.context,
      question: task.question,
      goal: { kind: 'angle' as const, target: task.question.target },
    },
    rules: options.rules,
    authority: FIGURE_AUTHORITY,
    limits: options.limits,
    stableChecks: incrementalSourceChecks(options),
  };
}
export function createIncrementalAngleSession(task: PreparedAngleTask, options: AngleSolveOptions) {
  return createOrdinaryFamilySession(angleSessionRequest(task, options));
}
export function incrementalAngleSession(task: PreparedAngleTask, options: AngleSolveOptions) {
  return ordinaryFamilySession(angleSessionRequest(task, options));
}
export type IncrementalAngleSession = ReturnType<typeof createIncrementalAngleSession>;
