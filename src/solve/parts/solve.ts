/** One bounded competition with original body authority and a request-bound semantic root. */
import { radEq } from '../../math/rad';
import { compete, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { GoalProofPolicy, ProofSnapshot, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { focusRules } from '../planning/focus';
import type { Solution } from '../types';
import { partConfiguration, partSourceAuthority } from './authority';
import { preparePartVolume } from './prepare';
import { PART_RULES } from './registry';
import { createPartRenderPolicy } from './renderPolicy';
import { planPartVolume } from './strategies';
import { renderPartSolution } from './templates';
import { requestedPartValue } from './value';
import type { PartKind, PartPreparation, PartQuestion, PartSolveInput, PartValue, PreparedPartTask } from './types';
export { requestedPartValue } from './value';

export interface PartSolveOptions {
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
}
export type PartOutcome =
  | Exclude<PartPreparation, PreparedPartTask>
  | Exclude<CompetitionResult<PartValue>, { status: 'proved' }>
  | (CompetitionCertificate<PartValue> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly solution: Solution;
      readonly rendered: RenderedProof;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<PartValue> & { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string });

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
      if (proof.applications.some((app) => app.introduces.length || !PART_RULES.some((rule) => rule.id === app.rule))) return false;
      if (target.kind === 'solid-volume-ratio' && target.numerator.id === target.denominator.id)
        return root.rule === 'volume.ratio-identity';
      if (target.kind === 'solid-volume' && configuration.roles[target.body.id] === 'whole')
        return root.rule === 'volume.selected-tetrahedron';
      const cut = configuration.cut;
      if (
        !cut ||
        !(target.kind === 'solid-volume'
          ? root.rule === 'volume.part-scale'
          : root.rule === 'volume.tetrahedron-cut' || root.rule === 'volume.partition-ratio')
      )
        return false;
      const partitionKey = factKey({ kind: 'tetrahedron-partition', tetra: configuration.tetra, cut });
      return proof.applications.some(
        (app) => app.rule === 'volume.tetrahedron-cut' && app.outputs.some((output) => factKey(output) === partitionKey),
      );
    },
  });
}
export function solvePartVolume(kind: PartKind, input: PartSolveInput, options: PartSolveOptions = {}): PartOutcome {
  const task = preparePartVolume(kind, input);
  return task.status === 'ready' ? solvePreparedPartVolume(task, options) : task;
}
export function solvePreparedPartVolume(task: PreparedPartTask, options: PartSolveOptions = {}): PartOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (
    !task.plans.length ||
    task.plans.length > 2 ||
    new Set(task.plans.map((plan) => plan.recipe.id)).size !== task.plans.length ||
    task.plans.some(
      ({ snapshot, recipe }) =>
        !partConfiguration(snapshot, task.question) ||
        recipe.demands.length > 48 ||
        Object.keys(recipe.auxiliaries).length ||
        Object.values(snapshot.points).some((point) => point.origin === 'auxiliary') ||
        !planPartVolume(snapshot, task.question).some((expected) => stableKey(expected) === stableKey(recipe)),
    )
  )
    return { status: 'invalid-input', reason: 'definitions' };
  const registry = options.rules ?? PART_RULES,
    policy = createPartRenderPolicy(task.plans.map((plan) => plan.snapshot));
  const found = compete<PartValue>({
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      snapshot,
      rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds),
      goal: (claim) => requestedPartValue(task.question, claim) !== null,
      goalPolicy: partGoalPolicy(snapshot, task.question),
    })),
    context: task.context,
    authority: partSourceAuthority(task.question),
    registry,
    renderPolicy: policy,
    limits: { ...options.limits, auxiliaries: 0, goalCorners: 0 },
    readValue: (_plan, claim) => requestedPartValue(task.question, claim),
    equalValues: (a, b) =>
      'squared' in a && 'squared' in b ? radEq(a.squared, b.squared) : 'ratio' in a && 'ratio' in b && radEq(a.ratio, b.ratio),
  });
  if (found.status !== 'proved') return found;
  try {
    const result = renderPartSolution(found.snapshot, found.proof, registry, task.question, policy, found.renderPlan);
    return {
      ...found,
      finish: 'semantic-proof',
      solution: result.solution,
      rendered: result.rendered,
      proofBlocks: result.plan.blocks.length,
      visibleSteps: result.solution.steps.length,
    };
  } catch (error) {
    return { ...found, status: 'render-error', reason: 'presentation', error: error instanceof Error ? error.message : String(error) };
  }
}
