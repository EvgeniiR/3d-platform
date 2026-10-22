import { constructionSchedule } from '../planning/constructionSchedule';
/** One common competition with original source authority and an exact whole-solid measure root. */
import { RAD_ZERO, radEq } from '../../math/rad';
import { compete, ordinaryRenderPlan, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import { canonicalSurfaceTerms, factKey, immutable, stableKey } from '../claim/identity';
import type { Claim, GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { nativeMeasurePoints } from '../measures/recipes';
import { focusRules } from '../planning/focus';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { SolidMeasureRenderingLimit } from '../templates/solidMeasures';
import type { Solution, SolveInput } from '../types';
import { prepareSolid } from './prepare';
import { SOLID_RULES } from './registry';
import { createSolidRenderPolicy } from './renderPolicy';
import { renderSolidSolution } from './templates';
import type { PreparedSolidTask, SolidKind, SolidPreparation, SolidQuestion, SolidValue } from './types';

export interface SolidSolveOptions {
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export type SolidOutcome = (
  | Exclude<SolidPreparation, PreparedSolidTask>
  | Exclude<CompetitionResult<SolidValue>, { status: 'proved' }>
  | (CompetitionCertificate<SolidValue> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly solution: Solution;
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<SolidValue> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
      readonly renderingLimit?: {
        readonly code: 'solid-measure-rendering-limit';
        readonly rule: string;
        readonly detail: string;
        readonly requiredRows: number;
        readonly summands: number;
      };
    })
) & { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] };

export function solidGoal(question: SolidQuestion) {
  const target = immutable(question),
    key = factKey(
      target.kind === 'solid-volume'
        ? { kind: 'solid-volume-sq', vertices: target.vertices, value: RAD_ZERO }
        : { kind: 'solid-surface-area', vertices: target.vertices, terms: [] },
    );
  return (claim: Claim): claim is Extract<Claim, { kind: 'solid-volume-sq' | 'solid-surface-area' }> =>
    target.target === 'figure' &&
    (target.kind === 'solid-volume'
      ? claim.kind === 'solid-volume-sq' && factKey({ ...claim, value: RAD_ZERO }) === key
      : claim.kind === 'solid-surface-area' && factKey({ ...claim, terms: [] }) === key);
}
function exactNativeTarget(snapshot: ProofSnapshot, question: SolidQuestion): boolean {
  const figure = snapshot.figure;
  if (!figure || !FIGURE_AUTHORITY.validate(snapshot)) return false;
  const native = nativeMeasurePoints(figure);
  return (
    (question.kind === 'solid-volume' || question.kind === 'solid-surface-area') &&
    question.target === 'figure' &&
    new Set(question.vertices).size === native.length &&
    question.vertices.length === native.length &&
    native.every((id) => question.vertices.includes(id))
  );
}
export function solidGoalPolicy(snapshot: ProofSnapshot, question: SolidQuestion): GoalProofPolicy {
  const target = immutable(question),
    goal = solidGoal(target),
    id = snapshot.id;
  return Object.freeze({
    id: `solid-root:${stableKey({ id, target })}`,
    accept(candidate, proof) {
      const root = proof.applications.find((app) => app.id === proof.root.app),
        claim = root?.outputs[proof.root.output];
      return (
        candidate.id === id &&
        proof.snapshot === id &&
        root?.snapshot === id &&
        exactNativeTarget(candidate, target) &&
        !!claim &&
        goal(claim) &&
        (proof.context.method === 'synthetic' || (target.kind === 'solid-volume' && proof.context.method === 'volume'))
      );
    },
  } satisfies GoalProofPolicy);
}
export function solveSolid(kind: SolidKind, input: SolveInput, options: SolidSolveOptions = {}): SolidOutcome {
  const task = prepareSolid(kind, input);
  return task.status === 'ready' ? solvePreparedSolid(task, options) : task;
}
export function solvePreparedSolid(task: PreparedSolidTask, options: SolidSolveOptions = {}): SolidOutcome {
  if (task.context.method !== 'synthetic' && !(task.question.kind === 'solid-volume' && task.context.method === 'volume'))
    return { status: 'outside-framework', reason: 'method' };
  if (
    !task.plans.length ||
    new Set(task.plans.map((p) => p.recipe.id)).size !== task.plans.length ||
    task.plans.some(({ snapshot }) => !exactNativeTarget(snapshot, task.question))
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const registry = options.rules ?? SOLID_RULES,
    goal = solidGoal(task.question),
    policy = createSolidRenderPolicy(task.plans.map((p) => p.snapshot));
  const searched = compete<SolidValue>({
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      ...(task.question.kind === 'solid-volume' ? { requiredChapters: ['volumes' as const] } : {}),
      ...constructionSchedule(recipe),
      snapshot,
      rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds),
      goal,
      goalPolicy: solidGoalPolicy(snapshot, task.question),
    })),
    teaching: { domain: task.question.kind },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry,
    renderPolicy: policy,
    limits: { ...options.limits, auxiliaries: Math.min(options.limits?.auxiliaries ?? 3, 3) },
    readValue: (_plan, claim) =>
      !goal(claim) ? null : claim.kind === 'solid-volume-sq' ? { squared: claim.value } : { terms: canonicalSurfaceTerms(claim.terms)! },
    equalValues: (a, b) =>
      'squared' in a && 'squared' in b
        ? radEq(a.squared, b.squared)
        : 'terms' in a && 'terms' in b && stableKey(canonicalSurfaceTerms(a.terms)) === stableKey(canonicalSurfaceTerms(b.terms)),
    finalize: (plan, proof, renderPlan) =>
      finalizePresentation(
        renderSolidSolution(plan.snapshot, proof, registry, task.question, policy, ordinaryRenderPlan(renderPlan)),
        proof,
        plan.snapshot,
      ),
    gaps: presentationGaps,
  });
  const found = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (found.status !== 'proved') return found;
  try {
    const result = found.finalized as Finalized<ReturnType<typeof renderSolidSolution>>;
    return {
      ...found,
      finish: 'semantic-proof',
      solution: result.solution,
      rendered: result.rendered,
      derivation: result.derivation,
      proofBlocks: result.plan.blocks.length,
      visibleSteps: result.solution.steps.length,
    };
  } catch (error) {
    return {
      ...found,
      status: 'render-error',
      reason: 'presentation',
      error: error instanceof Error ? error.message : String(error),
      ...(error instanceof SolidMeasureRenderingLimit
        ? {
            renderingLimit: {
              code: error.code,
              rule: error.rule,
              detail: error.detail,
              requiredRows: error.requiredRows,
              summands: error.summands,
            },
          }
        : {}),
    };
  }
}
