/** Point-line and point-plane questions share semantic distance publication. */
import type { ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { renderDistanceSolution } from '../templates/distanceMath';
import type { PointLineQuestion } from './prepare';

export function renderPointLineSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: PointLineQuestion,
  suppliedPlan?: RenderPlan,
) {
  return renderDistanceSolution(snapshot, proof, rules, question, suppliedPlan);
}
