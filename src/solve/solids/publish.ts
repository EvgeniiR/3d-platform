import { lengthAnswer, rootSumValue, rootValue } from '../../math/format';
/** Current whole-solid publication, shared by ordinary competition and selected arguments. */
import { finalizePresentation } from '../claim/presentationFinalize';
import type { ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { renderSolidSolution } from './templates';
import type { SolidQuestion } from './types';
export function publishSolidArgument(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: SolidQuestion,
  policy: RenderPolicy,
  plan: RenderPlan,
) {
  return finalizePresentation(renderSolidSolution(snapshot, proof, rules, question, policy, plan), proof, snapshot);
}

/** Ordinary public whole-solid answers include the same approximation as other methods. */
export function publicSolidAnswer(
  kind: 'solid-volume' | 'solid-surface-area',
  solution: import('../types').Solution,
  proof: ReplayedProof,
): import('../types').Solution {
  const root = proof.applications.find((a) => a.id === proof.root.app)?.outputs[proof.root.output];
  if (root?.kind !== 'solid-volume-sq' && root?.kind !== 'solid-surface-area') throw Error('Missing whole-solid measure root');
  const measure = root.kind === 'solid-volume-sq' ? rootValue(root.value) : rootSumValue(root.terms);
  return { ...solution, answerTex: `${kind === 'solid-volume' ? 'V' : 'S'} = ${lengthAnswer(measure)}` };
}
