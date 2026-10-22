/** One bounded competition with original body authority and a request-bound semantic root. */
import { radEq } from '../../math/rad';
import { compete, ordinaryRenderPlan, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import type { Solution } from '../types';
import { partConfiguration, partSourceAuthority } from './authority';
import { preparePartVolume } from './prepare';
import { PART_RULES } from './registry';
import { createPartRenderPolicy } from './renderPolicy';
import { renderPartSolution } from './templates';
import { requestedPartValue } from './value';
import {
  type PartKind,
  type PartPreparation,
  type PartQuestion,
  type PartSolveInput,
  type PartValue,
  type PreparedPartTask,
} from './types';
export { requestedPartValue } from './value';

export interface PartSolveOptions {
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export type PartOutcome = (
  | Exclude<PartPreparation, PreparedPartTask>
  | Exclude<CompetitionResult<PartValue>, { status: 'proved' }>
  | (CompetitionCertificate<PartValue> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly solution: Solution;
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<PartValue> & { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string })
) & { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] };

export function partGoalPolicy(snapshot: ProofSnapshot, question: PartQuestion): GoalProofPolicy {
  const target = immutable(question),
    id = snapshot.id;
  return Object.freeze<GoalProofPolicy>({
    id: `parts-root:${stableKey({ id, target })}`,
    accept(candidate, proof) {
      if (candidate.id !== id || proof.snapshot !== id || proof.context.method !== 'synthetic') return false;
      const configuration = partConfiguration(candidate, target),
        root = proof.applications.find((app) => app.id === proof.root.app),
        claim = root?.outputs[proof.root.output];
      if (
        !configuration ||
        !root ||
        root.snapshot !== id ||
        !claim ||
        proof.root.fact !== factKey(claim) ||
        !requestedPartValue(target, claim)
      )
        return false;
      // The requested claim carries body membership and ordered operands. Every volume rule
      // checks its own independent dimensions or partition premises during replay; a second
      // root-rule or partition-script whitelist would reject alternative valid arguments.
      return true;
    },
  });
}
const SURFACE_GOALS = 24;
export function solvePartVolume(kind: PartKind, input: PartSolveInput, options: PartSolveOptions = {}): PartOutcome {
  const task = preparePartVolume(kind, input);
  return task.status === 'ready' ? solvePreparedPartVolume(task, options) : task;
}
export function solvePreparedPartVolume(task: PreparedPartTask, options: PartSolveOptions = {}): PartOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (
    !task.plans.length ||
    new Set(task.plans.map((plan) => plan.recipe.id)).size !== task.plans.length ||
    task.plans.some(
      ({ snapshot, recipe }) =>
        !partConfiguration(snapshot, task.question) || recipe.demands.some((demand) => !recipe.ruleIds.includes(demand.binding.kind)),
    )
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const registry = options.rules ?? PART_RULES,
    policy = createPartRenderPolicy(task.plans.map((plan) => plan.snapshot));
  const searched = compete<PartValue>({
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      ...(task.question.kind === 'solid-surface-area' || task.question.kind === 'polyhedron-kind'
        ? {}
        : { requiredChapters: ['volumes' as const] }),
      snapshot,
      rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds),
      goal: (claim) => requestedPartValue(task.question, claim) !== null,
      goalPolicy: partGoalPolicy(snapshot, task.question),
    })),
    teaching: { domain: 'selected-volume' },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: partSourceAuthority(task.question),
    registry,
    renderPolicy: policy,
    limits: {
      ...options.limits,
      auxiliaries: Math.min(options.limits?.auxiliaries ?? 3, 3),
      goalCorners: 0,
      // A face sum has many equal-valued derivations of its lengths; the first few rank by cost, all would be printed.
      ...(task.question.kind === 'solid-surface-area' ? { goals: Math.min(options.limits?.goals ?? SURFACE_GOALS, SURFACE_GOALS) } : {}),
    },
    readValue: (_plan, claim) => requestedPartValue(task.question, claim),
    equalValues: (a, b) =>
      'squared' in a && 'squared' in b
        ? radEq(a.squared, b.squared)
        : 'ratio' in a && 'ratio' in b
          ? radEq(a.ratio, b.ratio)
          : 'terms' in a && 'terms' in b
            ? stableKey(a.terms) === stableKey(b.terms)
            : 'family' in a && 'family' in b && a.family === b.family && a.n === b.n,
    finalize: (plan, proof, renderPlan) =>
      finalizePresentation(
        renderPartSolution(plan.snapshot, proof, registry, task.question, policy, ordinaryRenderPlan(renderPlan)),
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
    const result = found.finalized as Finalized<ReturnType<typeof renderPartSolution>>;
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
    return { ...found, status: 'render-error', reason: 'presentation', error: error instanceof Error ? error.message : String(error) };
  }
}
