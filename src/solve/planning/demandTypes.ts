/** Family-neutral requests for checked evidence; a demand never asserts a metric value. */
import type { ClaimPattern, RuleBinding } from '../claim/types';

/** A request for evidence, without an asserted metric or angle value. */
export type ClaimDemand = ClaimPattern;
export interface RuleDemand {
  readonly binding: RuleBinding;
  readonly facts: readonly ClaimDemand[];
}
