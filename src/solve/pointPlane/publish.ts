/** The same current family publisher serves competition and selected-argument reconstruction. */
import { finalizePresentation } from '../claim/presentationFinalize';
import { pyramidCentreSection } from '../claim/pyramidMedianSection';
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
  const render = (compactCentreSection = true) =>
    finalizePresentation(
      renderDistanceSolution(snapshot, proof, rules, { kind: 'distance-point-plane', ...question }, plan, { compactCentreSection }),
      proof,
      snapshot,
    );
  if (!pyramidCentreSection(proof)) return render();
  try {
    const compact = render();
    if (!compact.derivation.gaps.length) return compact;
  } catch {
    // The independently checked original paragraph packing remains available for this argument.
  }
  return render(false);
}
