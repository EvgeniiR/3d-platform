/**
 * Main-thread shape hint for the generic school-proof exploration. A candidate permits an admission attempt in the
 * exploration worker; it never promises that a checked continuation exists. The solver owns the probe; this adapts
 * its result to the candidate vocabulary of the native probe.
 */
import { probeSchoolProofExploration } from '../solve/exploration/schoolProofSupport';
import type { ExplorationAdmission, ExplorationRequest } from '../solve/exploration/types';

type Refusal = Extract<ExplorationAdmission, { status: 'unsupported' }>['reason'];
export type SchoolProofExplorationHint = { readonly status: 'candidate' } | { readonly status: 'unsupported'; readonly reason: Refusal };

export function schoolProofExplorationHint(request: ExplorationRequest): SchoolProofExplorationHint {
  const support = probeSchoolProofExploration(request);
  return support.supported ? { status: 'candidate' } : { status: 'unsupported', reason: support.reason };
}
