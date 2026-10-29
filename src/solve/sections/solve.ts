import type { TeachingWeights } from '../claim/teachingQuality';
/** Typed area and classification proof assembly; the shared public solver applies question decoration, views and scale once. */
import { radEq, type Rad } from '../../math/rad';
import { compete, type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { scopedByIdentity } from '../claim/competitionScope';
import type { PresentationRecord } from '../claim/presentationFinalize';
import { factKey, stableKey } from '../claim/identity';
import type {
  ObjectivePlan,
  ProofSnapshot,
  ReplayedProof,
  Claim,
  Cycle,
  RenderedProof,
  RuleRegistry,
  SearchLimits,
  SectionKindValue,
} from '../claim/types';
import { focusRules } from '../planning/focus';
import type { CompiledGoalGraph } from '../planning/goalGraph';
import { goalGraphRules } from '../planning/goalGraphRules';
import { ownedSectionAreaConsumer } from './ownedAreaGoalProgram';
import { searchLimits } from '../claim/replay';
import { sectionSearchPriority, sectionSearchApproach } from './searchPriority';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import type { Solution, SolveInput } from '../types';
import { sectionGoalPolicy } from './goalPolicy';
import type { PreparedSectionTask, SectionPreparation } from './prepare';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { createSectionFinalizer, type SectionFinalization } from './finalize';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanner, type SectionPlanRecipe } from './types';
import { cycleKey, sectionAreaValue, sectionKindValue } from './goalValue';
export { sectionAreaValue, sectionKindValue } from './goalValue';
import { sectionCompetitionAdmission } from './competitionAdmission';
import { prepareOrdinarySection, solveOrdinarySection } from './ordinary';

export interface SectionSolveOptions {
  /** Complete-candidate objective of the competition; absent means the production teaching weights, null the base control objective. */
  readonly teachingWeights?: TeachingWeights | null;
  /** A candidate the caller cannot publish (for example one without a trace certificate) is ineligible, never the winner. */
  readonly admits?: (snapshot: ProofSnapshot, recipe: SectionPlanRecipe, proof: ReplayedProof) => boolean;
  readonly observeCandidates?: (pool: import('../claim/competition').CompetitionPool) => void;
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
  /** Explicit restricted-language experiment for one admitted section construction context. */
  readonly goalGraph?: CompiledGoalGraph;
}
export interface SectionInputOptions extends SectionSolveOptions {
  readonly planners: SectionPlanner | readonly SectionPlanner[];
}
type SectionFailure = Exclude<SectionPreparation, PreparedSectionTask> | Exclude<CompetitionResult<never>, { readonly status: 'proved' }>;
type PresentedCertificate<V> = CompetitionCertificate<V> &
  (
    | {
        readonly status: 'proved';
        readonly finish: 'semantic-proof';
        readonly rendered: RenderedProof;
        readonly solution: Solution;
        /** Whether the corners carry the task-order names of the coordinate method; the one finalization decides. */
        readonly presentation: 'task-order' | 'plain';
        readonly derivation: PresentationRecord;
        readonly proofBlocks: number;
        readonly visibleSteps: number;
      }
    | { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string }
  );
export type SectionAreaOutcome =
  | SectionFailure
  | (PresentedCertificate<Rad> & {
      readonly kind: 'section';
      readonly squaredArea: Rad;
    });
export type SectionKindOutcome =
  | SectionFailure
  | (PresentedCertificate<SectionKindValue> & {
      readonly kind: 'section-kind';
      readonly sectionKind: SectionKindValue;
    });
export type SectionOutcome = SectionAreaOutcome | SectionKindOutcome;

function inferencePolygons(recipe: SectionPlanRecipe): readonly Cycle[] {
  const cycles: Cycle[] = [recipe.cycle];
  for (const { binding } of recipe.demands) {
    switch (binding.kind) {
      case 'section.polygon-partition':
      case 'section.area-partition':
        cycles.push(binding.cycle, ...binding.parts);
        break;
      case 'section.area-trapezoid-strip':
        cycles.push(binding.cycle, ...binding.parts);
        break;
      case 'section.area-projection':
        cycles.push(binding.cycle, binding.projected);
        break;
      case 'section.area-homothety':
        cycles.push(binding.first, binding.second);
        break;
      case 'section.area-fan':
      case 'section.area-rectangle':
      case 'section.area-parallel-bases':
      case 'section.area-parallelogram':
      case 'section.area-perpendicular-diagonals':
        cycles.push(binding.cycle);
        break;
    }
  }
  return [...new Map(cycles.map((cycle) => [factKey({ kind: 'convex-polygon', cycle }), cycle])).values()];
}

