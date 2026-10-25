import { competeTiered } from '../planning/techniques/tiers';
import { constructionSchedule } from '../planning/constructionSchedule';
/** One bounded competition, independent replay, and an actual measure root. */
import { RAD_ZERO, radEq } from '../../math/rad';
import { factKey, immutable, stableKey } from '../claim/identity';
import { ordinaryRenderPlan, type CompetitionCertificate, type CompetitionRequest, type CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import type { Claim, GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { MEASURE_RENDER_POLICY } from './renderPolicy';
import { renderMeasureSolution } from './templates';
import type { MeasureKind, MeasurePreparation, MeasureQuestion, MeasureValue, PreparedMeasureTask } from './types';

export interface MeasureSolveOptions {
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
type Certificate = CompetitionCertificate<MeasureValue>;
export type MeasureOutcome = { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] } & (
  | Exclude<MeasurePreparation, PreparedMeasureTask>
  | Exclude<CompetitionResult<MeasureValue>, { status: 'proved' }>
  | (Certificate & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly solution: Solution;
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (Certificate & { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string })
);

export function measureGoal(question: MeasureQuestion) {
  const identity = factKey(
    question.kind === 'segment-ratio'
      ? { kind: 'length-ratio-sq', numerator: question.numerator, denominator: question.denominator, value: RAD_ZERO }
      : question.kind === 'segment-length'
        ? { kind: 'length-sq', segment: question.segment, value: RAD_ZERO }
        : question.kind === 'triangle-area'
          ? { kind: 'triangle-area-sq', triangle: question.triangle, value: RAD_ZERO }
          : { kind: 'tetra-volume-sq', tetra: question.tetra, value: RAD_ZERO },
  );
  return (claim: Claim): claim is Extract<Claim, { kind: 'length-ratio-sq' | 'length-sq' | 'triangle-area-sq' | 'tetra-volume-sq' }> =>
    (claim.kind === 'length-ratio-sq' ||
      claim.kind === 'length-sq' ||
      claim.kind === 'triangle-area-sq' ||
      claim.kind === 'tetra-volume-sq') &&
    factKey({ ...claim, value: RAD_ZERO }) === identity;
}
/** The replayed root itself measures the target; there is no borrowed distance/volume subsolver. */
export function measureGoalPolicy(snapshot: ProofSnapshot, question: MeasureQuestion): GoalProofPolicy {
  const target = immutable(question),
    goal = measureGoal(target),
    snapshotId = snapshot.id;
  return Object.freeze<GoalProofPolicy>({
    id: `measure-root:${stableKey({ snapshot: snapshotId, target })}`,
    accept(candidate, proof) {
      const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
      return candidate.id === snapshotId && !!root && goal(root);
    },
  });
}
export function solveMeasure(kind: MeasureKind, input: SolveInput, options: MeasureSolveOptions = {}): MeasureOutcome {
  const task = prepareMeasure(kind, input);
  return task.status === 'ready' ? solvePreparedMeasure(task, options) : task;
}
export function solvePreparedMeasure(task: PreparedMeasureTask, options: MeasureSolveOptions = {}): MeasureOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (task.plans.some(({ recipe }) => recipe.auxiliaryAllowance === 4 && recipe.argument !== 'parallel-projection-ratio'))
    return { status: 'outside-framework', reason: 'configuration' };
  return finishMeasureCompetition(task, competeTiered('measures', createMeasureCompetitionRequest(task, options)));
}

/** The ordinary measure request is shared by explicitly constrained exploration providers. */
export function createMeasureCompetitionRequest(
  task: PreparedMeasureTask,
  options: MeasureSolveOptions = {},
): CompetitionRequest<MeasureValue> {
  const registry = options.rules ?? MEASURE_RULES,
    goal = measureGoal(task.question);
  return {
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      ...(recipe.auxiliaryAllowance === 4 ? { auxiliaryAllowance: 4 as const } : {}),
      ...constructionSchedule(recipe),
      snapshot,
      rules: focusRules(
        snapshot,
        recipe.demands,
        registry,
        recipe.ruleIds,
        recipe.argument === 'parallel-projection-ratio' ? { finiteOnly: true } : {},
      ),
      goal,
      goalPolicy: measureGoalPolicy(snapshot, task.question),
    })),
    teaching: { domain: task.question.kind },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry,
    renderPolicy: MEASURE_RENDER_POLICY,
    limits: options.limits,
    readValue: (_plan, claim) => (goal(claim) ? { squared: claim.value } : null),
    equalValues: (a, b) => radEq(a.squared, b.squared),
    finalize: (plan, proof, renderPlan) =>
      finalizePresentation(
        renderMeasureSolution(plan.snapshot, proof, registry, task.question, ordinaryRenderPlan(renderPlan)),
        proof,
        plan.snapshot,
      ),
    gaps: presentationGaps,
  };
}

/** Preserve the one ordinary result assembly after shared competition replay and finalization. */
export function finishMeasureCompetition(task: PreparedMeasureTask, searched: CompetitionResult<MeasureValue>): MeasureOutcome {
  const found = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (found.status !== 'proved') return found;
  try {
    const rendered = found.finalized as Finalized<ReturnType<typeof renderMeasureSolution>>;
    return {
      ...found,
      finish: 'semantic-proof',
      solution: rendered.solution,
      rendered: rendered.rendered,
      derivation: rendered.derivation,
      proofBlocks: rendered.plan.blocks.length,
      visibleSteps: rendered.solution.steps.length,
    };
  } catch (error) {
    return { ...found, status: 'render-error', reason: 'presentation', error: error instanceof Error ? error.message : String(error) };
  }
}
