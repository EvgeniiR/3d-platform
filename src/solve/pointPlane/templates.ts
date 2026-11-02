import { tr } from '../../i18n/messages';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { buildRenderPlan } from '../claim/render';
import { SCHOOL_RENDER_POLICY } from '../claim/schoolRenderPolicy';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import type { Solution } from '../types';
import type { PointPlaneRoles } from './prepare';
export const POINT_PLANE_RENDER_POLICY = SCHOOL_RENDER_POLICY;
export function renderPointPlaneSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  roles: PointPlaneRoles,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || root.kind !== 'distance-sq' || root.point !== roles.target || root.plane !== roles.targetPlane)
    throw new Error('Point-plane template root does not match its semantic goal');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: POINT_PLANE_RENDER_POLICY });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan);
  const carrier = snapshot.planes[roles.targetPlane];
  if (!('triple' in carrier)) throw new Error('Point-plane template requires a through-points plane');
  const written = (carrier.displayOrder ?? carrier.triple).map((id) => displayName(rendered.names[id])).join('');
  const solution: Solution = {
    method: proof.context.method,
    question: tr('Расстояние от {{0}} до плоскости ({{1}})', [displayName(rendered.names[roles.target]), written]),
    steps: [...rendered.steps],
    answerTex: `d = ${lengthAnswer(rootValue(root.value))}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
