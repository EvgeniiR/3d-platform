import { canonicalLine, factKey, immutable, stableKey } from '../claim/identity';
import { finalizePresentation } from '../claim/presentationFinalize';
import type { Claim, GoalProofPolicy, ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { pointLineGoal, type PointLineQuestion } from './prepare';
import { POINT_LINE_RULES } from './registry';
import { POINT_LINE_RENDER_POLICY } from './renderPolicy';
import { renderPointLineSolution } from './templates';

export function pointLineRequestedValue(question: PointLineQuestion, claim: Claim) {
  return claim.kind === 'distance-to-line-sq' &&
    claim.point === question.point &&
    stableKey(canonicalLine(claim.line)) === stableKey(canonicalLine(question.line))
    ? claim.value
    : null;
}

/** The same target-specific audit is used in search and the independent public replay. */
export function pointLineGoalPolicy(snapshot: ProofSnapshot, question: PointLineQuestion): GoalProofPolicy {
  const target = immutable(question),
    snapshotId = snapshot.id;
  return Object.freeze<GoalProofPolicy>({
    id: `point-line-method:${stableKey({ snapshot: snapshotId, target })}`,
    accept(candidateSnapshot, proof) {
      if (candidateSnapshot.id !== snapshotId || proof.snapshot !== snapshotId || proof.context.method !== 'synthetic') return false;
      const root = proof.applications.find((app) => app.id === proof.root.app),
        claim = root?.outputs[proof.root.output];
      return (
        !!claim &&
        factKey(claim) === proof.root.fact &&
        pointLineRequestedValue(target, claim) !== null &&
        !proof.applications.some((app) => app.rule.startsWith('volume.') || app.rule === 'distance.from-volume')
      );
    },
  });
}

export function pointLineArgument(question: PointLineQuestion, rules: RuleRegistry = POINT_LINE_RULES) {
  return {
    goal: pointLineGoal(question),
    rules,
    authority: FIGURE_AUTHORITY,
    goalPolicy: (snapshot: ProofSnapshot) => pointLineGoalPolicy(snapshot, question),
    renderPolicy: () => POINT_LINE_RENDER_POLICY,
    finalize: (snapshot: ProofSnapshot, proof: ReplayedProof, plan: RenderPlan) =>
      finalizePresentation(renderPointLineSolution(snapshot, proof, rules, question, plan), proof, snapshot),
  };
}
