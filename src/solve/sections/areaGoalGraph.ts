/** Experimental section-area grammar over one already admitted construction catalogue. */
import { factShape } from '../claim/factShape';
import { compare, immutable, stableKey } from '../claim/identity';
import { INSPECTED, inspectionCursor, inspectionSteps, drainInspectionCursor, type InspectionSequence } from '../claim/inspectionCursor';
import { planeAnchors, planeDependencies } from '../claim/planes';
import { holds } from '../claim/truth';
import { polygonFansCursor, validFanCycle } from '../claim/polygonFans';
import { polygonChordPartitionsCursor } from '../claim/polygonPartitions';
import type {
  BackwardObligation,
  BackwardView,
  ClaimPattern,
  Cycle,
  LineRef,
  ProofContext,
  ProofSnapshot,
  RuleId,
  RuleRegistry,
  Square,
  Triple,
} from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import type { RuleDemand } from '../planning/demandTypes';
import {
  compileGoalGraph,
  type CompiledGoalGraph,
  type GoalGraphLimits,
  type GoalGraphPublisher,
  type GoalGraphRequest,
} from '../planning/goalGraph';
import { backwardGoalFactories, goalFactoryCursor, type GoalFactory } from '../planning/goalGraphCursor';

const convex = (cycle: Cycle): ClaimPattern => ({ kind: 'convex-polygon', cycle });
const area = (cycle: Cycle): ClaimPattern =>
  cycle.length === 3 ? { kind: 'triangle-area-sq', triangle: cycle as Triple } : { kind: 'polygon-area-sq', cycle };
