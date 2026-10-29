/** The same current family publisher serves competition and selected-argument reconstruction. */
import { finalizePresentation } from '../claim/presentationFinalize';
import type { ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { DISTANCE_RENDER_POLICY, renderDistanceSolution } from '../templates/distanceMath';
export const pointPlaneSemanticRenderPolicy = DISTANCE_RENDER_POLICY;
export function publishPointPlaneSemanticArgument(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: { readonly point: string; readonly plane: string },
  plan: RenderPlan,
) {
  return finalizePresentation(
    renderDistanceSolution(snapshot, proof, rules, { kind: 'distance-point-plane', ...question }, plan),
    proof,
    snapshot,
  );
}
