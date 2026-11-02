/** Family entry for the shared checked school presentation policy. */
import { SCHOOL_RENDER_POLICY } from '../claim/schoolRenderPolicy';
import type { ProofSnapshot, RuleRegistry } from '../claim/types';
export const MEASURE_RENDER_POLICY = SCHOOL_RENDER_POLICY;
export function createMeasureRenderPolicy(
  _snapshot: ProofSnapshot,
  _rules: RuleRegistry,
  _fixedNames: Readonly<Record<string, string>> = {},
) {
  return SCHOOL_RENDER_POLICY;
}
