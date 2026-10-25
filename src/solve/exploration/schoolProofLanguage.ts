/** The generic guided-exploration vocabulary over any checked ordinary school proof. Descriptions carry no proof authority. */
import type { Claim, RuleBinding, RuleId } from '../claim/types';
import type { ExplorationLanguage } from './types';

export const SCHOOL_PROOF_EXPLORATION_PROFILE = 'checked-school-proof-v1' as const;
export const SCHOOL_PROOF_EXPLORATION_ACTIONS = 'school-proof-steps-v1' as const;

/** A value-free checked claim: every exact value is removed, so an open goal never reveals its result. */
export interface SchoolProofGoal {
  readonly claim: Claim;
}

/**
 * One printed walkthrough step of a retained witness, identified by the application that produces its target.
 * The step's other applications follow from the witness; saved intent stores only these codes.
 */
export interface SchoolProofAction {
  readonly kind: 'school-step';
  readonly rule: RuleId;
  readonly binding: RuleBinding;
  readonly target: SchoolProofGoal;
}

export interface SchoolProofExplorationLanguage extends ExplorationLanguage {
  readonly profile: typeof SCHOOL_PROOF_EXPLORATION_PROFILE;
  readonly actions: typeof SCHOOL_PROOF_EXPLORATION_ACTIONS;
  readonly goal: SchoolProofGoal;
  readonly action: SchoolProofAction;
}
