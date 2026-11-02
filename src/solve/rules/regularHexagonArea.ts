/** A regular hexagon consists of six equilateral triangles whose side is the polygon's side. */
import { radDiv, radFromInt, radMul, radSign, radSquare } from '../../math/rad';
import type { Cycle } from '../claim/types';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';

const valid = (cycle: Cycle) => cycle.length === 6 && new Set(cycle).size === 6;
export const regularHexagonArea = makeRule({
  id: 'area.regular-hexagon',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'polygon-area-sq' || !valid(goal.cycle) || !view.spend()) return;
    yield {
      binding: { kind: 'area.regular-hexagon', cycle: goal.cycle },
      conditions: ['positive-lengths'],
      premises: [
        { kind: 'regular-polygon', cycle: goal.cycle },
        { kind: 'length-sq', segment: [goal.cycle[0], goal.cycle[1]] },
      ],
    };
  },
  theorem: {
    backwardEarly: true,
    backwardFacts: ['regular-polygon', 'length-sq'],
    outputKinds: ['polygon-area-sq'],
    reads: ['regular-polygon', 'length-sq'],
    outputs: (binding) => [{ kind: 'polygon-area-sq', cycle: binding.cycle }],
    dependencies: (binding) => ({ points: binding.cycle, planes: [] }),
  },
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'regular-polygon' && valid(claim.cycle)) yield { kind: 'area.regular-hexagon', cycle: claim.cycle };
    }
  },
  bound: {
    domain: (_view, binding) => valid(binding.cycle),
    *select(view, { cycle }) {
      const polygon = boundPremises(view, [{ kind: 'regular-polygon', cycle }]);
      if (!polygon) return;
      for (const side of view.matchingShape<'length-sq'>(
        { kind: 'length-sq', segment: [cycle[0], cycle[1]] },
        (claim) => radSign(claim.value) > 0,
      ))
        yield [...polygon, side];
    },
  },
  hypotheses(_snapshot, { cycle }, facts) {
    if (!valid(cycle)) return null;
    const side = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [cycle[0], cycle[1]]) && radSign(claim.value) > 0);
    return side ? [{ kind: 'regular-polygon', cycle }, side] : null;
  },
  conclude(_snapshot, { cycle }, premises) {
    const side = premises[1];
    return side.kind === 'length-sq'
      ? result({ kind: 'polygon-area-sq', cycle, value: radDiv(radMul(radFromInt(27), radSquare(side.value)), radFromInt(4))! })
      : null;
  },
});
