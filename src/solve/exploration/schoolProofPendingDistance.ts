/** Source admission for an unanswered distance goal; no witness or theorem authority is issued here. */
import { RAD_ZERO } from '../../math/rad';
import { stableKey } from '../claim/identity';
import type { ProofSnapshot } from '../claim/types';
import { preparePointLine } from '../pointLine/prepare';
import { preparePointPlane } from '../pointPlane/prepare';
import { prepareSkew } from '../skew/prepare';
import { schoolGoalOf } from './schoolProofProjection';
import type { SchoolProofGoal } from './schoolProofLanguage';
import type { ExplorationRequest } from './types';

export interface PendingSchoolDistance {
  readonly primary: string;
  readonly goal: SchoolProofGoal;
  readonly snapshot: ProofSnapshot;
}

/** Source adapters authenticate the target, curriculum and carrier independently of discovery. */
export function pendingSchoolDistance(request: ExplorationRequest): PendingSchoolDistance | undefined {
  if (request.kind === 'distance-point-line') {
    const task = preparePointLine(request.input);
    const admitted =
      task.status === 'ready'
        ? { question: task.question, snapshot: task.source }
        : task.status === 'outside-framework'
          ? task.pending
          : undefined;
    if (!admitted) return undefined;
    return {
      primary: stableKey(['distance-point-line', admitted.question]),
      goal: schoolGoalOf({ kind: 'distance-to-line-sq', point: admitted.question.point, line: admitted.question.line, value: RAD_ZERO }),
      snapshot: admitted.snapshot,
    };
  }
  if (request.kind === 'distance-point-plane') {
    const task = preparePointPlane(request.input);
    const admitted =
      task.status === 'ready'
        ? { point: task.question.point, plane: task.question.plane, snapshot: task.source }
        : task.status === 'outside-framework'
          ? task.pending
          : undefined;
    if (!admitted) return undefined;
    const { point, plane } = admitted;
    return {
      primary: stableKey(['distance-point-plane', { point, plane }]),
      goal: schoolGoalOf({ kind: 'distance-sq', point, plane, value: RAD_ZERO }),
      snapshot: admitted.snapshot,
    };
  }
  if (request.kind === 'distance-skew-lines') {
    const task = prepareSkew(request.input);
    const admitted =
      task.status === 'ready'
        ? { question: task.originalSkewQuestion, snapshot: task.source }
        : task.status === 'outside-framework'
          ? task.pending
          : undefined;
    if (!admitted) return undefined;
    return {
      primary: stableKey(['distance-skew-lines', admitted.question]),
      goal: schoolGoalOf({
        kind: 'distance-between-lines-sq',
        first: admitted.question.first,
        second: admitted.question.second,
        value: RAD_ZERO,
      }),
      snapshot: admitted.snapshot,
    };
  }
  return undefined;
}