/** A complete regular-contour script already requests its structural and metric prerequisites. */
function regularContourPlan(recipe: SectionPlanRecipe): boolean {
  const target = factKey({ kind: 'convex-polygon', cycle: recipe.cycle });
  return recipe.demands.some(
    ({ binding }) => binding.kind === 'area.regular-fan' && factKey({ kind: 'convex-polygon', cycle: binding.cycle }) === target,
  );
}
export function sectionSearchClass(recipe: SectionPlanRecipe): string {
  const rules = new Set(recipe.ruleIds);
  // A generated recipe lists every theorem its demands use, helper heights included: it commits to the area theorem of its
  // whole section, so a height helper must not move a strip or a projection into the class of the projected-height recipes.
  if (!recipe.id.includes('.generated.') && rules.has('perpendicular.three') && rules.has('projection.foot-plane'))
    return 'projected-height';
  if (rules.has('section.area-projection')) return 'projection';
  if (rules.has('section.area-trapezoid-strip')) return 'strip';
  if (rules.has('section.area-partition')) return 'partition';
  if (rules.has('section.area-homothety')) return 'homothety';
  if (rules.has('section.area-parallel-bases')) return 'parallel-bases';
  if (rules.has('section.area-fan') || rules.has('area.regular-fan')) return 'fan';
  // Generated classification recipes are a technique of their own: they must not share the allowance of the compact recipes.
  return recipe.question.kind === 'section-kind' && recipe.id.includes('.generated.') ? 'generated-kind' : 'direct';
}

