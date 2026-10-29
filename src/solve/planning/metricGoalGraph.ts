import { factShape } from '../claim/factShape';
import { inspectMetricGoalCapability } from './structure/metricGoalCapabilities';
import { metricSourcePrerequisites } from './metricSourcePrerequisites';
/** Reusable metric programs compose open triangle subgoals and caller-owned consumers in one AND/OR graph. */
import { immutable, canonicalLine } from '../claim/identity';
import { ruleAllowed } from '../claim/policy';
import { holds } from '../claim/truth';
import type { ClaimPattern, ProofContext, ProofSnapshot, RuleRegistry } from '../claim/types';
import type { RuleDemand } from './demandTypes';
import { compileGoalGraph, createGoalGraphJob, type GoalGraphLimits, type GoalGraphRequest } from './goalGraph';

export const METRIC_GOAL_GRAPH_LIMITS = Object.freeze({ work: 32768, goals: 1024, alternatives: 2048 });

export interface MetricGoalProgram {
  readonly roots: GoalGraphRequest['roots'];
  readonly publisher: GoalGraphRequest['publisher'];
  readonly domain: Pick<GoalGraphRequest['domain'], 'id' | 'expansionDepth'>;
  readonly ruleIds?: readonly string[];
  readonly expand?: GoalGraphRequest['expand'];
  /** Explicit conclusion schemes replace generic root formulas; reusable subgoals keep the shared language. */
  readonly declaredRoots?: true;
  /** A scheme owns these intermediate producers, while their hypotheses stay open. */
  readonly declaredTargets?: readonly ClaimPattern[];
  /** Formula-scheme conclusions exclude generic inverse formulas, not source or checked declared producers. */
  readonly formulaTargets?: readonly ClaimPattern[];
  /** A caller-owned finite length grammar; endpoints remain unrestricted admitted objects. */
  readonly lengthIntermediates?: readonly string[];
}

/** Compose metric consumers and open triangle subgoals within one admitted source and checker language. */
export function compileMetricGoalGraph(
  snapshot: ProofSnapshot,
  context: ProofContext,
  program: MetricGoalProgram,
  registry: RuleRegistry,
  seeds: readonly RuleDemand[] = [],
  limits: Partial<GoalGraphLimits> = {},
) {
  return createMetricGoalGraphCompiler(snapshot, context).compile(program, registry, seeds, limits);
}

