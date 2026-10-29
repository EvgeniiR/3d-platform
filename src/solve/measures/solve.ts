/** Measure consumers supply a source, a goal and a publisher to the common retained theorem runtime. */
import { RAD_ZERO, radEq } from '../../math/rad';
import { factKey, immutable, stableKey } from '../claim/identity';
import { ordinaryRenderPlan, type CompetitionCertificate, type CompetitionRequest, type CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import { solveOrdinaryFamily } from '../claim/ordinaryFamily';
import type { Claim, ClaimPattern, GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { createMeasureRenderPolicy, MEASURE_RENDER_POLICY } from './renderPolicy';
import { renderMeasureSolution } from './templates';
import type { MeasureKind, MeasurePreparation, MeasureQuestion, MeasureValue, PreparedMeasureTask } from './types';

export const MEASURE_ARGUMENT_OWNER = 'ordinary.measure.v1';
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
export function measureGoalPattern(question: MeasureQuestion): ClaimPattern {
  return question.kind === 'segment-ratio'
    ? { kind: 'length-ratio-sq', numerator: question.numerator, denominator: question.denominator }
    : question.kind === 'segment-length'
      ? { kind: 'length-sq', segment: question.segment }
      : question.kind === 'triangle-area'
        ? { kind: 'triangle-area-sq', triangle: question.triangle }
        : { kind: 'tetra-volume-sq', tetra: question.tetra };
}
export function measureGoal(question: MeasureQuestion) {
  const identity = factKey({ ...measureGoalPattern(question), value: RAD_ZERO } as Claim);
  return (claim: Claim): claim is Extract<Claim, { kind: 'length-ratio-sq' | 'length-sq' | 'triangle-area-sq' | 'tetra-volume-sq' }> =>
    (claim.kind === 'length-ratio-sq' ||
      claim.kind === 'length-sq' ||
      claim.kind === 'triangle-area-sq' ||
      claim.kind === 'tetra-volume-sq') &&
    factKey({ ...claim, value: RAD_ZERO }) === identity;
}
/** This policy reads the actual replayed target; neither a recipe nor its discovery history grants authority. */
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
  if (!task.source) return { status: 'invalid-input', reason: 'definitions' };
  const rules = options.rules ?? MEASURE_RULES,
    goal = measureGoal(task.question);
  const searched = solveOrdinaryFamily<MeasureValue>({
    task: { source: task.source, context: task.context, goal: measureGoalPattern(task.question), owner: MEASURE_ARGUMENT_OWNER },
    rules,
    authority: FIGURE_AUTHORITY,
    goalPolicy: (snapshot) => measureGoalPolicy(snapshot, task.question),
    renderPolicy: (snapshot) => createMeasureRenderPolicy(snapshot, rules),
    finalize: (snapshot, proof, plan) =>
      finalizePresentation(renderMeasureSolution(snapshot, proof, rules, task.question, plan), proof, snapshot),
    readValue: (claim) => (goal(claim) ? { squared: claim.value } : null),
    equalValues: (a, b) => radEq(a.squared, b.squared),
    gaps: presentationGaps,
    limits: options.limits,
    candidateBudget: options.candidateBudget,
    teaching: { domain: task.question.kind },
  });
  return finishMeasureCompetition(task, searched);
}

/** A source-only request remains available to bounded competition clients; it contains no prepared proof language. */
export function createMeasureCompetitionRequest(
  task: PreparedMeasureTask,
  options: MeasureSolveOptions = {},
): CompetitionRequest<MeasureValue> {
  if (!task.source) throw Error('Measure competition requires an authenticated source');
  const snapshot = task.source,
    registry = options.rules ?? MEASURE_RULES,
    goal = measureGoal(task.question);
  return {
    plans: [
      {
        id: MEASURE_ARGUMENT_OWNER,
        snapshot,
        rules: registry,
        goal,
        goalPolicy: measureGoalPolicy(snapshot, task.question),
        renderPolicy: createMeasureRenderPolicy(snapshot, registry),
        adoptSnapshot: (adopted) => ({
          goalPolicy: measureGoalPolicy(adopted, task.question),
          renderPolicy: createMeasureRenderPolicy(adopted, registry),
        }),
      },
    ],
    teaching: { domain: task.question.kind },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry,
    renderPolicy: MEASURE_RENDER_POLICY,
    limits: options.limits,
    readValue: (_plan, claim) => (goal(claim) ? { squared: claim.value } : null),
    equalValues: (a, b) => radEq(a.squared, b.squared),
    finalize: (plan, proof, rendering) =>
      finalizePresentation(
        renderMeasureSolution(plan.snapshot, proof, registry, task.question, ordinaryRenderPlan(rendering)),
        proof,
        plan.snapshot,
      ),
    gaps: presentationGaps,
  };
}
export function finishMeasureCompetition(task: PreparedMeasureTask, searched: CompetitionResult<MeasureValue>): MeasureOutcome {
  const found = { ...searched, generation: task.generation };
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
