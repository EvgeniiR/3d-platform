/** Family entry for the shared checked school presentation policy. */
import { SCHOOL_RENDER_POLICY } from '../claim/schoolRenderPolicy';
import type { ProofSnapshot } from '../claim/types';
export function createSolidRenderPolicy(_snapshots: readonly ProofSnapshot[]) {
  return SCHOOL_RENDER_POLICY;
}
