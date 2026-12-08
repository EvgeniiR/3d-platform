/** Section formatting consumes the same checked mathematical assertions as every school family. */
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { Cycle, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { sectionRenderingFromProof, sectionRenderRoot } from './sectionRendering';
import type { SectionBoundaryProposal } from './types';

export function renderSectionSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  frame: Pick<SectionBoundaryProposal, 'question' | 'cycle'>,
  policy: RenderPolicy,
  suppliedPlan?: RenderPlan,
  fixedNames: Readonly<Record<string, string>> = {},
  sectionOrder?: Cycle,
) {
  sectionRenderRoot(proof, frame);
  const original = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, original, fixedNames, false, undefined, sectionOrder);
  return sectionRenderingFromProof(snapshot, proof, frame, plan, rendered);
}
