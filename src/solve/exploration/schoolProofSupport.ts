/** Main-thread shape hint for the generic school-proof exploration; the worker's provider admits the mathematics. */
import { finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import { KIND_METHODS } from '../methodSupport';
import { admittedSchoolProofLimits } from './limits';
import type { ExplorationAdmission, ExplorationRequest } from './types';

type Refusal = Extract<ExplorationAdmission, { status: 'unsupported' }>['reason'];
export type SchoolProofExplorationSupport = { readonly supported: true } | { readonly supported: false; readonly reason: Refusal };

/**
 * A permission to attempt admission, never a promise of a continuation: the task kind has the synthetic method, the
 * request asks for it without a pinned route. A cube or box section question passes too: the app tries the native entry
 * first and the generic provider answers what the native one refuses.
 */
export function probeSchoolProofExploration(request: ExplorationRequest): SchoolProofExplorationSupport {
  try {
    finiteMetadataEnvelope(request);
    if (!KIND_METHODS[request.kind]?.includes('synthetic')) return { supported: false, reason: 'task' };
    if (request.constraints?.method !== 'synthetic' || request.input.method !== 'synthetic') return { supported: false, reason: 'method' };
    if (request.input.route !== undefined) return { supported: false, reason: 'route' };
    if (
      Object.keys(request.constraints).some((key) => key !== 'method') ||
      Object.keys(request.options ?? {}).some((key) => key !== 'limits')
    )
      return { supported: false, reason: 'constraints' };
    if (!request.input.scene || request.input.surfaceError) return { supported: false, reason: 'input' };
    admittedSchoolProofLimits(request);
    return { supported: true };
  } catch {
    return { supported: false, reason: 'input' };
  }
}
