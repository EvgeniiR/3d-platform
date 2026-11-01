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

/** Source adapters authenticate the target, curriculum and carrier independently of discovery; the primary competition is the ordinary owner's. */
export function pendingSchoolDistance(request: ExplorationRequest): PendingSchoolDistance | undefined {
  if (request.kind === 'distance-point-line') {
    const task = preparePointLine(request.input);
    if (task.status !== 'ready') return undefined;
    return {
      primary: stableKey([task.ordinary.owner]),
      goal: schoolGoalOf({ kind: 'distance-to-line-sq', point: task.question.point, line: task.question.line, value: RAD_ZERO }),
      snapshot: task.source,
    };
  }
  if (request.kind === 'distance-point-plane') {
    const task = preparePointPlane(request.input);
    if (task.status !== 'ready') return undefined;
    const { point, plane } = task.question;
    return {
      primary: stableKey([task.ordinary.owner]),
      goal: schoolGoalOf({ kind: 'distance-sq', point, plane, value: RAD_ZERO }),
      snapshot: task.source,
    };
  }
  if (request.kind === 'distance-skew-lines') {
    const task = prepareSkew(request.input);
    if (task.status !== 'ready') return undefined;
    return {
      primary: stableKey([task.ordinary.owner]),
      goal: schoolGoalOf({
        kind: 'distance-between-lines-sq',
        first: task.originalSkewQuestion.first,
        second: task.originalSkewQuestion.second,
        value: RAD_ZERO,
      }),
      snapshot: task.source,
    };
  }
  return undefined;
}
