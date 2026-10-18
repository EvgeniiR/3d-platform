import {
  appendMidpointParallelogram as midpointParallelogram,
  appendDiagonalDirections as diagonalDirections,
} from './diagonalConstruction';
/** Finite tetrahedron bimedians: one semantic witness, with every division proved by a theorem. */
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine, compare, factKey, immutable, stableKey } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot, RuleBinding, Square } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import type { DistanceRecipe } from '../planning/distanceTypes';
import { MetricSpine } from '../planning/metricDemands';
import type { SolveInput } from '../types';

type Segments = Extract<RuleBinding, { kind: 'position.concurrent' }>['segments'];
type Division = Extract<ClaimDemand, { kind: 'division' }>;
const HALF = radFromRat(rat(1, 2));
const lineKey = (line: LineRef) => stableKey(canonicalLine(line));
const division = (point: string, [a, b]: LineRef): Division => ({ kind: 'division', point, a, b, t: HALF });

/** The source, not a midpoint's numerical realization, supplies its native edge role. */
function sourceHalf(base: ProofSnapshot, point: string): Division | null {
  const record = base.points[point],
    figure = base.figure;
  if (record?.origin !== 'given' || figure?.kind !== 'regular-tetrahedron') return null;
  const d = record.definition;
  if (d.kind !== 'midpoint' && d.kind !== 'division') return null;
  if (d.a === d.b || ![d.a, d.b].every((end) => figure.vertices.includes(end))) return null;
  if (d.kind === 'division' && !radEq(d.t, HALF)) return null;
  const expected = division(point, [d.a, d.b]);
  const source = Object.values(base.sources).find(
    (entry) =>
      entry.origin.kind === 'point-definition' &&
      entry.origin.point === point &&
      entry.claim.kind === 'division' &&
      factKey(entry.claim) === factKey(expected),
  );
  return source?.claim.kind === 'division' ? source.claim : null;
}

/** This pure planner neither widens public capability nor searches for a proof. */
export function planPositionConcurrency(input: {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly segments: Segments;
  readonly route?: SolveInput['route'];
}): readonly DistanceRecipe[] {
  const { base, context, segments, route } = input;
  if (context.method !== 'synthetic' || route || !base.admission || base.figure?.kind !== 'regular-tetrahedron') return [];
  if (segments.length !== 3 || segments.some((segment) => segment.length !== 2) || new Set(segments.flat()).size !== 6) return [];
  const halves = new Map<string, Division>();
  for (const point of segments.flat()) {
    const half = sourceHalf(base, point);
    if (!half) return [];
    halves.set(point, half);
  }
  if (new Set([...halves.values()].map((half) => lineKey([half.a, half.b]))).size !== 6) return [];
  if (segments.some((ends) => new Set(ends.flatMap((point) => [halves.get(point)!.a, halves.get(point)!.b])).size !== 4)) return [];
  const spine = new MetricSpine(base);
  if (!segments.flat().every((point) => spine.construct(point))) return [];
  const [hub, second, third] = segments,
    cycles: readonly [Square, Square] = [
      [hub[0], second[0], hub[1], second[1]],
      [hub[0], third[0], hub[1], third[1]],
    ];
  if (!cycles.every((cycle) => midpointParallelogram(spine, cycle, halves))) return [];
  const point = spine.addAux({ kind: 'midpoint', a: hub[0], b: hub[1] }, 'T');
  if (!spine.construct(point)) return [];
  for (const cycle of cycles)
    spine.add({ kind: 'section.diagonal-midpoints', cycle, point }, [
      { kind: 'shape', cycle, property: 'parallelogram' },
      division(point, hub),
    ]);
  if (!diagonalDirections(spine, cycles[0], point)) return [];
  spine.add({ kind: 'position.concurrent', segments, point }, [
    ...segments.map((segment) => division(point, segment)),
    { kind: 'not-parallel-directions', first: hub, second },
  ]);
  const recipe = spine.finish('position.tetrahedron-bimedians');
  if (!recipe) return [];
  // This affine argument needs native face incidence, but no regularity or metric definition expansion.
  const demands = recipe.demands.filter(({ binding }) => binding.kind !== 'definition.regular-base');
  return immutable([
    { ...recipe, demands, ruleIds: [...new Set(demands.map(({ binding }) => binding.kind))].sort(compare), witnesses: [point] },
  ]);
}
