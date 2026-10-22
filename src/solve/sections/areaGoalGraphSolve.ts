/** Opt-in checked competition and public finish for one native section construction context. */
import { freezeSnapshot, immutable } from '../claim/identity';
import type { CompiledGoalGraph, FiniteGoalGraph, GoalGraphLimits } from '../planning/goalGraph';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import type { Solution, SolveInput } from '../types';
import { compileSectionAreaGoalGraph } from './areaGoalGraph';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSectionSource, type PreparedSectionTask, type SectionPreparation } from './prepare';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { solvePreparedSection, type SectionAreaOutcome, type SectionSolveOptions } from './solve';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanRecipe } from './types';
import {
  bindOwnedSectionAreaTask,
  closeOwnedSectionAreaProgram,
  createOwnedSectionAreaProgram,
  ownedSectionAreaDiagnostics,
  type OwnedAreaDiagnostics,
} from './ownedAreaGoalProgram';
import { OwnedGoalStop } from '../planning/ownedGoalRules';

export interface SectionAreaGoalGraphOptions extends Omit<SectionSolveOptions, 'goalGraph'> {
  readonly programMode?: undefined;
  /** The declared backward expansion radius; increasing it changes the experimental finite language. */
  readonly expansionDepth: number;
  readonly graphLimits?: Partial<GoalGraphLimits>;
}
export type OwnedSectionAreaGoalGraphOptions = {
  readonly programMode: 'owned-complete-v1';
  readonly expansionDepth: number;
} & { readonly [K in keyof SectionSolveOptions | 'graphLimits']?: never };
type AreaOptions = SectionAreaGoalGraphOptions | OwnedSectionAreaGoalGraphOptions;

function ownedOptions(options: AreaOptions): boolean {
  if (options.programMode === undefined) return false;
  if (options.programMode !== 'owned-complete-v1') throw Error('Unknown section program mode');
  if (
    !Object.hasOwn(options, 'programMode') ||
    !Object.hasOwn(options, 'expansionDepth') ||
    Reflect.ownKeys(options).some((key) => key !== 'programMode' && key !== 'expansionDepth')
  )
    throw Error('Owned section mode refuses option overrides');
  return true;
}
export type PreparedSectionAreaGoalGraph = {
  readonly status: 'ready';
  readonly task: PreparedSectionTask;
  readonly compiled: CompiledGoalGraph;
  /** The single native construction prefix, retained for a comparable recipe experiment. */
  readonly construction: SectionPlanRecipe;
};
export type SectionAreaGoalGraphPreparation = PreparedSectionAreaGoalGraph | Exclude<SectionPreparation, PreparedSectionTask>;
export interface SectionAreaGoalGraphResult {
  readonly outcome: SectionAreaOutcome;
  readonly graph?: FiniteGoalGraph;
  readonly owned?: OwnedAreaDiagnostics;
  /** The existing section finalizer's publication closure decorates and scales exactly once. */
  readonly publicSolution?: Solution;
}

