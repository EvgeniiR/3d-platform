/** Angle target and presentation policies adapt the shared source-owned runtime. */
import { radEq } from '../../math/rad';
import { factShape } from '../claim/factShape';
import { solveOrdinaryFamily, type OrdinaryFamilyDiagnostics, type OrdinaryFamilyResult } from '../claim/ordinaryFamily';
import type { AngleValue } from '../claim/types';
import { angleSessionRequest } from './incrementalSession';
import type { PreparedAngleTask } from './types';
import type { AngleSolveOptions } from './solve';

export type IncrementalAngleDiagnostics = OrdinaryFamilyDiagnostics;
export type IncrementalAngleResult = OrdinaryFamilyResult<AngleValue> & { readonly incremental: IncrementalAngleDiagnostics };

export function solveIncrementalAngle(task: PreparedAngleTask, options: AngleSolveOptions): IncrementalAngleResult {
  const request = angleSessionRequest(task, options),
    shape = factShape(request.task.goal);
  const result = solveOrdinaryFamily<AngleValue>({
    ...request,
    teaching: { domain: task.question.kind },
    readValue: (claim) => (claim.kind === 'angle' && factShape(claim) === shape ? claim.value : null),
    equalValues: (a, b) => a.cosSign === b.cosSign && radEq(a.cosSquared, b.cosSquared),
  });
  return { ...result, incremental: result.ordinary };
}
