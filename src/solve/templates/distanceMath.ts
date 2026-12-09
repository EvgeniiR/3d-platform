import { tr } from '../../i18n/messages';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeReference } from '../claim/planes';
import { buildRenderPlan } from '../claim/render';
import { SCHOOL_RENDER_POLICY } from '../claim/schoolRenderPolicy';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import type { DistanceQuestion } from '../planning/distanceTypes';
import { type Solution } from '../types';
export const DISTANCE_RENDER_POLICY = SCHOOL_RENDER_POLICY;
export function renderDistanceSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: DistanceQuestion,
  suppliedPlan?: RenderPlan,
  { compactCentreSection = true }: { readonly compactCentreSection?: boolean } = {},
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  const matching =
    question.kind === 'distance-point-line'
      ? root?.kind === 'distance-to-line-sq' &&
        root.point === question.point &&
        stableKey(canonicalLine(root.line)) === stableKey(canonicalLine(question.line))
      : root?.kind === 'distance-sq' && root.point === question.point && root.plane === question.plane;
  if (!matching || (root?.kind !== 'distance-sq' && root?.kind !== 'distance-to-line-sq'))
    throw new Error('Distance template root does not match its semantic question');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: DISTANCE_RENDER_POLICY });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan, {}, false, undefined, undefined, compactCentreSection);
  const point = displayName(rendered.names[question.point]);
  const carrier = question.kind === 'distance-point-line' ? question.line : planeReference(snapshot.planes[question.plane]).refs;
  const label = carrier.map((id) => displayName(rendered.names[id])).join('');
  const solution: Solution = {
    method: proof.context.method,
    question:
      question.kind === 'distance-point-line'
        ? tr('Расстояние от точки {{0}} до прямой {{1}}', [point, label])
        : tr('Расстояние от {{0}} до плоскости ({{1}})', [point, label]),
    steps: [...rendered.steps],
    answerTex: `d = ${lengthAnswer(rootValue(root.value))}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
