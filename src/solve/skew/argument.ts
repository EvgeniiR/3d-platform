import { finalizePresentation } from '../claim/presentationFinalize';
import type { ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { skewMethodPolicy } from './methodPolicy';
import { skewGoal } from './prepare';
import { SKEW_RULES } from './registry';
import { SKEW_RENDER_POLICY } from './renderPolicy';
import { renderSkewSolution } from './templates';
import type { SkewArgument, SkewQuestion } from './types';

export function skewArgument(question: SkewQuestion, rules: RuleRegistry = SKEW_RULES, argument?: SkewArgument) {
  return {
    goal: skewGoal(question.first, question.second),
    rules,
    authority: FIGURE_AUTHORITY,
    goalPolicy: (snapshot: ProofSnapshot) => skewMethodPolicy(snapshot, question, argument),
    renderPolicy: () => SKEW_RENDER_POLICY,
    finalize: (snapshot: ProofSnapshot, proof: ReplayedProof, plan: RenderPlan) =>
      finalizePresentation(renderSkewSolution(snapshot, proof, rules, question, plan), proof, snapshot),
  };
}
