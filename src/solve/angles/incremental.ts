/** Angle target and presentation policies adapt the shared source-owned runtime. */
import { radEq } from '../../math/rad';
import { factShape } from '../claim/factShape';
import { solveOrdinaryFamily, type OrdinaryFamilyDiagnostics, type OrdinaryFamilyResult } from '../claim/ordinaryFamily';
import { finalizePresentation } from '../claim/presentationFinalize';
import type { AngleValue } from '../claim/types';
import { angleSessionRequest } from './incrementalSession';
import { angleMethodPolicy } from './methodPolicy';
import { createAngleRenderPolicy, renderAngleSolution } from './templates';
import type { PreparedAngleTask } from './types';
import type { AngleSolveOptions } from './solve';

export type IncrementalAngleDiagnostics = OrdinaryFamilyDiagnostics;
export type IncrementalAngleResult = OrdinaryFamilyResult<AngleValue> & { readonly incremental: IncrementalAngleDiagnostics };

export function solveIncrementalAngle(task: PreparedAngleTask, options: AngleSolveOptions): IncrementalAngleResult {
  const request = angleSessionRequest(task, options),
    shape = factShape(request.task.goal);
  const result = solveOrdinaryFamily<AngleValue>({
    ...request,
    candidateBudget: options.candidateBudget,
    goalPolicy: (snapshot) => angleMethodPolicy(snapshot, task.question, task.context.method === 'volume' ? 'volume' : 'geometry'),
    renderPolicy: (snapshot) => createAngleRenderPolicy(snapshot, options.rules, task.question),
    teaching: { domain: task.question.kind },
    readValue: (claim) => (claim.kind === 'angle' && factShape(claim) === shape ? claim.value : null),
    equalValues: (a, b) => a.cosSign === b.cosSign && radEq(a.cosSquared, b.cosSquared),
    finalize: (snapshot, proof, plan) =>
      finalizePresentation(renderAngleSolution(snapshot, proof, options.rules, task.question, plan), proof, snapshot),
  });
  return { ...result, incremental: result.ordinary };
}
