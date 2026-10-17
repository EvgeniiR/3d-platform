/** One common bounded competition; presentation failure retains the independently checked certificate. */
import { compete, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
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
}
export type PositionOutcome =
  | Exclude<PositionPreparation, PreparedPositionTask>
  | Exclude<CompetitionResult<PositionConclusion>, { status: 'proved' }>
  | (CompetitionCertificate<PositionConclusion> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly rendered: RenderedProof;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<PositionConclusion> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
    });

export function positionGoalPolicy(snapshot: ProofSnapshot, question: PositionQuestion): GoalProofPolicy {
  const target = immutable(question),
    snapshotId = snapshot.id;
  const rootRule =
    target.kind === 'prove-segments-concurrent'
      ? 'position.concurrent'
      : target.kind === 'prove-line-plane-parallel'
        ? 'position.parallel-line-plane'
        : target.kind === 'prove-planes-parallel'
          ? 'position.parallel-planes'
          : target.kind === 'prove-lines-skew'
            ? 'position.skew'
            : target.kind === 'lines-position'
              ? null
              : 'position.parallel-lines';
  return Object.freeze({
    id: `position-method:${stableKey([snapshotId, target])}`,
    accept(candidateSnapshot, proof) {
      if (candidateSnapshot.id !== snapshotId || proof.snapshot !== snapshotId || proof.context.method !== 'synthetic') return false;
      const root = proof.applications.find((app) => app.id === proof.root.app),
        claim = root?.outputs[proof.root.output];
      return (
        (rootRule
          ? root?.rule === rootRule
          : ['position.parallel-lines', 'position.skew', 'position.intersection'].includes(root?.rule ?? '')) &&
        !!claim &&
        factKey(claim) === proof.root.fact &&
        requestedPosition(target, claim) !== null &&
        (['position.intersection', 'position.concurrent'].includes(root?.rule ?? '') ||
          proof.applications.some((app) => app.rule === 'position.native-outside'))
      );
    },
  } as GoalProofPolicy);
}
export function solvePreparedPosition(task: PreparedPositionTask, options: PositionSolveOptions): PositionOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (
    task.plans.some(
      ({ recipe, snapshot }) =>
        ![
          'position.native-lines',
          'position.native-line-plane',
          'position.native-planes',
          'position.division-skew',
          'position.division-parallel',
          'position.crossing-diagonals',
          'position.tetrahedron-bimedians',
        ].includes(recipe.id) ||
        recipe.argument !== 'geometry' ||
        recipe.auxiliaryAllowance !== undefined ||
        Object.keys(recipe.auxiliaries).length >
          (['position.crossing-diagonals', 'position.tetrahedron-bimedians'].includes(recipe.id) ? 1 : 0) ||
        Object.entries(snapshot.points).some(
          ([id, p]) =>
            p.origin === 'auxiliary' &&
            (!['position.crossing-diagonals', 'position.tetrahedron-bimedians'].includes(recipe.id) ||
              p.definition.kind !== 'midpoint' ||
              !recipe.auxiliaries[id]),
        ),
    )
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const result = compete<PositionConclusion>({
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      snapshot,
      rules: focusRules(snapshot, recipe.demands, options.rules, recipe.ruleIds),
      goal: (claim) => requestedPosition(task.question, claim) !== null,
      goalPolicy: positionGoalPolicy(snapshot, task.question),
    })),
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: options.rules,
    renderPolicy: positionRenderPolicy(task.plans[0]?.snapshot),
    limits: options.limits,
    readValue: (_plan, claim) => requestedPosition(task.question, claim),
    equalValues: (a, b) => factKey(a) === factKey(b),
  });
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered } = renderPositionSolution(
      result.snapshot,
      result.proof,
      options.rules,
      task.question,
      result.renderPlan,
    );
    return {
      ...result,
      finish: 'semantic-proof',
      rendered,
      solution,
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
