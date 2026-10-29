/** Perpendicularity consumes one source-bound ordinary theorem language. */
import { solveOrdinaryFamily } from '../claim/ordinaryFamily';
import type { CompetitionCertificate, CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type PresentationRecord } from '../claim/presentationFinalize';
import { factKey, hasSnapshotIdentity, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution } from '../types';
import { PERPENDICULAR_RENDER_POLICY } from './renderPolicy';
import { renderPerpendicularSolution } from './templates';
import {
  requestedPerpendicular,
  type PerpendicularConclusion,
  type PerpendicularPreparation,
  type PerpendicularQuestion,
  type PreparedPerpendicularTask,
} from './types';

export type PerpendicularOutcome = { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] } & (
  | Exclude<PerpendicularPreparation, PreparedPerpendicularTask>
  | Exclude<CompetitionResult<PerpendicularConclusion>, { status: 'proved' }>
  | (CompetitionCertificate<PerpendicularConclusion> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<PerpendicularConclusion> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
    })
);

/** A checked school proof establishes the requested relation under the retained source authority. */
export function perpendicularGoalPolicy(snapshot: ProofSnapshot, question: PerpendicularQuestion): GoalProofPolicy {
  const target = immutable(question),
    snapshotId = snapshot.id;
  return Object.freeze<GoalProofPolicy>({
    id: `perpendicular-method:${stableKey([snapshotId, target])}`,
    accept(candidateSnapshot, proof) {
      if (
        candidateSnapshot.id !== snapshotId ||
        !hasSnapshotIdentity(candidateSnapshot) ||
        proof.snapshot !== snapshotId ||
        proof.context.method !== 'synthetic' ||
        proof.context.allowBeyondSyllabus !== false ||
        !FIGURE_AUTHORITY.validate(candidateSnapshot)
      )
        return false;
      const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
      if (!root || factKey(root) !== proof.root.fact || !requestedPerpendicular(target, root)) return false;
      return proof.applications.every(
        (app) =>
          app.snapshot === snapshotId &&
          !app.rule.startsWith('volume.') &&
          app.rule !== 'distance.from-volume' &&
          app.introduces.every((id) => candidateSnapshot.points[id]?.origin === 'auxiliary'),
      );
    },
  });
}

export function solvePreparedPerpendicular(
  task: PreparedPerpendicularTask,
  options: { rules: RuleRegistry; limits?: Partial<SearchLimits>; candidateBudget?: number },
): PerpendicularOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  const searched = solveOrdinaryFamily<PerpendicularConclusion>({
    task: { source: task.source, context: task.context, goal: task.goal, owner: 'ordinary.perpendicular.v1' },
    rules: options.rules,
    authority: FIGURE_AUTHORITY,
    goalPolicy: (snapshot) => perpendicularGoalPolicy(snapshot, task.question),
    renderPolicy: () => PERPENDICULAR_RENDER_POLICY,
    readValue: (claim) => requestedPerpendicular(task.question, claim),
    equalValues: (a, b) => factKey(a) === factKey(b),
    limits: options.limits,
    candidateBudget: options.candidateBudget,
    teaching: { domain: 'perpendicular' },
    stableChecks: options.rules
      .filter((rule) =>
        [
          'source.admit',
          'definition.box',
          'definition.prism',
          'definition.regular-base',
          'definition.octahedron',
          'pyramid.height-direction',
          'pyramid.stated-height',
        ].includes(rule.id),
      )
      .map((rule) => rule.check),
    finalize: (snapshot, proof, renderPlan) =>
      finalizePresentation(renderPerpendicularSolution(snapshot, proof, options.rules, task.question, renderPlan), proof, snapshot),
    gaps: presentationGaps,
  });
  const result = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered, derivation } = result.finalized as ReturnType<typeof renderPerpendicularSolution> & {
      derivation: PresentationRecord;
    };
    return {
      ...result,
      finish: 'semantic-proof',
      solution,
      rendered,
      derivation,
      renderPlan: plan,
      proofBlocks: plan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error) };
  }
}
