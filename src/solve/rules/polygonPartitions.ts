/** Convex subpolygons and area addition use an independently replayable chord certificate. */
import { RAD_ZERO, radAdd, radSign, radSqrt, radSquare, type Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import { certifiesPolygonPartition, polygonChordPartitions } from '../claim/polygonPartitions';
import type { Claim, Cycle, RuleRegistry } from '../claim/types';
import { findClaim, makeRule, result } from './pilotIncidence';
import { regularFanCovers } from './polygonMetricProposals';

const convex = (cycle: Cycle): Claim => ({ kind: 'convex-polygon', cycle });
const cycleKey = (cycle: Cycle) => factKey(convex(cycle));
const partition = (cycle: Cycle, parts: readonly Cycle[]): Claim => ({ kind: 'polygon-partition', cycle, parts });
type AreaClaim = Extract<Claim, { kind: 'polygon-area-sq' | 'triangle-area-sq' }>;
function areaMatches(claim: Claim, cycle: Cycle): claim is AreaClaim {
  return (
    (claim.kind === 'polygon-area-sq' && cycleKey(claim.cycle) === cycleKey(cycle)) ||
    (claim.kind === 'triangle-area-sq' && cycle.length === 3 && cycleKey(claim.triangle) === cycleKey(cycle))
  );
}
function sumAreas(areas: readonly Claim[]): Rad | null {
  let sum = RAD_ZERO;
  for (const area of areas) {
    if ((area.kind !== 'polygon-area-sq' && area.kind !== 'triangle-area-sq') || radSign(area.value) <= 0) return null;
    const root = radSqrt(area.value);
    if (!root) return null;
    sum = radAdd(sum, root);
  }
  return sum;
}
const partitionSupport = (cycle: Cycle, parts: readonly Cycle[]): readonly Claim[] | null =>
  certifiesPolygonPartition(cycle, parts) ? [convex(cycle)] : null;
const areaSupport = (cycle: Cycle, parts: readonly Cycle[]) =>
  certifiesPolygonPartition(cycle, parts)
    ? [partition(cycle, parts), ...parts.map((part) => ({ kind: 'polygon-area-sq' as const, cycle: part }))]
    : null;

export const sectionPolygonPartition = makeRule({
  id: 'section.polygon-partition',
  backwardKinds: ['polygon-partition'],
  *backward(view) {
    if (view.goal.kind === 'polygon-partition' && view.spend()) {
      const { cycle, parts } = view.goal,
        premises = partitionSupport(cycle, parts);
      if (premises) yield { binding: { kind: 'section.polygon-partition', cycle, parts }, premises, conditions: [] };
    }
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'inline',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'convex-polygon') continue;
      if (view.requestedPolygons && !view.requestedPolygons.some((cycle) => cycleKey(cycle) === cycleKey(claim.cycle))) continue;
      for (const binding of polygonChordPartitions(claim.cycle, view.spend)) yield { kind: 'section.polygon-partition', ...binding };
    }
  },
  bound: {
    domain: (_view, { cycle, parts }) => certifiesPolygonPartition(cycle, parts),
    *select(view, { cycle }) {
      const parent = view.lookup(convex(cycle));
      if (parent) yield [parent];
    },
  },
  hypotheses(_snapshot, { cycle, parts }) {
    return partitionSupport(cycle, parts);
  },
  conclude(_snapshot, { cycle, parts }) {
    return result(partition(cycle, parts), ...parts.map(convex));
  },
});

export const sectionAreaPartition = makeRule({
  id: 'section.area-partition',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    if (view.goal.kind !== 'polygon-area-sq' || regularFanCovers(view.snapshot, view.goal.cycle)) return;
    for (const { cycle, parts } of polygonChordPartitions(view.goal.cycle, view.spend)) {
      const premises = areaSupport(cycle, parts);
      if (premises) yield { binding: { kind: 'section.area-partition', cycle, parts }, premises, conditions: [] };
    }
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'polygon-partition') yield { kind: 'section.area-partition', cycle: claim.cycle, parts: claim.parts };
    }
  },
  bound: {
    domain: (_view, { cycle, parts }) => certifiesPolygonPartition(cycle, parts),
    *select(view, { cycle, parts }) {
      const certificate = view.lookup(partition(cycle, parts));
      if (!certificate) return;
      function* visit(at: number, selected: readonly Claim[]): Iterable<readonly Claim[]> {
        if (!view.spend()) return;
        if (at === parts.length) {
          if (sumAreas(selected)) yield [certificate!, ...selected];
          return;
        }
        for (const kind of ['polygon-area-sq', 'triangle-area-sq'] as const)
          for (const area of view.matching(kind, (claim) => areaMatches(claim, parts[at]) && radSign(claim.value) > 0))
            if (radSqrt(area.value)) yield* visit(at + 1, [...selected, area]);
      }
      yield* visit(0, []);
    },
  },
  hypotheses(_snapshot, { cycle, parts }, facts) {
    const schema = areaSupport(cycle, parts);
    if (!schema) return null;
    const certificate = findClaim(facts, 'polygon-partition', (c) => factKey(c) === factKey(schema[0] as Claim));
    if (!certificate) return null;
    const areas = parts.map((part) => facts.find((c) => areaMatches(c, part) && radSign(c.value) > 0 && !!radSqrt(c.value)));
    if (areas.some((c) => !c)) return null;
    const selected = areas.filter((c) => c !== undefined);
    return sumAreas(selected) ? [certificate, ...selected] : null;
  },
  conclude(_snapshot, { cycle }, premises) {
    const sum = sumAreas(premises.slice(1));
    return sum && radSign(sum) > 0 ? result({ kind: 'polygon-area-sq', cycle, value: radSquare(sum) }) : null;
  },
});

export const POLYGON_PARTITION_RULES: RuleRegistry = [sectionPolygonPartition, sectionAreaPartition];
