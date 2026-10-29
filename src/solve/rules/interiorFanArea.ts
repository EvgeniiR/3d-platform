/** Strict diagonal membership and every consecutive sector certify an interior fan. */
import { RAD_ONE, RAD_ZERO, radAdd, radSign, radSqrt, radSquare, radSub, type Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, RuleBinding, RuleView, Triple } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { figureDefinitionArena } from './figureDefinitionArena';
import { polygonMetricProposals, openPolygonMetric } from './polygonMetricProposals';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.area-interior-fan' }>;
const triangleKey = (triangle: Triple) => factKey({ kind: 'noncollinear', triangle });
const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });

export function interiorFanTriangles(cycle: Cycle, centre: string): readonly Triple[] {
  return cycle.map((point, at) => [centre, point, cycle[(at + 1) % cycle.length]]);
}

function* requested(view: RuleView): Iterable<Binding> {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind !== 'section.area-interior-fan') continue;
    for (let role = 0; role < binding.cycle.length + 2; role++) for (const _fact of view.facts) if (!view.spend()) return;
    yield binding;
  }
}
function fan(binding: Binding, facts: readonly Claim[]) {
  const { cycle, centre, diagonal } = binding;
  if (cycle.length < 4 || cycle.length > 40 || new Set(cycle).size !== cycle.length || cycle.includes(centre)) return null;
  const first = cycle.indexOf(diagonal[0]),
    second = cycle.indexOf(diagonal[1]);
  if (first < 0 || second < 0 || first === second || (first + 1) % cycle.length === second || (second + 1) % cycle.length === first)
    return null;
  const convex = findClaim(facts, 'convex-polygon', (claim) => cycleKey(claim.cycle) === cycleKey(cycle));
  const division = findClaim(facts, 'division', (claim) => claim.point === centre && sameLine([claim.a, claim.b], diagonal));
  if (!convex || !division || radSign(division.t) <= 0 || radSign(radSub(RAD_ONE, division.t)) <= 0) return null;
  const areas: Claim[] = [];
  let sum: Rad = RAD_ZERO;
  for (const triangle of interiorFanTriangles(cycle, centre)) {
    const area = findClaim(
      facts,
      'triangle-area-sq',
      (claim) => triangleKey(claim.triangle) === triangleKey(triangle) && radSign(claim.value) > 0,
    );
    if (!area) return null;
    const root = radSqrt(area.value);
    if (!root) return null;
    areas.push(area);
    sum = radAdd(sum, root);
  }
  return { premises: [convex, division, ...areas], output: { kind: 'polygon-area-sq' as const, cycle, value: radSquare(sum) } };
}

function* interiorFanInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'polygon-area-sq' || goal.cycle.length < 4 || goal.cycle.length > 40 || new Set(goal.cycle).size !== goal.cycle.length)
    return;
  const cycle = goal.cycle,
    offered = { ...figureDefinitionArena(view.snapshot()).entries, ...view.snapshot().points };
  for (const [point, record] of Object.entries(offered)) {
    if (!view.spend()) return;
    const division = definitionWitnesses(point, record.definition).find((claim) => claim.kind === 'division');
    if (!division || division.kind !== 'division' || !cycle.includes(division.a) || !cycle.includes(division.b) || cycle.includes(point))
      continue;
    const first = cycle.indexOf(division.a),
      second = cycle.indexOf(division.b);
    if (
      (first + 1) % cycle.length === second ||
      (second + 1) % cycle.length === first ||
      radSign(division.t) <= 0 ||
      radSign(radSub(RAD_ONE, division.t)) <= 0
    )
      continue;
    const admitted = view.snapshot().points[point] ? point : yield { kind: 'acquire', request: { kind: 'authored-point', point } };
    if (!admitted) continue;
    const binding: Binding = { kind: 'section.area-interior-fan', cycle, centre: admitted, diagonal: [division.a, division.b] };
    const checked = fan(binding, [
      { kind: 'convex-polygon', cycle },
      { ...division, point: admitted },
      ...polygonMetricProposals(view.snapshot(), [], interiorFanTriangles(cycle, admitted), view.spend),
    ]);
    if (checked) yield { kind: 'row', obligation: { binding, premises: checked.premises.map(openPolygonMetric), conditions: [] } };
  }
}

export const sectionAreaInteriorFan = makeRule({
  id: 'section.area-interior-fan',
  theorem: {
    inverse: interiorFanInverse,
    outputs: (binding) => {
      return [{ kind: 'polygon-area-sq', cycle: binding.cycle }];
    },
    dependencies: (binding) => ({ points: [...binding.cycle, binding.centre, ...binding.diagonal], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  bindings: requested,
  bound: {
    domain: (_view, { cycle, centre, diagonal }) => {
      const first = cycle.indexOf(diagonal[0]),
        second = cycle.indexOf(diagonal[1]);
      return (
        cycle.length >= 4 &&
        cycle.length <= 40 &&
        new Set(cycle).size === cycle.length &&
        !cycle.includes(centre) &&
        first >= 0 &&
        second >= 0 &&
        first !== second &&
        (first + 1) % cycle.length !== second &&
        (second + 1) % cycle.length !== first
      );
    },
    *select(view, binding) {
      const convex = view.lookup({ kind: 'convex-polygon', cycle: binding.cycle });
      if (!convex) return;
      const triangles = interiorFanTriangles(binding.cycle, binding.centre);
      for (const division of view.matching(
        'division',
        (claim) =>
          claim.point === binding.centre &&
          sameLine([claim.a, claim.b], binding.diagonal) &&
          radSign(claim.t) > 0 &&
          radSign(radSub(RAD_ONE, claim.t)) > 0,
      )) {
        function* visit(at: number, selected: readonly Claim[]): Iterable<readonly Claim[]> {
          if (!view.spend()) return;
          if (at === triangles.length) {
            yield [convex!, division, ...selected];
            return;
          }
          for (const area of view.matching(
            'triangle-area-sq',
            (claim) => triangleKey(claim.triangle) === triangleKey(triangles[at]) && radSign(claim.value) > 0 && !!radSqrt(claim.value),
          ))
            yield* visit(at + 1, [...selected, area]);
        }
        yield* visit(0, []);
      }
    },
  },
  hypotheses: (_snapshot, binding, facts) => fan(binding, facts)?.premises ?? null,
  conclude(_snapshot, binding, premises) {
    const checked = fan(binding, premises);
    return checked ? result(checked.output) : null;
  },
});