/** One immutable enrollment observation for consumers compiling in the identical source/context. No proof or search state is cached. */
export function createMetricGoalGraphCompiler(snapshot: ProofSnapshot, context: ProofContext) {
  snapshot = immutable(snapshot);
  context = immutable(context);
  const domain = immutable(inspectMetricGoalCapability(snapshot));
  return Object.freeze({
    domain,
    compile: (
      program: MetricGoalProgram,
      registry: RuleRegistry,
      seeds: readonly RuleDemand[] = [],
      limits: Partial<GoalGraphLimits> = {},
    ) => compileMetricProgram(snapshot, context, domain, program, registry, seeds, limits),
  });
}
function compileMetricProgram(
  snapshot: ProofSnapshot,
  context: ProofContext,
  domain: ReturnType<typeof inspectMetricGoalCapability>,
  program: MetricGoalProgram,
  registry: RuleRegistry,
  seeds: readonly RuleDemand[],
  limits: Partial<GoalGraphLimits>,
) {
  const { request, ...metadata } = prepareMetricProgram(snapshot, context, domain, program, registry, seeds, limits);
  return { ...compileGoalGraph(request), ...metadata };
}
/** The same open grammar keeps its grounding frontier across prolonged work slices. */
export function createMetricGoalGraphJob(
  snapshot: ProofSnapshot,
  context: ProofContext,
  program: MetricGoalProgram,
  registry: RuleRegistry,
  seeds: readonly RuleDemand[] = [],
  limits: Partial<GoalGraphLimits> = {},
) {
  snapshot = immutable(snapshot);
  context = immutable(context);
  const domain = immutable(inspectMetricGoalCapability(snapshot, undefined, true));
  const { request, ...metadata } = prepareMetricProgram(snapshot, context, domain, program, registry, seeds, limits, true);
  const job = createGoalGraphJob(request);
  // Demand-time definition normalization may reach a catalogue residency limit after
  // acquisition. The cursor retains that resource stop through completion/re-entry.
  return {
    job: {
      resume: (allowance?: number) => job.resume(allowance),
      get examined() {
        return job.examined;
      },
      get resourcePause() {
        const stages = [
          metadata.definitionGeneration,
          metadata.prerequisiteGeneration,
          metadata.sourceDomainGeneration,
          metadata.sourceCatalogueGeneration,
        ];
        return [...job.resourcePause, ...stages.filter((stage) => stage?.capHit).map((stage) => `${stage!.id}-limit`)];
      },
    },
    ...metadata,
  };
}
function prepareMetricProgram(
  snapshot: ProofSnapshot,
  context: ProofContext,
  domain: ReturnType<typeof inspectMetricGoalCapability>,
  program: MetricGoalProgram,
  registry: RuleRegistry,
  seeds: readonly RuleDemand[],
  limits: Partial<GoalGraphLimits>,
  unboundedWork = false,
) {
  if (seeds.some(({ binding }) => /^(area\.|volume\.|distance\.)/.test(binding.kind)))
    throw Error('Metric graph leaves cannot contain an area, volume or distance proof');
  const source = metricSourcePrerequisites(snapshot, context, registry, undefined, unboundedWork);
  const capability = domain.capability ?? source.capability;
  const prerequisites = source.program;
  const rootShapes = new Set(
    [...(program.declaredRoots ? program.roots : []), ...(program.formulaTargets ?? []), ...(program.declaredTargets ?? [])].map(factShape),
  );
  const measured = new Set((prerequisites?.measuredLengths ?? []).map((segment) => canonicalLine(segment).join('\0')));
  const enabled = registry.filter((rule) => ruleAllowed(rule, context));
  // Availability is independent of the consumer family. Only inverse metadata and demanded
  // prerequisite productions activate a theorem; registering a checker starts no forward work.
  const producers = new Set([
    'source.admit',
    ...(program.ruleIds ?? []),
    ...(prerequisites?.ruleIds ?? []),
    ...seeds.map(({ binding }) => binding.kind),
  ]);
  const rules = enabled
    .filter((rule) => rule.backward || producers.has(rule.id))
    .map((rule) => ({
      ...rule,
      backward:
        rule.backward &&
        function* (view: Parameters<NonNullable<typeof rule.backward>>[0]) {
          const goal = view.goal;
          if (rootShapes.has(factShape(goal))) return;
          // Checked original measures exclude circular Pythagorean remeasurements in every consumer;
          // the finite carrier-transfer grammar still retains independent source alternatives.
          if (
            goal.kind === 'length-sq' &&
            measured.has(canonicalLine(goal.segment).join('\0')) &&
            (rule.id === 'metric.pythagoras' || rule.id === 'metric.pythagoras-leg')
          )
            return;
          for (const obligation of rule.backward!(view)) {
            if (
              program.lengthIntermediates &&
              goal.kind === 'length-sq' &&
              (obligation.binding.kind === 'metric.pythagoras' || obligation.binding.kind === 'metric.pythagoras-leg') &&
              [obligation.binding.at, obligation.binding.a, obligation.binding.b].some(
                (point) => !goal.segment.includes(point) && !program.lengthIntermediates!.includes(point),
              )
            )
              continue;
            // In the mixed-carrier grammar, Pythagoras may use native corners but cannot introduce another authored endpoint.
            // Division elimination supplies descending authored ancestry; a consumer may explicitly enroll a checked construction frame instead.
            if (
              capability &&
              capability.carrierGroups.length > 1 &&
              goal.kind === 'length-sq' &&
              (obligation.binding.kind === 'metric.pythagoras' || obligation.binding.kind === 'metric.pythagoras-leg') &&
              [obligation.binding.at, obligation.binding.a, obligation.binding.b].some(
                (point) =>
                  !goal.segment.includes(point) &&
                  snapshot.points[point]?.definition.kind !== 'fixed' &&
                  !program.lengthIntermediates?.includes(point),
              )
            )
              continue;
            if (obligation.premises.some((premise) => premise.kind === 'orthogonal-directions' && !holds(snapshot, premise))) continue;
            yield obligation;
          }
        },
    }));
  const request: GoalGraphRequest = {
    snapshot,
    context,
    registry: rules,
    publisher: program.publisher,
    domain: {
      id: prerequisites ? `${program.domain.id}/${prerequisites.id}` : program.domain.id,
      points: Object.keys(snapshot.points),
      ruleIds: rules.map((rule) => rule.id),
      expansionDepth: program.domain.expansionDepth + (prerequisites?.additionalDepth ?? 0),
    },
    roots: program.roots,
    seeds,
    *expand(view) {
      if (program.expand) yield* program.expand(view);
      if (program.declaredTargets?.some((target) => factShape(target) === factShape(view.goal))) return;
      if (prerequisites) {
        const declaredFormula = program.formulaTargets?.some((target) => factShape(target) === factShape(view.goal));
        const statedLength = view.goal.kind === 'length-sq' && measured.has(canonicalLine(view.goal.segment).join('\0'));
        for (const row of prerequisites.expand(view)) {
          // A finite compound formula owns its conclusion, not its open hypotheses. Original givens remain checked leaves.
          // A carrier may still transfer an independently admitted equal segment if
          // its own source producer is unavailable in the execution registry.
          if (
            (!declaredFormula && !statedLength) ||
            row.binding.kind === 'source.admit' ||
            (!declaredFormula && row.binding.kind === 'metric.equal-segment')
          )
            yield row;
        }
      }
      if (
        view.goal.kind !== 'triangle-area-sq' ||
        !rules.some((rule) => rule.id === 'area.base-altitude') ||
        rootShapes.has(factShape(view.goal))
      )
        return;
      for (const vertex of view.goal.triangle) {
        const [a, b] = view.goal.triangle.filter((point) => point !== vertex);
        const line = canonicalLine([a, b]);
        for (const foot of view.points) {
          if (!view.spend()) return;
          if (foot === vertex) continue;
          const on = { kind: 'on-line' as const, point: foot, line };
          const perpendicular = { kind: 'orthogonal-directions' as const, first: canonicalLine([vertex, foot]), second: line };
          if (!holds(snapshot, on) || !holds(snapshot, perpendicular)) continue;
          yield {
            binding: { kind: 'area.base-altitude' as const, triangle: view.goal.triangle, vertex, foot },
            premises: [
              on,
              perpendicular,
              { kind: 'length-sq' as const, segment: line },
              { kind: 'length-sq' as const, segment: canonicalLine([vertex, foot]) },
            ],
            conditions: ['positive-lengths'],
          };
        }
      }
    },
    limits: { ...METRIC_GOAL_GRAPH_LIMITS, ...limits },
  };
  return {
    request,
    prerequisitesAvailable: !!prerequisites,
    prerequisiteGeneration: prerequisites?.generation,
    definitionGeneration: domain.generation,
    sourceDomainGeneration: source?.generation,
    sourceCatalogueGeneration: source?.program?.sourceGeneration,
  };
}