const FORMULAS: readonly RuleId[] = [
  'source.admit',
  'section.area-goal',
  'section.area-rectangle',
  'section.parallelogram',
  'section.shape',
  'perpendicular.plane-direction',
  'incidence.line-in-plane',
  'incidence.definition',
  'section.area-fan',
  'section.polygon-partition',
  'section.area-partition',
  'area.right-triangle',
  'area.base-altitude',
  'area.equilateral',
  'area.heron',
  'metric.pythagoras',
  'metric.pythagoras-leg',
];
const length = (segment: LineRef): ClaimPattern => ({ kind: 'length-sq', segment });
function* orientationSteps(cycle: Cycle): InspectionSequence<Square> {
  if (cycle.length !== 4) return;
  for (const direction of [cycle, [...cycle].reverse()])
    for (let start = 0; start < 4; start++) {
      yield INSPECTED;
      yield { kind: 'value', value: [...direction.slice(start), ...direction.slice(0, start)] as unknown as Square };
    }
}
interface TopologyConfiguration {
  readonly plane: string;
  readonly cycle: Cycle;
}
/** Phase boundaries are exactly the original nested helper-drain scopes. */
function* topologyPhases(
  view: Omit<BackwardView, 'spend'>,
  { plane, cycle }: TopologyConfiguration,
): Generator<InspectionSequence<BackwardObligation>, void, void> {
  const { snapshot, goal } = view;
  const cycleKey = factShape(convex(cycle));
  if (goal.kind === 'section-area-sq')
    yield (function* (): InspectionSequence<BackwardObligation> {
      if (goal.plane !== plane || factShape(convex(goal.cycle)) !== cycleKey) return;
      yield INSPECTED;
      yield {
        kind: 'value',
        value: {
          binding: { kind: 'section.area-goal', plane, cycle },
          premises: [
            { kind: 'section-boundary', plane, cycle },
            { kind: 'polygon-area-sq', cycle },
          ],
          conditions: [],
        },
      };
    })();
  if (goal.kind === 'polygon-area-sq') {
    yield (function* (): InspectionSequence<BackwardObligation> {
      for (const step of orientationSteps(goal.cycle)) {
        if (step.kind === 'inspected') {
          yield step;
          continue;
        }
        const rectangle = step.value;
        yield {
          kind: 'value',
          value: {
            binding: { kind: 'section.area-rectangle', cycle: rectangle },
            // Equivalent traversals share one shape obligation, not eight metric recipes.
            premises: [
              { kind: 'shape', cycle: goal.cycle, property: 'rectangle' },
              length([rectangle[0], rectangle[1]]),
              length([rectangle[1], rectangle[2]]),
            ],
            conditions: ['positive-lengths'],
          },
        };
      }
    })();
    yield (function* (): InspectionSequence<BackwardObligation> {
      for (const step of inspectionSteps(polygonFansCursor(goal.cycle))) {
        if (step.kind === 'inspected') {
          yield step;
          continue;
        }
        const triangles = step.value;
        yield {
          kind: 'value',
          value: {
            binding: { kind: 'section.area-fan', cycle: goal.cycle, triangles },
            premises: [convex(goal.cycle), ...triangles.map((triangle): ClaimPattern => ({ kind: 'triangle-area-sq', triangle }))],
            conditions: [],
          },
        };
      }
    })();
    // A child can use a fan, but cannot recursively introduce more chords.
    if (factShape(convex(goal.cycle)) !== cycleKey) return;
    yield (function* (): InspectionSequence<BackwardObligation> {
      for (const step of inspectionSteps(polygonChordPartitionsCursor(cycle))) {
        if (step.kind === 'inspected') {
          yield step;
          continue;
        }
        const partition = step.value;
        yield {
          kind: 'value',
          value: {
            binding: { kind: 'section.area-partition', ...partition },
            premises: [{ kind: 'polygon-partition', ...partition }, ...partition.parts.map(area)],
            conditions: [],
          },
        };
      }
    })();
  }
  if (goal.kind === 'shape' && goal.cycle.length === 4) {
    if (goal.property === 'rectangle')
      yield (function* (): InspectionSequence<BackwardObligation> {
        const corners: ClaimPattern[] = [];
        for (let at = 0; at < 4; at++) {
          yield INSPECTED;
          const orthogonal = {
            kind: 'orthogonal-directions' as const,
            first: [goal.cycle[at], goal.cycle[(at + 3) % 4]] as LineRef,
            second: [goal.cycle[at], goal.cycle[(at + 1) % 4]] as LineRef,
          };
          if (!holds(snapshot, orthogonal)) continue;
          corners.push(orthogonal);
        }
        // A direct failed corner/row spend terminates this whole phase, as in the original branch.
        for (const step of orientationSteps(goal.cycle)) {
          if (step.kind === 'inspected') {
            yield step;
            continue;
          }
          const ordered = step.value;
          for (const orthogonal of corners) {
            yield INSPECTED;
            yield {
              kind: 'value',
              value: {
                binding: { kind: 'section.shape', cycle: ordered, property: 'rectangle' },
                premises: [convex(goal.cycle), { kind: 'shape', cycle: goal.cycle, property: 'parallelogram' }, orthogonal],
                conditions: [],
              },
            };
          }
        }
      })();
    if (goal.property === 'parallelogram') {
      yield (function* (): InspectionSequence<BackwardObligation> {
        for (const step of orientationSteps(goal.cycle)) {
          if (step.kind === 'inspected') {
            yield step;
            continue;
          }
          const ordered = step.value,
            [a, b, c, d] = ordered;
          const equality = { kind: 'equal-directed-segments' as const, first: [a, b] as LineRef, second: [d, c] as LineRef };
          if (!holds(snapshot, equality)) continue;
          yield {
            kind: 'value',
            value: { binding: { kind: 'section.parallelogram', cycle: ordered }, premises: [equality], conditions: [] },
          };
        }
      })();
      yield (function* (): InspectionSequence<BackwardObligation> {
        const [a, b, c, d] = goal.cycle;
        yield INSPECTED;
        yield {
          kind: 'value',
          value: {
            binding: { kind: 'section.parallelogram', cycle: goal.cycle as Square },
            premises: [
              convex(goal.cycle),
              { kind: 'parallel-directions', first: [a, b], second: [c, d] },
              { kind: 'parallel-directions', first: [b, c], second: [d, a] },
            ],
            conditions: [],
          },
        };
      })();
    }
  }
  if (goal.kind === 'orthogonal-directions')
    yield (function* (): InspectionSequence<BackwardObligation> {
      for (const [normal, line] of [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ] as const)
        for (const plane in snapshot.planes) {
          if (!Object.hasOwn(snapshot.planes, plane)) continue;
          yield INSPECTED;
          const normalGoal = { kind: 'line-perp-plane' as const, line: normal, plane },
            contained = { kind: 'line-in-plane' as const, line, plane };
          // Exact realization rejects a choice; both hypotheses still need checked producers.
          if (!holds(snapshot, normalGoal) || !holds(snapshot, contained)) continue;
          yield {
            kind: 'value',
            value: {
              binding: { kind: 'perpendicular.plane-direction', normal, line, plane },
              premises: [normalGoal, contained],
              conditions: [],
            },
          };
        }
    })();
  if (goal.kind === 'in-plane')
    yield (function* (): InspectionSequence<BackwardObligation> {
      yield INSPECTED;
      const dependencies = planeDependencies(snapshot, goal.plane);
      if (planeAnchors(snapshot, goal.plane).includes(goal.point) && dependencies.every((p) => snapshot.points[p]?.origin === 'given'))
        yield {
          kind: 'value',
          value: {
            binding: { kind: 'incidence.definition', point: goal.point, carrier: { kind: 'plane', plane: goal.plane } },
            premises: [],
            conditions: [],
          },
        };
    })();
  if (goal.kind === 'polygon-partition' && factShape(convex(goal.cycle)) === cycleKey)
    yield (function* (): InspectionSequence<BackwardObligation> {
      for (const step of inspectionSteps(polygonChordPartitionsCursor(cycle))) {
        if (step.kind === 'inspected') {
          yield step;
          continue;
        }
        const partition = step.value;
        if (stableKey(partition.parts) === stableKey(goal.parts))
          yield {
            kind: 'value',
            value: { binding: { kind: 'section.polygon-partition', ...partition }, premises: [convex(cycle)], conditions: [] },
          };
      }
    })();
}
function* topologySteps(view: Omit<BackwardView, 'spend'>, configuration: TopologyConfiguration): InspectionSequence<BackwardObligation> {
  for (const phase of topologyPhases(view, configuration)) yield* phase;
}
/** Module-level opener: all geometric reads use the session's owned view and explicit owned configuration. */
function openTopology(view: Omit<BackwardView, 'spend'>, configuration?: unknown) {
  const data = configuration as TopologyConfiguration | undefined;
  if (!data || typeof data.plane !== 'string' || !Array.isArray(data.cycle)) throw Error('Missing section topology configuration');
  return goalFactoryCursor(inspectionCursor(topologySteps(view, data)));
}
export interface SectionAreaGoalGraphRequest {
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly publisher: GoalGraphPublisher;
  readonly registry: RuleRegistry;
  readonly cycle: Cycle;
  /** Retained construction prefix, never a selected measurement tail. */
  readonly construction: readonly RuleDemand[];
  readonly expansionDepth: number;
  readonly limits?: Partial<GoalGraphLimits>;
}
function sectionProgram(request: SectionAreaGoalGraphRequest) {
  const { snapshot, cycle } = request;
  if (!SECTION_AUTHORITY.validate(snapshot) || snapshot.section?.kind !== 'section' || !validFanCycle(cycle))
    throw Error('Area goal graph requires an admitted section');
  const inventory = sectionBoundaryInventory(snapshot);
  if (!inventory || !boundaryInventoryCycle(inventory, snapshot.section.goalCorners, cycle))
    throw Error('Area goal graph contour does not match its section');
  if (request.construction.some(({ binding }) => /^(metric\.|length\.|area\.|angle\.|section\.area-)/.test(binding.kind)))
    throw Error('Area goal graph construction contains a measurement commitment');
  const plane = snapshot.section.plane;
  const configuration = immutable({ plane, cycle });
  const allowed = new Set([...FORMULAS, ...request.construction.map((demand) => demand.binding.kind)]);
  const ruleIds = request.registry.filter((rule) => allowed.has(rule.id)).map((rule) => rule.id);
  for (const id of FORMULAS) if (!ruleIds.includes(id)) throw Error(`Missing area goal graph theorem: ${id}`);
  const program: Omit<GoalGraphRequest, 'expand'> = {
    snapshot,
    context: request.context,
    publisher: request.publisher,
    registry: request.registry,
    domain: {
      id: 'section-fans-one-chord-rectangles-v2',
      points: Object.keys(snapshot.points),
      ruleIds,
      expansionDepth: request.expansionDepth,
    },
    roots: [{ kind: 'section-area-sq', plane, cycle: configuration.cycle }],
    seeds: request.construction,
    limits: request.limits,
  };
  const topology: GoalFactory = Object.freeze({
    id: 'section-area-topology',
    version: 'section-fans-one-chord-rectangles-v2-cursor-v1',
    source: Object.freeze({ kind: 'topology' as const }),
    configuration,
    open: openTopology,
  });
  return { program, topology };
}
export type SectionAreaGoalGraphProgram = Omit<GoalGraphRequest, 'expand'> & { readonly factories: readonly GoalFactory[] };
/** Explicit L1 program only; family sealing and inference remain outside these pure factory descriptors. */
export function createSectionAreaGoalGraphProgram(request: SectionAreaGoalGraphRequest): SectionAreaGoalGraphProgram {
  const { program, topology } = sectionProgram(request);
  const enabled = request.registry.filter((rule) => program.domain.ruleIds.includes(rule.id)).sort((a, b) => compare(a.id, b.id));
  return { ...program, factories: Object.freeze([topology, ...backwardGoalFactories(enabled)]) };
}
export function compileSectionAreaGoalGraph(request: SectionAreaGoalGraphRequest): CompiledGoalGraph {
  const { program, topology } = sectionProgram(request);
  return compileGoalGraph({
    ...program,
    *expand(view) {
      // Failed helper drains return to the next original phase; direct spends end their phase.
      for (const phase of topologyPhases(view, topology.configuration as TopologyConfiguration))
        yield* drainInspectionCursor(inspectionCursor(phase), view.spend);
    },
  });
}