function competeSection<V>(
  task: PreparedSectionTask,
  options: SectionSolveOptions,
  readValue: (recipe: SectionPlanRecipe, claim: Claim) => V | null,
  equalValues: (a: V, b: V) => boolean,
): SectionFailure | PresentedCertificate<V> {
  if (!['synthetic', 'traces'].includes(task.context.method)) return { status: 'outside-framework', reason: 'method' };
  const admission = sectionCompetitionAdmission(task);
  if (admission === 'definitions') return { status: 'invalid-input', reason: admission };
  if (admission === 'configuration') return { status: 'outside-framework', reason: admission };
  const registry = options.rules ?? SECTION_RULES;
  const goalGraph = options.goalGraph;
  const owned = ownedSectionAreaConsumer(goalGraph, task);
  if (
    owned &&
    (Reflect.ownKeys(options).some((key) => key !== 'goalGraph') || readValue !== owned.projectValue || registry !== SECTION_RULES)
  )
    return { status: 'outside-framework', reason: 'configuration' };
  const policy = owned?.policy ?? createSectionRenderPolicy(task.plans.map((plan) => plan.snapshot));
  if (
    task.plans.some((plan) => {
      const graph = plan.goalGraph;
      if (!graph) return false;
      const root = graph.nodes.find((node) => node.id === graph.roots[0])?.goal;
      return (
        task.question.kind !== 'section' ||
        graph.snapshot !== plan.snapshot.id ||
        stableKey(graph.context) !== stableKey(task.context) ||
        graph.publisher.goalPolicy !== sectionGoalPolicy(plan.snapshot, task.context).id ||
        graph.publisher.presentation !== createSectionRenderPolicy([plan.snapshot]).id ||
        stableKey(graph.constructors) !== stableKey(plan.snapshot.constructors ?? null) ||
        graph.roots.length > 1 ||
        (!root && graph.enumeration !== 'bounded') ||
        !!(
          root &&
          (root.kind !== 'section-area-sq' ||
            root.plane !== task.question.plane ||
            factKey({ kind: 'section-boundary', plane: root.plane, cycle: root.cycle }) !== cycleKey(plan.recipe))
        )
      );
    })
  )
    return { status: 'outside-framework', reason: 'configuration' };
  if (goalGraph) {
    const { graph } = goalGraph;
    const only = task.plans[0];
    const root = graph.nodes.find((node) => node.id === graph.roots[0])?.goal;
    if (
      task.question.kind !== 'section' ||
      task.plans.length !== 1 ||
      graph.snapshot !== only.snapshot.id ||
      goalGraph.snapshot.id !== only.snapshot.id ||
      stableKey(graph.context) !== stableKey(task.context) ||
      graph.publisher.goalPolicy !== (owned?.goalPolicy ?? sectionGoalPolicy(only.snapshot, task.context)).id ||
      graph.publisher.presentation !== policy.id ||
      stableKey(graph.constructors) !== stableKey(only.snapshot.constructors ?? null) ||
      graph.roots.length > 1 ||
      (!root && graph.enumeration !== 'bounded') ||
      (root &&
        (root.kind !== 'section-area-sq' ||
          root.plane !== task.question.plane ||
          factKey({ kind: 'section-boundary', plane: root.plane, cycle: root.cycle }) !== cycleKey(only.recipe))) ||
      goalGraph.registry.some((captured) => {
        const original = registry.find((rule) => rule.id === captured.id);
        return (
          !original ||
          original.check !== captured.check ||
          original.propose !== captured.propose ||
          original.backward !== captured.backward ||
          original.boundDiscovery?.version !== captured.boundDiscovery?.version ||
          original.boundDiscovery?.propose !== captured.boundDiscovery?.propose ||
          stableKey([original.revision, original.family, original.chapter, original.cost, original.print]) !==
            stableKey([captured.revision, captured.family, captured.chapter, captured.cost, captured.print])
        );
      }) ||
      graph.seeds.some((seed) => !only.recipe.demands.some((demand) => stableKey(seed) === stableKey(demand)))
    )
      return { status: 'outside-framework', reason: 'configuration' };
  }
  const inventory = Math.max(...task.plans.map((p) => p.snapshot.section!.goalCorners.length));
  const defaults = searchLimits();
  // Reserve a complete ordinary search allowance for the first candidate of each
  // mathematical technique. Formula packaging and recipe length buy no extra work.
  const techniques = new Set(task.plans.map(({ recipe }) => sectionSearchClass(recipe))).size;
  const sharedWork = {
    proposals: defaults.proposals * techniques * 2,
    combinations: defaults.combinations * techniques,
    expansions: defaults.expansions * techniques,
    goals: defaults.goals * techniques,
  };
  const planning = new Map<string, NonNullable<import('../claim/types').SearchExecution['planning']>>();
  const finalizeCandidate = owned?.finalize ?? createSectionFinalizer(task, registry, policy);
  const runCompetition = () =>
    compete<V>({
      // Section rivals keep the measured-first coverage fallback (D-100): within the polyhedral section library every candidate
      // is measured, and a configuration outside it is answered as before rather than by a pool-wide control fallback.
      teaching: {
        domain: task.question.kind,
        weights: owned ? undefined : options.teachingWeights,
        incomplete: 'measured-first',
        admits:
          !owned && options.admits
            ? (plan, proof) => options.admits!(plan.snapshot, task.plans.find((item) => item.recipe.id === plan.id)!.recipe, proof)
            : undefined,
      },
      observeCandidates: owned ? undefined : options.observeCandidates,
      plans: task.plans.map(({ recipe, snapshot, origin, goalGraph: metricGraph }) => ({
        id: recipe.id,
        searchClass: sectionSearchClass(recipe),
        searchOrigin: origin,
        searchApproach: scopedByIdentity('section-approach', recipe, () => sectionSearchApproach(recipe, snapshot)),
        searchPriority: sectionSearchPriority(recipe, registry),
        snapshot,
        ...(goalGraph ? { requiredChapters: goalGraph.graph.publisher.requiredChapters } : {}),
        rules: metricGraph
          ? goalGraphRules({ graph: metricGraph, snapshot, registry }, { gated: true })
          : goalGraph
            ? owned
              ? owned.acquire()
              : goalGraphRules(goalGraph)
            : scopedByIdentity('section-rules', recipe, () =>
                focusRules(snapshot, recipe.demands, registry, recipe.ruleIds, {
                  gated: true,
                  backward: task.question.kind === 'section',
                  onDecomposition: (result) =>
                    planning.set(recipe.id, {
                      manifest: 'object-obligations-v1',
                      scopeExamined: result.scopeExamined,
                      goals: result.obligations.length,
                      alternatives: result.demands.length,
                      examined: result.examined,
                      capHit: result.capHit,
                      limits: result.limits,
                      unresolved: result.unresolved.slice(0, 8),
                      unresolvedCount: result.unresolved.length,
                    }),
                  inferPolygons: task.question.kind === 'section' ? inferencePolygons(recipe) : undefined,
                  infer:
                    task.question.kind === 'section-kind' || regularContourPlan(recipe)
                      ? []
                      : [
                          ...registry
                            .filter((rule) => rule.id === 'source.admit' || rule.id.startsWith('definition.'))
                            .map((rule) => rule.id),
                          'metric.pythagoras',
                          'area.right-triangle',
                          'area.base-altitude',
                          'area.equilateral',
                          ...(recipe.demands.some((demand) => demand.binding.kind === 'metric.isosceles-altitude')
                            ? []
                            : ['area.heron' as const]),
                          'section.area-fan',
                          'section.area-rectangle',
                          'section.area-parallel-bases',
                          'section.area-projection',
                          'section.polygon-partition',
                          'section.area-partition',
                          'section.area-trapezoid-strip',
                          'section.area-parallelogram',
                          'section.area-perpendicular-diagonals',
                        ],
                }),
              ),
        planning: planning.get(recipe.id),
        // Equal facts can have different shared ancestors; compare deferred producers as well.
        producers: 'first-then-all',
        goal: (claim) => readValue(recipe, claim) !== null,
        goalPolicy: owned?.goalPolicy ?? sectionGoalPolicy(snapshot, task.context),
        ...(!owned && !goalGraph
          ? {
              adoptSnapshot: (adopted: ProofSnapshot) => ({
                goalPolicy: sectionGoalPolicy(adopted, task.context),
                renderPolicy: createSectionRenderPolicy([adopted]),
              }),
            }
          : {}),
      })),
      context: task.context,
      authority: SECTION_AUTHORITY,
      registry,
      renderPolicy: policy,
      candidateBudget: owned ? undefined : options.candidateBudget,
      limits: {
        ...sharedWork,
        ...(!owned && options.limits),
        auxiliaries: !owned ? (options.limits?.auxiliaries ?? DEFAULT_SECTION_AUXILIARIES) : DEFAULT_SECTION_AUXILIARIES,
        goalCorners: !owned ? Math.min(options.limits?.goalCorners ?? inventory, inventory) : inventory,
      },
      readValue: owned
        ? (owned.readValue as (plan: ObjectivePlan, claim: Claim) => V | null)
        : (plan, claim) => readValue(task.plans.find((p) => p.recipe.id === plan.id)!.recipe, claim),
      equalValues,
      finalize: finalizeCandidate,
      gaps: (finalized) => (finalized as SectionFinalization).gaps,
    });
  const searched = owned ? owned.run(runCompetition) : runCompetition();
  const incomplete =
    goalGraph?.graph.enumeration === 'bounded' ||
    task.plans.some((plan) => plan.goalGraph?.enumeration === 'bounded') ||
    task.generation?.some((stage) => stage.capHit) ||
    [...planning.values()].some((stage) => stage.capHit);
  const result =
    searched.status === 'proved' && incomplete
      ? { ...searched, search: 'bounded' as const }
      : searched.status === 'not-found' && searched.reason === 'closure-exhausted' && incomplete
        ? { ...searched, reason: 'budget' as const }
        : searched;
  if (result.status !== 'proved') return result;
  try {
    const { solution, rendered, presentation, derivation } = result.finalized as SectionFinalization;
    return {
      ...result,
      status: 'proved',
      finish: 'semantic-proof',
      rendered,
      solution,
      presentation,
      derivation,
      proofBlocks: result.renderPlan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error) };
  }
}
export function solvePreparedSection(task: PreparedSectionTask, options: SectionSolveOptions = {}): SectionOutcome {
  if (task.ordinary) return solveOrdinarySection(task, options) as SectionOutcome;
  if (task.question.kind === 'section') {
    const result = competeSection(task, options, sectionAreaValue, radEq);
    return result.status === 'proved' || result.status === 'render-error'
      ? { ...result, kind: 'section', squaredArea: result.value }
      : result;
  }
  const result = competeSection(task, options, sectionKindValue, (a, b) => a === b);
  return result.status === 'proved' || result.status === 'render-error'
    ? { ...result, kind: 'section-kind', sectionKind: result.value }
    : result;
}
export function solveSection(input: SolveInput, kind: 'section', options: SectionInputOptions): SectionAreaOutcome;
export function solveSection(input: SolveInput, kind: 'section-kind', options: SectionInputOptions): SectionKindOutcome;
export function solveSection(input: SolveInput, kind: SectionPlanRecipe['question']['kind'], options: SectionInputOptions): SectionOutcome;
export function solveSection(input: SolveInput, kind: SectionPlanRecipe['question']['kind'], options: SectionInputOptions): SectionOutcome {
  const task = prepareOrdinarySection(input, kind);
  return task.status === 'ready' ? solvePreparedSection(task, options) : task;
}
