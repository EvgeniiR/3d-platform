/** The generic guided-exploration vocabulary over any checked ordinary school proof. Descriptions carry no proof authority. */
import type { Claim, RuleBinding, RuleId } from '../claim/types';
import type { ExplorationLanguage } from './types';

export const SCHOOL_PROOF_EXPLORATION_PROFILE = 'checked-school-proof-v1' as const;
export const LEGACY_SCHOOL_PROOF_EXPLORATION_ACTIONS = 'school-proof-steps-v1' as const;
export const SCHOOL_PROOF_EXPLORATION_ACTIONS = 'school-proof-moves-v2' as const;

/** A value-free checked claim: every exact value is removed, so an open goal never reveals its result. */
export interface SchoolProofGoal {
  readonly claim: Claim;
}

/**
 * A semantic constructor or theorem bundle, independent of walkthrough card boundaries.
 * `school-step` belongs only to the explicit legacy-intent bridge; new choices use `school-move`.
 */
export interface SchoolProofAction {
  readonly kind: 'school-move' | 'school-step';
  readonly rule: RuleId;
  readonly binding: RuleBinding;
  readonly target: SchoolProofGoal;
}

export interface SchoolProofExplorationLanguage extends ExplorationLanguage {
  readonly profile: typeof SCHOOL_PROOF_EXPLORATION_PROFILE;
  readonly actions: typeof SCHOOL_PROOF_EXPLORATION_ACTIONS | typeof LEGACY_SCHOOL_PROOF_EXPLORATION_ACTIONS;
  readonly goal: SchoolProofGoal;
  readonly action: SchoolProofAction;
}
