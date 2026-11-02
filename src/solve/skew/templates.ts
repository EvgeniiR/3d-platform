import { renderSemanticProof } from '../claim/semanticPublication';
/** Skew presentation composes checked mathematical fragments for both distance families. */
import { tr } from '../../i18n/messages';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import type { LineRef, ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import type { Solution } from '../types';
import type { SkewQuestion } from './types';

import { SKEW_RENDER_POLICY } from './renderPolicy';

/** Raw semantic output; callers at the production boundary apply question, views and scale once. */
export function renderSkewSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: SkewQuestion,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (root?.kind !== 'distance-between-lines-sq' || factKey(root) !== factKey({ ...root, first: question.first, second: question.second }))
    throw new Error('Skew template root does not match its original semantic question');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: SKEW_RENDER_POLICY });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan);
  const label = (line: LineRef) => line.map((id) => displayName(rendered.names[id])).join('');
  const solution: Solution = {
    method: proof.context.method,
    question: tr('Расстояние между прямыми {{0}} и {{1}}', [label(question.first), label(question.second)]),
    steps: [...rendered.steps],
    answerTex: `d = ${lengthAnswer(rootValue(root.value))}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
