/** Requested midpoint carriers determine affine diagonal constructions independently of a solid catalogue. */
import { RAD_ONE, radDiv, radEq, radFromInt } from '../../math/rad';
import { MetricSpine } from '../planning/metricDemands';
import type { ClaimDemand } from '../planning/demandTypes';
import type { LineRef, ProofSnapshot, Square } from '../claim/types';
import { boundConstructedPlans } from '../planning/sourceGoalGeneration';
import { appendMidpointParallelogram, appendDiagonalDirections } from './diagonalConstruction';
import type { PositionQuestion, PositionRecipe } from './types';
type Division = Extract<ClaimDemand, { kind: 'division' }>;
const HALF = radDiv(RAD_ONE, radFromInt(2))!;
export function generateConcurrentGoals(
  base: ProofSnapshot,
  question: Extract<PositionQuestion, { kind: 'prove-segments-concurrent' }>,
  limits = { candidates: 8, auxiliaries: 3 },
) {
  const plans: (PositionRecipe | null)[] = [],
    segments = question.segments;
  const halves = new Map<string, Division>(),
    probe = new MetricSpine(base);
  for (const point of segments.flat()) {
    const d = probe.division(point);
    if (!d || !radEq(d.t, HALF)) return boundConstructedPlans<PositionRecipe>([null], limits);
    halves.set(point, d);
  }
  // Every ordering is only a construction proposal; the shared school lemmas prove its actual incidences.
  const hubAt = 0;

  for (const reverseSecond of [false, true])
    for (const reverseThird of [false, true]) {
      const hub = segments[hubAt],
        other = segments.filter((_, at) => at !== hubAt),
        second = (reverseSecond ? [...other[0]].reverse() : other[0]) as LineRef,
        third = (reverseThird ? [...other[1]].reverse() : other[1]) as LineRef;
      const s = new MetricSpine(base);
      if (!segments.flat().every((point) => s.construct(point))) {
        plans.push(null);
        continue;
      }
      const cycles: readonly Square[] = [
        [hub[0], second[0], hub[1], second[1]],
        [hub[0], third[0], hub[1], third[1]],
      ];
      if (!cycles.every((cycle) => appendMidpointParallelogram(s, cycle, halves))) {
        plans.push(null);
        continue;
      }
      const point = s.addAux({ kind: 'midpoint', a: hub[0], b: hub[1] }, 'T');
      if (!s.construct(point)) {
        plans.push(null);
        continue;
      }
      const division = (line: LineRef): Division => ({ kind: 'division', point, a: line[0], b: line[1], t: HALF });
      for (const cycle of cycles)
        s.add({ kind: 'section.diagonal-midpoints', cycle, point }, [{ kind: 'shape', cycle, property: 'parallelogram' }, division(hub)]);
      if (!appendDiagonalDirections(s, cycles[0], point)) {
        plans.push(null);
        continue;
      }
      s.add({ kind: 'position.concurrent', segments, point }, [
        ...segments.map(division),
        { kind: 'not-parallel-directions', first: hub, second },
      ]);
      const plan = s.finish(`goal.position.concurrency.${plans.length}`);
      plans.push(plan ? { ...plan, witnesses: [point] } : null);
    }
  return boundConstructedPlans(plans, limits);
}
