/** The same current family publisher serves competition and selected-argument reconstruction. */
import { finalizePresentation } from '../claim/presentationFinalize';
import type { RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { renderDistanceSolution } from '../templates/distanceMath';
import type { PreparedPointPlane } from './prepare';
import { renderPointPlaneSolution } from './templates';
export function publishPointPlaneArgument(prepared: PreparedPointPlane, proof: ReplayedProof, rules: RuleRegistry, plan: RenderPlan) {
  const rendered = prepared.recipe
    ? renderDistanceSolution(
        prepared.snapshot,
        proof,
        rules,
        { kind: 'distance-point-plane', point: prepared.roles.target, plane: prepared.roles.targetPlane },
        plan,
      )
    : renderPointPlaneSolution(prepared.snapshot, proof, rules, prepared.roles, plan);
  return finalizePresentation(rendered, proof, prepared.snapshot);
}
