/** One common bounded competition; presentation failure retains the independently checked certificate. */
import { solveOrdinaryFamily } from '../claim/ordinaryFamily';
import { type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type PresentationRecord } from '../claim/presentationFinalize';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { preparePosition } from './prepare';
import { positionRenderPolicy } from './renderPolicy';
import { renderPositionSolution } from './templates';
import {
  requestedPosition,
  type PositionConclusion,
  type PositionKind,
  type PositionPreparation,
  type PositionQuestion,
  type PreparedPositionTask,
} from './types';

interface PositionSolveOptions {
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export type PositionOutcome = (
  | Exclude<PositionPreparation, PreparedPositionTask>
  | Exclude<CompetitionResult<PositionConclusion>, { status: 'proved' }>
  | (CompetitionCertificate<PositionConclusion> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly rendered: RenderedProof;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
      readonly derivation: PresentationRecord;
    })
  | (CompetitionCertificate<PositionConclusion> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
    })
) & { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] };

export function positionGoalPolicy(snapshot: ProofSnapshot, question: PositionQuestion): GoalProofPolicy {
  const target = immutable(question),
    snapshotId = snapshot.id;
  return Object.freeze({
    id: `position-method:${stableKey([snapshotId, target])}`,
    accept(candidateSnapshot, proof) {
      if (candidateSnapshot.id !== snapshotId || proof.snapshot !== snapshotId || proof.context.method !== 'synthetic') return false;
      const root = proof.applications.find((app) => app.id === proof.root.app),
        claim = root?.outputs[proof.root.output];
      return !!claim && factKey(claim) === proof.root.fact && requestedPosition(target, claim) !== null;
    },
  } as GoalProofPolicy);
}
export function solvePreparedPosition(task: PreparedPositionTask, options: PositionSolveOptions): PositionOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  const searched = solveOrdinaryFamily<PositionConclusion>({
    task: { source: task.source, context: task.context, goal: task.goal, goals: task.goals, owner: 'ordinary.position.v1' },
    rules: options.rules,
    authority: FIGURE_AUTHORITY,
    goalPolicy: (snapshot) => positionGoalPolicy(snapshot, task.question),
    renderPolicy: positionRenderPolicy,
    readValue: (claim) => requestedPosition(task.question, claim),
    equalValues: (a, b) => factKey(a) === factKey(b),
    limits: options.limits,
    candidateBudget: options.candidateBudget,
    teaching: { domain: 'position' },
    stableChecks: options.rules
      .filter((rule) =>
        [
          'source.admit',
          'definition.box',
          'definition.prism',
          'definition.regular-base',
          'definition.general-base',
          'definition.general-extrusion',
          'position.native-outside',
        ].includes(rule.id),
      )
      .map((rule) => rule.check),
    finalize: (snapshot, proof, renderPlan) =>
      finalizePresentation(renderPositionSolution(snapshot, proof, options.rules, task.question, renderPlan), proof, snapshot),
    gaps: presentationGaps,
  });
  const result = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered, derivation } = result.finalized as ReturnType<typeof renderPositionSolution> & {
      derivation: PresentationRecord;
    };
    return {
      ...result,
      finish: 'semantic-proof',
      rendered,
      solution,
      derivation,
      renderPlan: plan,
      proofBlocks: plan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error) };
  }
}
export function solvePosition(kind: PositionKind, input: SolveInput, options: PositionSolveOptions): PositionOutcome {
  const prepared = preparePosition(kind, input);
  return prepared.status === 'ready' ? solvePreparedPosition(prepared, options) : prepared;
}
