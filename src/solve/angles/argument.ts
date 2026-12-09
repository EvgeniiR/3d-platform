/** The goal and publication of an angle proof are shared by search and reconstruction. */
import { finalizePresentation } from '../claim/presentationFinalize';
import type { ProofContext, ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { hasLiftedSideDiagonals, PARALLEL_TRANSLATION_RULES } from '../rules/parallelTranslations';
import { angleMethodPolicy } from './methodPolicy';
import { ANGLE_RULES } from './registry';
import { createAngleRenderPolicy, renderAngleSolution } from './templates';
import type { AngleQuestion } from './types';

const LIFTED_SIDE_ANGLE_RULES: RuleRegistry = Object.freeze([...ANGLE_RULES, ...PARALLEL_TRANSLATION_RULES]);

export function angleArgument(
  question: AngleQuestion,
  method: ProofContext['method'],
  source: ProofSnapshot,
  requestedRules: RuleRegistry = ANGLE_RULES,
) {
  const target = question.target;
  const rules =
    requestedRules === ANGLE_RULES && target.kind === 'lines' && hasLiftedSideDiagonals(source, target.first, target.second)
      ? LIFTED_SIDE_ANGLE_RULES
      : requestedRules;
  return {
    goal: { kind: 'angle' as const, target },
    rules,
    authority: FIGURE_AUTHORITY,
    goalPolicy: (snapshot: ProofSnapshot) => angleMethodPolicy(snapshot, question, method === 'volume' ? 'volume' : 'geometry'),
    renderPolicy: (snapshot: ProofSnapshot) => createAngleRenderPolicy(snapshot, rules, question),
    finalize: (snapshot: ProofSnapshot, proof: ReplayedProof, plan: RenderPlan) =>
      finalizePresentation(renderAngleSolution(snapshot, proof, rules, question, plan), proof, snapshot),
  };
}