export function prepareSectionAreaGoalGraph(input: SolveInput, options: AreaOptions): SectionAreaGoalGraphPreparation {
  const owned = ownedOptions(options);
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') return source;
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  const boundaries = sourceTraceSectionBoundaries(
    { base: source.base, context: source.context, question: source.question },
    { maxPlans: 1 },
  );
  const construction = boundaries.plans[0];
  if (!construction) return { status: 'outside-framework', reason: boundaries.stats.capHit ? 'generation-budget' : 'configuration' };
  const catalogue = freezeConstructorCatalogue(source.base, construction.auxiliaries, construction.goalCorners);
  if (!catalogue.ok) return { status: 'outside-framework', reason: 'configuration' };
  const { id: _, ...data } = source.base;
  const snapshot = freezeSnapshot({
    ...data,
    points: { ...data.points, ...construction.auxiliaries },
    planes: { ...construction.planes, ...data.planes },
    section: { ...source.question, goalCorners: construction.goalCorners },
    constructors: catalogue.catalogue,
  });
  const compiled = owned
    ? createOwnedSectionAreaProgram({
        snapshot,
        context: source.context,
        cycle: construction.cycle,
        construction: construction.demands,
        expansionDepth: options.expansionDepth,
      })
    : compileSectionAreaGoalGraph({
        snapshot,
        context: source.context,
        publisher: {
          id: 'section-area-goal-graph-v1',
          goalPolicy: sectionGoalPolicy(snapshot, source.context).id,
          presentation: createSectionRenderPolicy([snapshot]).id,
          requiredChapters: [],
        },
        registry: options.rules ?? SECTION_RULES,
        cycle: construction.cycle,
        construction: construction.demands,
        expansionDepth: options.expansionDepth,
        limits: options.graphLimits,
      });
  // Metadata for the existing finalizer and its target validation, not a selected metric recipe.
  const recipe: SectionPlanRecipe = {
    ...construction,
    id: `${construction.id}.goal-graph`,
    ruleIds: compiled.graph.domain.ruleIds,
    demands: [
      ...construction.demands,
      {
        binding: { kind: 'section.area-goal', plane: source.question.plane, cycle: construction.cycle },
        facts: [
          { kind: 'section-boundary', plane: source.question.plane, cycle: construction.cycle },
          { kind: 'polygon-area-sq', cycle: construction.cycle },
        ],
      },
    ],
  };
  const task: PreparedSectionTask = immutable({
    status: 'ready',
    input,
    question: source.question,
    context: source.context,
    capability: source.capability,
    plans: [{ recipe, snapshot, limits: { goalCorners: construction.goalCorners.length, auxiliaries: DEFAULT_SECTION_AUXILIARIES } }],
    generation: [
      {
        id: 'fixed-native-boundary',
        examined: boundaries.stats.visited,
        generated: boundaries.plans.length,
        capHit: boundaries.stats.capHit,
        limits: boundaries.stats.limits,
      },
      {
        id: 'goal-graph',
        examined: compiled.graph.stats.examined,
        generated: compiled.graph.alternatives.length,
        capHit: compiled.graph.enumeration === 'bounded',
        limits: { ...compiled.graph.limits, expansionDepth: compiled.graph.domain.expansionDepth },
      },
    ],
  });
  if (owned) bindOwnedSectionAreaTask(compiled, task);
  return { status: 'ready', task, compiled, construction: immutable(construction) };
}

export function solveSectionAreaGoalGraph(input: SolveInput, options: AreaOptions): SectionAreaGoalGraphResult {
  const owned = ownedOptions(options);
  const prepared = prepareSectionAreaGoalGraph(input, options);
  if (prepared.status !== 'ready') return { outcome: prepared };
  if (owned && ownedSectionAreaDiagnostics(prepared.compiled)?.state !== 'ready')
    return {
      outcome: { status: 'outside-framework', reason: 'generation-budget' },
      graph: prepared.compiled.graph,
      owned: ownedSectionAreaDiagnostics(prepared.compiled),
    };
  let result: ReturnType<typeof solvePreparedSection>;
  try {
    // Owned mode reads no inherited legacy option, callback or resource override.
    result = solvePreparedSection(prepared.task, owned ? { goalGraph: prepared.compiled } : { ...options, goalGraph: prepared.compiled });
  } catch (error) {
    if (!owned) throw error;
    closeOwnedSectionAreaProgram(prepared.compiled, String(error));
    return {
      outcome: { status: 'outside-framework', reason: error instanceof OwnedGoalStop ? 'generation-budget' : 'configuration' },
      graph: prepared.compiled.graph,
      owned: ownedSectionAreaDiagnostics(prepared.compiled),
    };
  }
  if (owned) closeOwnedSectionAreaProgram(prepared.compiled);
  const diagnostics = owned ? { owned: ownedSectionAreaDiagnostics(prepared.compiled) } : {};
  if ('kind' in result && result.kind !== 'section') throw Error('Area goal graph returned a classification');
  const outcome = result as SectionAreaOutcome;
  if (outcome.status !== 'proved') return { outcome, graph: prepared.compiled.graph, ...diagnostics };
  try {
    const finalized = outcome.finalized as { readonly publish?: () => Solution };
    if (!finalized.publish) throw Error('Missing retained section publisher');
    return { outcome, graph: prepared.compiled.graph, publicSolution: finalized.publish(), ...diagnostics };
  } catch (error) {
    return {
      outcome: { ...outcome, status: 'render-error', reason: 'presentation', error: String(error) },
      graph: prepared.compiled.graph,
      ...diagnostics,
    };
  }
}
